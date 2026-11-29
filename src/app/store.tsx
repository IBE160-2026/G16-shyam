import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { parseDateWord } from '../core/date-words';
import type { LocalDate } from '../core/localdate';
import { createTask, type Task } from '../core/task';
import type { Ids } from '../ports/id';
import type { StorageFailure, TaskStorage } from '../ports/storage';
import { proposeForTask } from './suggestion-service';

/**
 * The single store, and the only writer to storage (AD-6).
 *
 * One `useReducer` plus context, every mutation a named action, and no component
 * holding derived state. The rule it exists to enforce is narrow and worth
 * stating plainly: **no module writes storage except this one.** An async
 * Suggestion arriving in Epic 2 is a dispatched action that merges into current
 * state, not a module that re-serializes a snapshot it took before an `await` —
 * which is the shape of the bug AD-6 was written against.
 *
 * **Nothing in this file is `async`.** The write happens synchronously inside
 * the reducer, after the next state has already been computed, so the render
 * that shows the new record never waits on persistence. That is how FR-8's
 * 100 ms is met — structurally, with no `await` between submit and render —
 * and it is also why a storage failure cannot block capture: the state is
 * already the new state when the write is attempted, and its failure only adds
 * a reason for Settings to read later.
 */

export interface StoreState {
  /** Every Task, newest first. Nothing derived is kept here (AD-7). */
  readonly tasks: readonly Task[];
  /**
   * Why the stored document could not be read, latched for the session.
   *
   * Kept apart from `writeFailure` because the two say different things and
   * only one of them is news. `unreadable` means a document was preserved
   * under the backup key and the user's Tasks are recoverable — the single
   * most important thing Settings will ever have to tell them (AC 6). Folding
   * it into a field that is re-derived on every write would erase it on the
   * first capture, and nothing else records it.
   */
  readonly readFailure: StorageFailure | null;
  /**
   * Why the last write did not land, if it did not.
   *
   * Re-derived per mutation, so it clears itself when the cause does — AD-6
   * requires Settings' status to do exactly that.
   *
   * **Settings is the only surface that may ever render either of these**
   * (AD-6, Epic 5). Capture says nothing about them: the app stays fully usable
   * in memory for the session, and the product forbids an error state in
   * capture (UX-DR22).
   */
  readonly writeFailure: StorageFailure | null;
  /**
   * Ids of Tasks with a Suggestion request in flight (AD-7).
   *
   * In-memory only, never written to storage and never derived from a Task's
   * fields: a reload starts it empty, because no request survives a reload
   * either. Capture's own Rule Engine call (Story 2.1) has no I/O, so it never
   * touches this set — it exists for Epic 6's Model Engine, the one caller slow
   * enough for "being set" to be a real, visible state.
   */
  readonly pendingSuggestionTaskIds: ReadonlySet<string>;
}

/**
 * The fields a user may edit by hand (FR-3).
 *
 * Exactly the six Tier 1 fields of PRD §3, so `id` cannot be edited and
 * `completedAt` cannot be set this way — completion is an act with its own
 * meaning and Story 1.6 gives it its own action. Derived from `Task` rather
 * than listed again, so a field added to the domain is either editable by name
 * here or deliberately absent, never silently both.
 */
export type EditableField = Exclude<keyof Task, 'id' | 'completedAt'>;

/**
 * One field's new value, carried as a one-key patch.
 *
 * `Pick` keeps the field and its type together, so `{ priority: '2026-11-20' }`
 * does not compile. It does **not** make one key a type guarantee: TypeScript
 * checks excess properties against the union of every constituent's keys, so
 * `{ text: 'a', notes: 'b' }` compiles and the reducer would merge both. One
 * field per action is therefore a convention the call sites keep, and the
 * reducer is written to merge whatever it is given rather than to assume.
 */
export type FieldEdit = { [K in EditableField]: Pick<Task, K> }[EditableField];

/**
 * Every mutation, named.
 *
 * Five actions now. Completion is **two** of them rather than one carrying a
 * nullable date, and deletion carries its own rather than any of them widening
 * into a generic `task/changed` that would make the reducer's history
 * unreadable. Completing and un-completing are different acts with different
 * meanings — one finishes a Task, the other takes it back — and a reducer whose
 * log says `task/completed` is a log you can read.
 */
export type Action =
  | { readonly type: 'task/created'; readonly task: Task }
  | { readonly type: 'task/field-edited'; readonly id: string; readonly edit: FieldEdit }
  /**
   * The completion date rides **in the action** (AD-1, AD-2).
   *
   * The reducer reads no clock and neither does this file: the provider already
   * receives `today` from the Clock port, so the hook stamps it and the reducer
   * merely merges it. That is also what keeps the reducer idempotent under
   * `StrictMode` — two invocations of one action write identical bytes, which a
   * `Date.now()` inside the reducer would not.
   */
  | { readonly type: 'task/completed'; readonly id: string; readonly completedAt: LocalDate }
  | { readonly type: 'task/un-completed'; readonly id: string }
  /**
   * The one destructive act in the product (FR-4, AC 1).
   *
   * The id alone, because there is nothing else to carry: deletion is the
   * **absence** of a Task rather than a property of one, so no date, no flag
   * and no `deletedAt` rides with it. There is no soft delete and no second
   * key — the Task is gone from state and from the document the reducer writes
   * immediately afterwards, which is why a reload cannot bring it back.
   */
  | { readonly type: 'task/deleted'; readonly id: string }
  /**
   * The second source of the start triangle (AD-7): a request is in flight.
   *
   * Not yet dispatched anywhere in production — the Rule Engine has no I/O
   * (Story 2.1), so there is no delay to mark. It exists, reachable and
   * reducer-tested, for Epic 6's Model Engine to dispatch around its own call.
   */
  | { readonly type: 'suggestion/requested'; readonly id: string }
  | { readonly type: 'suggestion/arrived'; readonly id: string };

/**
 * One patch merged into one Task, by id — what every mutation but creation is.
 *
 * The patch is merged into the Task **as it is now**, not into a copy the
 * surface captured when it rendered. That is the whole of Story 1.5's "that
 * field changes alone", and it is equally the whole of this story's "only
 * `completedAt` moves": a component that sent back a whole `Task` would also
 * send back the other seven fields as they were before, undoing anything that
 * changed in between (AD-6).
 *
 * An action naming no Task — a surface outliving its Task — changes nothing,
 * and returning the **identical state object** is what keeps the persisting
 * wrapper from writing a document that did not move. The same holds for a patch
 * whose value is already the stored one: the array is new but the bytes are
 * not, which costs one `JSON.stringify` and is the honest price of not
 * comparing field values here.
 *
 * Order is untouched: newest-first is a capture order, not a modified order, so
 * neither editing a Task nor completing one moves its record.
 *
 * `Partial<Task>` admits `id`, which no caller passes and the two editable
 * entry points cannot: `FieldEdit` excludes it by construction and the two
 * completion actions spell `completedAt` literally. The looseness is contained
 * because this function is module-private and has exactly three call sites.
 */
function mergeOneTask(state: StoreState, id: string, patch: Partial<Task>): StoreState {
  let changed = false;
  const tasks = state.tasks.map((task) => {
    if (task.id !== id) return task;
    changed = true;
    return { ...task, ...patch };
  });
  if (!changed) return state;
  return { ...state, tasks };
}

/**
 * One Task dropped from the list, by id — the whole of deletion (FR-4, AC 1).
 *
 * A `filter` rather than a `mergeOneTask` with some emptying patch: there is no
 * field to write, because the Task does not become anything. It stops being in
 * the document, and the adapter writes the shorter array.
 *
 * It keeps `mergeOneTask`'s one load-bearing contract — **an id matching
 * nothing returns the identical state object** — because `createPersistingReducer`
 * decides whether to write by comparing `tasks` by reference. A new array built
 * from a filter that removed nothing would make a surface outliving its Task
 * (a kept link, a second tab) rewrite a document that did not move.
 *
 * The survivors are the **same objects**, in the same order: `filter` copies
 * references, so deleting one record neither re-renders the others nor moves
 * them. Newest-first is a capture order, and nothing about removing a sibling
 * changes when a Task was captured.
 */
function removeOneTask(state: StoreState, id: string): StoreState {
  const tasks = state.tasks.filter((task) => task.id !== id);
  if (tasks.length === state.tasks.length) return state;
  return { ...state, tasks };
}

/**
 * Marks a Task's Suggestion request as pending (`true`) or arrived (`false`)
 * in `pendingSuggestionTaskIds` — never `tasks`, so a caller comparing `tasks`
 * by reference (the write trigger below) never sees a reason to write (AD-7).
 *
 * An id no Task carries is a no-op, down to the identical state object —
 * `mergeOneTask`'s contract, kept here too. The same holds for a request
 * already marked pending or an arrival already cleared: the set does not
 * change, so neither does the state.
 */
function setPendingSuggestion(state: StoreState, id: string, pending: boolean): StoreState {
  if (!state.tasks.some((task) => task.id === id)) return state;
  if (state.pendingSuggestionTaskIds.has(id) === pending) return state;
  const pendingSuggestionTaskIds = new Set(state.pendingSuggestionTaskIds);
  if (pending) pendingSuggestionTaskIds.add(id);
  else pendingSuggestionTaskIds.delete(id);
  return { ...state, pendingSuggestionTaskIds };
}

/**
 * The pure reducer: state in, state out, no storage.
 *
 * Separated from the writing wrapper below so the state transitions can be
 * tested as what they are — a function — with no fake storage in the way, and
 * so the one place that writes is a single, visible line.
 */
export function reduce(state: StoreState, action: Action): StoreState {
  switch (action.type) {
    case 'task/created':
      // Newest first. The record you just captured is the one you are looking
      // for, and at 360 px it is the difference between seeing it and scrolling
      // for it. Band ordering arrives with the bands in Epic 3.
      return { ...state, tasks: [action.task, ...state.tasks] };
    case 'task/field-edited':
      // One field, by name — never a whole `Task` sent back by a surface.
      return mergeOneTask(state, action.id, action.edit);
    case 'task/completed':
      // Completing stamps the date the action carried and touches nothing else:
      // no `completed` boolean, no `archived` flag, no other field of the Task
      // (AC 2, AD-7). Archive is derived from this one date on every render.
      return mergeOneTask(state, action.id, { completedAt: action.completedAt });
    case 'task/un-completed':
      // And un-completing clears it, which is the whole of the recovery: there
      // is nothing else to put back, because nothing else ever moved (AC 3).
      return mergeOneTask(state, action.id, { completedAt: null });
    case 'task/deleted':
      // Permanent and total: the Task leaves the list, and the write below
      // leaves it out of the document. Nothing is flagged, nothing is moved to
      // a second key, and nothing is kept to restore from — deletion is the one
      // act in this product with no inverse (AC 1, AC 2).
      return removeOneTask(state, action.id);
    case 'suggestion/requested':
      return setPendingSuggestion(state, action.id, true);
    case 'suggestion/arrived':
      return setPendingSuggestion(state, action.id, false);
    default:
      // Unreachable while every member of the union has a case above, and the
      // thing that keeps it unreachable: an action this reducer does not know
      // is a no-op, never a dropped-through `undefined`.
      return state;
  }
}

/**
 * The reducer the provider actually runs: `reduce`, then the write.
 *
 * The write is here rather than in an effect for one reason — an effect runs
 * *after* the commit, which would put the persistence of a mutation one render
 * behind the state it came from and make "the reducer is the only writer" a
 * convention instead of a fact.
 *
 * It is idempotent, which matters because React invokes reducers more than once
 * per action in development under `StrictMode`, and may replay a queued action
 * when a render is interrupted. Every invocation for a given action writes the
 * same bytes, so the extra calls cost a `JSON.stringify` and change nothing.
 */
export function createPersistingReducer(
  storage: TaskStorage,
): (state: StoreState, action: Action) => StoreState {
  return (state, action) => {
    const next = reduce(state, action);
    if (next.tasks === state.tasks) return next;

    const { failure } = storage.writeTasks(next.tasks);
    // The new state stands either way. A failed write means the Task lives in
    // memory for the session — it does not mean the Task did not happen. Only
    // `writeFailure` moves: `readFailure` is this session's news about a
    // preserved document and is never overwritten by a later success.
    return failure === next.writeFailure ? next : { ...next, writeFailure: failure };
  };
}

/**
 * The initial state, read through the port.
 *
 * The defaults factory lives behind the adapter (AD-6), so there is no fallback
 * written here: an absent, unreadable or unmigratable document has already
 * resolved to an empty list by the time it arrives, with the reason attached.
 */
export function initialStoreState(storage: TaskStorage): StoreState {
  const { value, failure } = storage.readTasks();
  // Always empty: no request survives a reload either, so there is nothing to
  // restore (AD-7).
  return { tasks: value, readFailure: failure, writeFailure: null, pendingSuggestionTaskIds: new Set() };
}

/**
 * The capture rule, as a function: text in, a Task or nothing.
 *
 * A sentence with nothing in it is not a Task. Nothing is created, nothing is
 * stored, and **nothing is said** — capture has no error state, ever (UX-DR22).
 * The rule lives here rather than in the field so it holds for every caller and
 * can be proved without a browser.
 *
 * `trim` decides *whether* to create, and never *what* to store: the text is
 * passed through untouched, because the app does not rewrite your sentence
 * (FR-23).
 *
 * **The date word is parsed here, at capture, and applied directly** (FR-23,
 * PRD §13 item 2). It is not a Suggestion: there is nothing to review, nothing
 * to accept, and no purple anywhere near it — the user typed the date, so the
 * app is not proposing it. It is parsed synchronously, in the same call that
 * creates the Task, which is why a parsed date cannot arrive one render after
 * the record it belongs to.
 *
 * `today` is the reference date FR-23 resolves against and the only reason this
 * function takes a third argument. It comes from the Clock port through
 * `src/app/use-today.ts` (AD-2) — never from a clock read here, so this stays a
 * function whose answer is identical on any machine.
 *
 * **The Rule Engine proposal is attached here too, synchronously** (Epic 2,
 * Story 2.1). It has no I/O (AD-1), so there is no delay to hide and no reason
 * to defer it past this call — Story 2.2's pending-indicator machinery exists
 * for the Model Engine, which can be slow, not for this one.
 */
export function captureTask(ids: Ids, text: string, today: LocalDate): Task | null {
  if (text.trim() === '') return null;
  const task = createTask(ids.newId(), text);
  const parsed = parseDateWord(text, today);
  // No date word is the ordinary case, not a failure: the Task is created
  // exactly as it would have been (AC 4). `createTask` already set `dueDate`
  // to `null`, so there is nothing to undo and no second default to keep in
  // step with `core/task.ts`.
  const withDueDate = parsed === null ? task : { ...task, dueDate: parsed.date };
  const suggestion = proposeForTask(withDueDate, parsed === null ? null : parsed.span);
  return { ...withDueDate, suggestion };
}

interface StoreValue {
  readonly state: StoreState;
  /** Creates a Task from text, or returns `null` when there is nothing to create. */
  readonly createTaskFromText: (text: string) => Task | null;
  /** Writes one field of one Task, by id (FR-3). */
  readonly editTaskField: (id: string, edit: FieldEdit) => void;
  /** Completes one Task, by id, stamping the app's reference date (FR-5). */
  readonly completeTask: (id: string) => void;
  /** Un-completes one Task, by id, clearing `completedAt` (FR-5). */
  readonly unCompleteTask: (id: string) => void;
  /** Removes one Task, by id, permanently (FR-4). */
  readonly deleteTask: (id: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export interface StoreProviderProps {
  storage: TaskStorage;
  /** The Id port. The store receives it; it never reaches for one (AD-1). */
  ids: Ids;
  /**
   * The reference date FR-23's date words resolve against, from the Clock port
   * (AD-2). A prop rather than a clock the store holds: the value is already a
   * string by the time anything is captured, so nothing on the capture path
   * reads a runtime, and the composition root stays the only place an adapter
   * is constructed.
   */
  today: LocalDate;
  children: ReactNode;
}

export function StoreProvider({ storage, ids, today, children }: StoreProviderProps) {
  const reducer = useMemo(() => createPersistingReducer(storage), [storage]);
  const [state, dispatch] = useReducer(reducer, storage, initialStoreState);

  const createTaskFromText = useCallback(
    (text: string): Task | null => {
      const task = captureTask(ids, text, today);
      if (task === null) return null;
      dispatch({ type: 'task/created', task });
      return task;
    },
    [ids, today],
  );

  // No `today` and no `ids` in the dependencies: an edit needs neither. The
  // user supplies the value, so nothing is parsed, nothing is generated, and
  // no date word is re-read — which is also why editing the task text cannot
  // re-resolve a date the way capture does (FR-3, AD-15).
  const editTaskField = useCallback((id: string, edit: FieldEdit): void => {
    dispatch({ type: 'task/field-edited', id, edit });
  }, []);

  // `today` is a dependency here and nowhere else in this file: completing is
  // the one act that records a date the user did not type. It is the reference
  // date the rest of the app is computed against — the same value Today prints
  // and Archive measures retention from — so a Task completed on screen and the
  // list it is filtered into cannot disagree about what day it is (AD-2).
  const completeTask = useCallback(
    (id: string): void => {
      dispatch({ type: 'task/completed', id, completedAt: today });
    },
    [today],
  );

  // No date, because there is none to write: the field goes back to `null`,
  // which is what every Task starts at (AC 3).
  const unCompleteTask = useCallback((id: string): void => {
    dispatch({ type: 'task/un-completed', id });
  }, []);

  // The id and nothing else: no date to stamp, no value to parse, no field to
  // narrow. Deletion is the only mutation with nothing to validate, which is
  // also why it needs no domain function — a Task that is not there is not a
  // Task in a particular state (FR-4).
  const deleteTask = useCallback((id: string): void => {
    dispatch({ type: 'task/deleted', id });
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      state,
      createTaskFromText,
      editTaskField,
      completeTask,
      unCompleteTask,
      deleteTask,
    }),
    [state, createTaskFromText, editTaskField, completeTask, unCompleteTask, deleteTask],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function useStore(): StoreValue {
  const store = useContext(StoreContext);
  if (store === null) {
    // A surface outside the provider is a composition mistake in
    // `src/main.tsx`, not a user-facing condition. It is unreachable in a built
    // app and would otherwise show up as a surface that silently renders zero
    // Tasks — the one failure mode worse than a crash in a product whose claim
    // is that your tasks are still there.
    throw new Error('A surface read the store from outside StoreProvider.');
  }
  return store;
}

/** Every Task, newest first. */
export function useTasks(): readonly Task[] {
  return useStore().state.tasks;
}

/**
 * Ids of Tasks with a Suggestion request in flight — the second source of the
 * start triangle (AD-7). Empty until Epic 6's Model Engine has a caller slow
 * enough to dispatch `suggestion/requested`.
 */
export function usePendingSuggestionIds(): ReadonlySet<string> {
  return useStore().state.pendingSuggestionTaskIds;
}

/** The capture path: text in, a Task created and persisted, or `null`. */
export function useCreateTask(): (text: string) => Task | null {
  return useStore().createTaskFromText;
}

/**
 * Writes one field of one Task (FR-3).
 *
 * The id and a one-key patch, never a whole Task: the surface says what
 * changed, and the reducer decides what the Task becomes.
 */
export function useEditTaskField(): (id: string, edit: FieldEdit) => void {
  return useStore().editTaskField;
}

/**
 * Completes one Task (FR-5, AC 1).
 *
 * The id alone: the date is the provider's `today`, not a value the surface
 * supplies, so no component is in a position to stamp a completion with a date
 * of its own — which is the same reason `core/` takes `today` as an argument
 * rather than reading one (AD-1, AD-2).
 */
export function useCompleteTask(): (id: string) => void {
  return useStore().completeTask;
}

/**
 * Un-completes one Task (FR-5, AC 3).
 *
 * Separate from `useCompleteTask` rather than a toggle taking a boolean: a
 * toggle reads the current state at the call site, which is one render behind
 * by the time it dispatches, and the two acts are not the same act.
 */
export function useUnCompleteTask(): (id: string) => void {
  return useStore().unCompleteTask;
}

/**
 * Deletes one Task, permanently (FR-4, AC 1).
 *
 * The id alone, and no second step here: the deliberateness lives in the
 * control — Task detail's two-press `DELETE` / `CONFIRM DELETE` — because that
 * is where the user is, and a confirmation held in the store would be a piece
 * of transient interface state the document would then be tempted to persist.
 * By the time this is called the act is settled.
 */
export function useDeleteTask(): (id: string) => void {
  return useStore().deleteTask;
}
