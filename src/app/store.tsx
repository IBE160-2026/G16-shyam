import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { parseDateWord } from '../core/date-words';
import type { LocalDate } from '../core/localdate';
import { createTask, type Priority, type Task } from '../core/task';
import {
  maySuggestAgain,
  mergeFreshSuggestion,
  type Control,
  type ControlState,
  type PersistentFailureReason,
  type Suggestion,
  type SuggestionControlKey,
  type Tag,
  type TaskSuggestion,
} from '../core/suggestion';
import type { Ids } from '../ports/id';
import type { ApiKeyStorage, SettingsStorage, StorageFailure, TaskStorage } from '../ports/storage';
import type { SuggestionEngine } from '../ports/suggestion-engine';
import { mayAttemptModelEngine, proposeForTask, resolveModelSuggestion } from './suggestion-service';

export type { SuggestionControlKey };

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
  /**
   * The prior values of the most recently accepted control, for one step of
   * undo (AD-7, Story 2.4).
   *
   * In-memory only, never written to storage and never derived from a Task's
   * fields — same treatment as `pendingSuggestionTaskIds` above, and for the
   * same reason: a reload starts it `null`, because no undo survives a reload
   * either (AC 4).
   *
   * A **set** of snapshots, not one: punch and edit-apply, the only accept
   * paths that exist before Story 2.5, ever produce exactly one entry, but the
   * shape has to carry more than one without changing when Punch All lands
   * (AC 5).
   */
  readonly lastReview: LastReview | null;
  /**
   * Why the Model Engine stopped working, latched for the session (Story
   * 6.4, AD-4) — `null` when the last attempt succeeded, or none has
   * happened yet.
   *
   * In-memory only, never written to `localStorage` and never part of
   * `todo.settings.v1` — mirrors `readFailure`/`writeFailure`'s own
   * "latched for the session" treatment, but kept as its own field rather
   * than folded into either of those two: this is the Model Engine's own
   * health, a different axis entirely from `TaskStorage`'s two operations
   * and their `StorageFailure` members (Design Notes). A transient failure
   * leaves this exactly as it was — "nothing is recorded" means nothing
   * moves, not a reset to `null` — and a success is the only thing that
   * clears it (Story 6.5's own AC, plumbed here since the state lives in
   * this story). Unused by any surface until Story 6.5.
   */
  readonly modelEngineFailure: PersistentFailureReason | null;
}

/**
 * The fields a user may edit by hand (FR-3).
 *
 * Exactly the seven Tier 1 fields of PRD §3, so `id` cannot be edited and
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
 * The value one control carries, by its key — `readonly Tag[]` for Tags, the
 * Priority for Priority, a plain string for Summary. Distributing over
 * `SuggestionControlKey` is what lets `applySuggestionControl` and the action
 * below stay one generic shape rather than three copies that could drift.
 */
type SuggestionControlValue<K extends SuggestionControlKey> = K extends 'tags'
  ? readonly Tag[]
  : K extends 'priority'
    ? Priority
    : string;

/**
 * "Edit and apply", as the one-key patch `FieldEdit` already models for
 * `task/field-edited`: the control named, and a value typed for exactly that
 * control — `{ control: 'priority', value: 'low' }` compiles and
 * `{ control: 'priority', value: ['school'] }` does not.
 */
export type SuggestionControlEdit = {
  [K in SuggestionControlKey]: { readonly control: K; readonly value: SuggestionControlValue<K> };
}[SuggestionControlKey];

/**
 * One control's accept, undone: which control, the Task field's value
 * immediately before the accept, and the control's own value immediately
 * before it (Story 2.4, AD-7).
 *
 * The two values are **not the proposal, re-derived** — they are whatever was
 * actually sitting in each place a moment before punch or edit-apply wrote
 * over it. For a plain punch the two differ in kind (the field held its old
 * default while the control already held the proposal); for an edit,
 * `priorControlValue` is the *original proposal*, captured before the edit's
 * own write overwrote the control's stored value with the user's applied one
 * (Design Notes).
 *
 * Distributed over `SuggestionControlKey` exactly as `SuggestionControlEdit`
 * is above, so a Tags snapshot cannot carry a Priority's value or vice versa.
 */
export type SuggestionReviewSnapshot = {
  [K in SuggestionControlKey]: {
    readonly control: K;
    readonly priorFieldValue: SuggestionControlValue<K>;
    readonly priorControlValue: SuggestionControlValue<K>;
  };
}[SuggestionControlKey];

/**
 * The one undo slot, global to the store (Story 2.4, AD-7).
 *
 * `taskId` names which Task the snapshots belong to; `snapshots` is a set
 * rather than a single entry so the shape need not change when Punch All
 * (Story 2.5) lands, even though every accept path that exists today ever
 * produces exactly one.
 */
export interface LastReview {
  readonly taskId: string;
  readonly snapshots: readonly SuggestionReviewSnapshot[];
}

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
  /**
   * Arrival: the pending flag clears, and — when `suggestion` is not
   * `null` — it replaces the named Task's `suggestion` field, but **only**
   * when that Task still exists and its `suggestion` is still `null`
   * (Story 6.3, AD-4). The payload was widened rather than given a fourth
   * action type, because this action already existed "for Epic 6's Model
   * Engine to dispatch around its own call" (Story 2.2's own doc comment) —
   * this is that call, dispatched once `resolveModelSuggestion` settles.
   */
  | { readonly type: 'suggestion/arrived'; readonly id: string; readonly suggestion: TaskSuggestion | null }
  /**
   * The Model Engine's own health, updated once per attempt (Story 6.4,
   * AD-4): `'unchanged'` is a no-op (a transient failure records nothing),
   * `'clear'` sets `modelEngineFailure` to `null` (a success), and a
   * `PersistentFailureReason` sets it to that reason. Dispatched alongside
   * `suggestion/arrived` from the same `resolveModelSuggestion` outcome,
   * never on its own.
   */
  | {
      readonly type: 'model-engine/failure-updated';
      readonly update: 'clear' | 'unchanged' | PersistentFailureReason;
    }
  /**
   * "Suggest again", kicked off (Story 8.1, AC 2, AC 5) — the explicit,
   * user-triggered counterpart to `suggestion/requested` that an existing
   * Task's refresh goes through instead.
   *
   * Marks the Task pending, the same flag `suggestion/requested` sets, and
   * snapshots `textAtLastSuggestion` to the Task's own `text` as it stands
   * right now — overwritten, not accumulated, on every request including a
   * second refresh (Design Notes). `useRequestFreshSuggestion` is the one
   * caller, and it dispatches this before reading the gate, mirroring
   * `createTaskFromText`'s own "dispatch pending, then decide" order.
   */
  | { readonly type: 'suggestion/refresh-requested'; readonly id: string }
  /**
   * "Suggest again", resolved (Story 8.1, AC 1, AC 4, AC 6, AC 7): the
   * pending flag clears and the named Task's `suggestion` is replaced by
   * `core/suggestion.ts`'s `mergeFreshSuggestion`, applied to the Task's
   * current `suggestion` and `strickenControls`.
   *
   * Carries the engine's raw `Suggestion` rather than a `TaskSuggestion` —
   * unlike `suggestion/arrived` — because the merge has to see each
   * control's *fresh* value next to the Task's *existing* `TaskSuggestion`
   * to decide `punched`/`struck`/`open` per control; a `TaskSuggestion`
   * with every control pre-set to `'open'` would have nothing left for the
   * merge to resolve.
   */
  | { readonly type: 'suggestion/refreshed'; readonly id: string; readonly suggestion: Suggestion }
  /**
   * Punch: the proposed value of one control, written to its Task field, the
   * control marked `punched` (Story 2.3, AC 1).
   *
   * Carries no value of its own — the proposal is already sitting in
   * `TaskSuggestion`, so the reducer reads it from there rather than trusting a
   * caller to echo it back, which is also what makes a stale dispatch (a
   * second click queued behind the first) land on the value that is actually
   * still proposed rather than one captured before either click.
   */
  | { readonly type: 'suggestion/control-punched'; readonly id: string; readonly control: SuggestionControlKey }
  /**
   * Edit and apply: the user's own value, in place of the proposed one, for
   * exactly one control (Story 2.3, AC 2). The control's stored `value` moves
   * to match what was applied, so the panel never shows a value the Task does
   * not carry.
   */
  | ({ readonly type: 'suggestion/control-edited'; readonly id: string } & SuggestionControlEdit)
  /**
   * Strike: the control alone moves to `struck` (Story 2.3, AC 3). No Task
   * field is touched — the one action in this story that writes nothing but
   * the review state itself.
   */
  | { readonly type: 'suggestion/control-struck'; readonly id: string; readonly control: SuggestionControlKey }
  /**
   * Undo: the last accepted control's Task field and `TaskSuggestion` control
   * both revert, and the slot clears either way (Story 2.4, AC 1, AC 3).
   *
   * No payload beyond the type: there is exactly one `lastReview` slot,
   * global to the store, so no caller is ever choosing *which* undo to
   * perform (Design Notes).
   */
  | { readonly type: 'suggestion/control-undo' }
  /**
   * Punch all: every currently-`open` control of one Task's Suggestion,
   * punched in one dispatched action (Story 2.5, AC 1, AC 6).
   *
   * Carries no control list, for the same reason `suggestion/control-punched`
   * carries no value: `applyToAllOpenControls` reads each control's current
   * state and proposal straight from `TaskSuggestion`, so a stale dispatch
   * always lands on whatever is still actually `open`. Produces one combined
   * `lastReview` across every control it actually punched, so a single undo
   * reverts all of them (AC 3) — the reason this needs its own reducer case
   * rather than three sequential `suggestion/control-punched` dispatches,
   * each of which would clear the previous one's snapshot (Design Notes).
   */
  | { readonly type: 'suggestion/all-punched'; readonly id: string }
  /**
   * Strike all: every currently-`open` control of one Task's Suggestion,
   * struck in one dispatched action (Story 2.5, AC 2, AC 6).
   *
   * Writes no Task field and touches `lastReview` no further than the
   * top-of-`reduce` clear every action already performs — a single strike
   * is not undoable today, and Strike all inherits that unchanged.
   */
  | { readonly type: 'suggestion/all-struck'; readonly id: string };

/**
 * One patch merged into one Task, by id — what every mutation but creation is.
 *
 * The patch is merged into the Task **as it is now**, not into a copy the
 * surface captured when it rendered. That is the whole of Story 1.5's "that
 * field changes alone", and it is equally the whole of this story's "only
 * `completedAt` moves": a component that sent back a whole `Task` would also
 * send back the other eight fields as they were before, undoing anything that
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
 * `suggestion/arrived`'s whole effect (Story 6.3, AD-4): the pending flag
 * clears unconditionally (`setPendingSuggestion` above already treats an
 * already-cleared id as a no-op), and — only when `suggestion` is not
 * `null`, an id matches, and that Task's own `suggestion` is still `null` —
 * it is attached.
 *
 * The second half mirrors `mergeOneTask`'s own no-op contract: a Task
 * deleted while the Model Engine call was in flight, or one whose
 * `suggestion` already moved (which cannot currently happen before this
 * story's one caller resolves, but the reducer never assumes a caller
 * cannot reach a state twice), both leave `tasks` as the identical array —
 * down to the identical state object when the pending flag was already
 * clear too.
 */
function attachArrivedSuggestion(state: StoreState, id: string, suggestion: TaskSuggestion | null): StoreState {
  const cleared = setPendingSuggestion(state, id, false);
  if (suggestion === null) return cleared;

  let changed = false;
  const tasks = cleared.tasks.map((task) => {
    if (task.id !== id || task.suggestion !== null) return task;
    changed = true;
    return { ...task, suggestion };
  });
  if (!changed) return cleared;
  return { ...cleared, tasks };
}

/**
 * `suggestion/refresh-requested`'s whole effect (Story 8.1, AC 2, AC 5): the
 * pending flag sets, the same as `suggestion/requested`, and the named
 * Task's `textAtLastSuggestion` is snapshotted to its own `text` right now.
 *
 * An id no Task carries is a no-op down to the identical state object, the
 * same contract `setPendingSuggestion` already keeps. The snapshot write is
 * itself a no-op when the text has not moved since the last request — the
 * common case for a refresh triggered only because a control was struck —
 * so a repeated refresh against unedited text never rewrites `tasks` beyond
 * what `setPendingSuggestion` already did.
 */
function requestFreshSuggestionReduce(state: StoreState, id: string): StoreState {
  const task = state.tasks.find((candidate) => candidate.id === id);
  if (task === undefined) return state;
  const pending = setPendingSuggestion(state, id, true);
  if (task.textAtLastSuggestion === task.text) return pending;
  const tasks = pending.tasks.map((candidate) =>
    candidate.id === id ? { ...candidate, textAtLastSuggestion: task.text } : candidate,
  );
  return { ...pending, tasks };
}

/**
 * `suggestion/refreshed`'s whole effect (Story 8.1, AC 1, AC 4, AC 6, AC 7):
 * the pending flag clears unconditionally, and — only when the named Task
 * still exists — its `suggestion` is replaced wholesale by
 * `mergeFreshSuggestion`'s result, computed from the Task's *current*
 * `suggestion` and `strickenControls`.
 *
 * Unlike `attachArrivedSuggestion`, there is no "only when `suggestion` is
 * still `null`" guard: a refresh's whole purpose is to replace a Suggestion
 * that is not `null`, and `mergeFreshSuggestion` is what keeps that
 * replacement from clobbering a `punched` control or forgetting a struck
 * one.
 */
function mergeFreshSuggestionIntoTask(state: StoreState, id: string, suggestion: Suggestion): StoreState {
  const cleared = setPendingSuggestion(state, id, false);
  const task = cleared.tasks.find((candidate) => candidate.id === id);
  if (task === undefined) return cleared;
  const merged = mergeFreshSuggestion(task.suggestion, suggestion, task.strickenControls);
  const tasks = cleared.tasks.map((candidate) =>
    candidate.id === id ? { ...candidate, suggestion: merged } : candidate,
  );
  return { ...cleared, tasks };
}

/**
 * `model-engine/failure-updated`'s whole effect (Story 6.4, AD-4): a no-op
 * on `'unchanged'` (a transient failure records nothing — "nothing is
 * recorded" means `modelEngineFailure` stays exactly as it was), `null` on
 * `'clear'` (a success clears the recorded reason), or the reason itself.
 *
 * Mirrors every other reducer helper's no-op contract: an update that would
 * not change the stored value — `'unchanged'`, or a `'clear'` when the field
 * is already `null`, or the same reason set twice — returns the identical
 * state object.
 */
function updateModelEngineFailure(
  state: StoreState,
  update: 'clear' | 'unchanged' | PersistentFailureReason,
): StoreState {
  if (update === 'unchanged') return state;
  const next = update === 'clear' ? null : update;
  if (state.modelEngineFailure === next) return state;
  return { ...state, modelEngineFailure: next };
}

/**
 * Punch, edit-and-apply or strike, applied to one control of one Task's
 * `TaskSuggestion` — the one place all three of Story 2.3's actions write
 * (FR-10, AD-15).
 *
 * Mirrors `mergeOneTask`'s no-op contract rather than restating it: an id no
 * Task carries, a Task whose `suggestion` is `null`, and a control that is
 * not currently `open` all return the **identical** state object — "a control
 * only moves from `open`" is enforced here, once, rather than trusted to every
 * caller (Boundaries, "defensive — no caller can currently reach this, but the
 * reducer never assumes a caller checked").
 *
 * `fieldValue` is the Task field to write and is **optional**: punch and edit
 * pass it (the proposed value, or the user's own), strike does not, because
 * strike changes no Task field at all (AC 3) — only the control's own
 * `value`/`state` move, and `controlValue` is what moves there. Punch and
 * edit pass the same value as both `fieldValue` and `controlValue`, which is
 * exactly AD-7's point: `TaskSuggestion` is the review record, and a value
 * applied to the Task is also the value the panel keeps showing for it.
 */
function applySuggestionControl<K extends SuggestionControlKey>(
  state: StoreState,
  id: string,
  control: K,
  patch: {
    readonly fieldValue?: SuggestionControlValue<K>;
    readonly controlValue: SuggestionControlValue<K>;
    readonly controlState: ControlState;
  },
): StoreState {
  let changed = false;
  const tasks = state.tasks.map((task) => {
    if (task.id !== id || task.suggestion === null) return task;
    const existing = task.suggestion[control];
    // "A control only moves from `open`" — punching, editing or striking an
    // already-resolved control is a no-op, and a struck control is never
    // re-proposed because nothing here ever writes a `struck` control again.
    if (existing.state !== 'open') return task;
    changed = true;

    const nextControl: Control<SuggestionControlValue<K>> = {
      value: patch.controlValue,
      state: patch.controlState,
    };
    // The computed key is one of `TaskSuggestion`'s three control fields by
    // construction (`SuggestionControlKey`), so this is a cast rather than an
    // unsound write — the looseness is contained to this one line, the same
    // way `mergeOneTask`'s `Partial<Task>` is.
    const nextSuggestion = { ...task.suggestion, [control]: nextControl } as TaskSuggestion;
    // Struck, once struck, forever struck for this Task (Story 8.1, AC 4):
    // recorded here, the one place every strike — single or Strike all —
    // writes `struck`, so neither path can forget to track it. A no-op when
    // the key is already recorded, which a second strike cannot reach
    // anyway (the control is no longer `open`), but Strike all walks every
    // open control in one pass and must not add the same key twice.
    const strickenControls =
      patch.controlState === 'struck' && !task.strickenControls.includes(control)
        ? [...task.strickenControls, control]
        : task.strickenControls;
    const next: Task = { ...task, suggestion: nextSuggestion, strickenControls };

    if (patch.fieldValue === undefined) return next;
    // Field name per control (Code Map): `tags` casts `readonly Tag[]` to
    // `readonly string[]`, the type `Task.tags` has always carried.
    if (control === 'tags') return { ...next, tags: patch.fieldValue as readonly string[] };
    if (control === 'priority') return { ...next, priority: patch.fieldValue as Priority };
    return { ...next, summary: patch.fieldValue as string };
  });
  if (!changed) return state;
  return { ...state, tasks };
}

/**
 * The Task field one control's accept would write to, read rather than
 * written — mirrors `applySuggestionControl`'s own field-name branching
 * (Story 2.4), so the two stay in step by construction rather than by two
 * copies of the same three-way switch drifting apart.
 *
 * Read **before** the write it precedes, which is what makes this the
 * "immediately before the accept" value the snapshot's own doc comment
 * promises. The cast at the end is the same looseness
 * `applySuggestionControl`'s own write-side cast already carries: `K` is not
 * narrowed by the `control === 'tags'` checks above it, so the compiler is
 * told rather than proven, contained to this one line.
 */
function controlFieldValue<K extends SuggestionControlKey>(task: Task, control: K): SuggestionControlValue<K> {
  if (control === 'tags') return task.tags as unknown as SuggestionControlValue<K>;
  if (control === 'priority') return task.priority as unknown as SuggestionControlValue<K>;
  return task.summary as unknown as SuggestionControlValue<K>;
}

/**
 * The three controls, in `TaskSuggestion`'s own field order — mirrors
 * `CoursePanel.tsx`'s `CONTROLS` order (Story 2.5), the order Punch all and
 * Strike all walk a Task's open controls in.
 */
const SUGGESTION_CONTROL_KEYS: readonly SuggestionControlKey[] = ['tags', 'priority', 'summary'];

/**
 * Punch all / Strike all's shared engine (Story 2.5, AC 1, AC 2, AC 6).
 *
 * Walks `SUGGESTION_CONTROL_KEYS` and, for each control still `open` on the
 * named Task, applies byte-for-byte what `suggestion/control-punched` /
 * `suggestion/control-struck` already do — the same `applySuggestionControl`
 * and `controlFieldValue` functions, called once per open control, folding
 * the returned state forward (AD-15, AC 6 — no new Task-field-write or
 * control-state-write path). A control that is not `open`, a Task with no
 * Suggestion, or an id no Task carries are all left exactly as
 * `applySuggestionControl`'s own no-op contract already leaves them — down
 * to the identical state object when nothing moves.
 *
 * `mode === 'punched'` collects one `SuggestionReviewSnapshot` per control it
 * actually punched and, if that list is non-empty, attaches one combined
 * `lastReview` so a single undo reverts every one of them (AC 3). Zero
 * controls punched leaves `lastReview` at whatever the top-of-`reduce` clear
 * already left it. `mode === 'struck'` never touches `lastReview` here,
 * matching a single strike's own case (Design Notes).
 */
function applyToAllOpenControls(state: StoreState, id: string, mode: 'punched' | 'struck'): StoreState {
  let next = state;
  const snapshots: SuggestionReviewSnapshot[] = [];

  for (const control of SUGGESTION_CONTROL_KEYS) {
    const task = next.tasks.find((candidate) => candidate.id === id);
    const current = task?.suggestion?.[control];
    if (task === undefined || current === undefined || current.state !== 'open') continue;

    if (mode === 'struck') {
      next = applySuggestionControl(next, id, control, {
        controlValue: current.value,
        controlState: 'struck',
      });
      continue;
    }

    // Read before the write it precedes (Story 2.4) — the Task field's
    // value immediately before this control's own accept.
    const priorFieldValue = controlFieldValue(task, control);
    const applied = applySuggestionControl(next, id, control, {
      fieldValue: current.value,
      controlValue: current.value,
      controlState: 'punched',
    });
    if (applied === next) continue;
    next = applied;
    const snapshot = {
      control,
      priorFieldValue,
      priorControlValue: current.value,
    } as SuggestionReviewSnapshot;
    snapshots.push(snapshot);
  }

  if (mode === 'punched' && snapshots.length > 0) {
    return { ...next, lastReview: { taskId: id, snapshots } };
  }
  return next;
}

/**
 * One snapshot, reverted onto the Task it names — the whole of what undo does
 * to a Task (Story 2.4, AC 1).
 *
 * Both halves move: the control's `value`/`state` go back to the proposal (or
 * the original proposal, for an edit) and `open`, and the Task field goes back
 * to whatever it held immediately before the accept. A Task with no
 * Suggestion, or no matching control, is left untouched — defensive, since no
 * caller can currently reach either case, but the reducer never assumes a
 * caller checked (mirrors `applySuggestionControl`'s own stance).
 */
function revertSnapshot(task: Task, snapshot: SuggestionReviewSnapshot): Task {
  if (task.suggestion === null) return task;
  const revertedControl: Control<SuggestionControlValue<SuggestionControlKey>> = {
    value: snapshot.priorControlValue,
    state: 'open',
  };
  // The computed key is one of `TaskSuggestion`'s three control fields by
  // construction, same as `applySuggestionControl`'s write — a cast rather
  // than an unsound write, contained to this one line.
  const nextSuggestion = { ...task.suggestion, [snapshot.control]: revertedControl } as TaskSuggestion;
  const next: Task = { ...task, suggestion: nextSuggestion };

  if (snapshot.control === 'tags') return { ...next, tags: snapshot.priorFieldValue as readonly string[] };
  if (snapshot.control === 'priority') return { ...next, priority: snapshot.priorFieldValue as Priority };
  return { ...next, summary: snapshot.priorFieldValue as string | null };
}

/**
 * The pure reducer: state in, state out, no storage.
 *
 * Separated from the writing wrapper below so the state transitions can be
 * tested as what they are — a function — with no fake storage in the way, and
 * so the one place that writes is a single, visible line.
 */
export function reduce(state: StoreState, action: Action): StoreState {
  // Any action other than the undo itself clears the slot first, literally —
  // including a strike, an unrelated action, and a no-op accept on an
  // already-resolved control (Story 2.4, AC 3). A no-op when `lastReview` is
  // already `null`: no new object, so every existing no-op contract below
  // ("the identical state object") is untouched by a slot it never sets.
  if (action.type !== 'suggestion/control-undo' && state.lastReview !== null) {
    state = { ...state, lastReview: null };
  }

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
      return attachArrivedSuggestion(state, action.id, action.suggestion);
    case 'suggestion/refresh-requested':
      return requestFreshSuggestionReduce(state, action.id);
    case 'suggestion/refreshed':
      return mergeFreshSuggestionIntoTask(state, action.id, action.suggestion);
    case 'model-engine/failure-updated':
      return updateModelEngineFailure(state, action.update);
    case 'suggestion/control-punched': {
      // The proposed value lives in `TaskSuggestion` already — read from
      // there rather than trusting the action to carry it, so a stale
      // dispatch always lands on what is still actually proposed. An id, a
      // `null` suggestion or an id no Task carries all read as `undefined`
      // here, and `applySuggestionControl`'s own no-op contract covers the
      // rest (the control already resolved).
      const task = state.tasks.find((candidate) => candidate.id === action.id);
      const current = task?.suggestion?.[action.control];
      if (task === undefined || current === undefined) return state;
      // Read before the write it precedes (Story 2.4) — this is the Task
      // field's value immediately before the accept, which is what undo must
      // put back.
      const priorFieldValue = controlFieldValue(task, action.control);
      const next = applySuggestionControl(state, action.id, action.control, {
        fieldValue: current.value,
        controlValue: current.value,
        controlState: 'punched',
      });
      // A control that was not `open` is a no-op on `tasks` — the top-level
      // clear above has already done the only thing a no-op accept does to
      // `lastReview` (AC 3's "a no-op accept still clears" row).
      if (next === state) return next;
      // The snapshot's `control` is a cast rather than a proof, same as
      // `revertSnapshot`'s own — `action.control` is not narrowed to a single
      // member of `SuggestionControlKey` here, so the compiler is told that
      // `priorFieldValue` and `current.value` share its specific `K`, which
      // `applySuggestionControl`'s own three-way write just enforced at
      // runtime.
      const snapshot = {
        control: action.control,
        priorFieldValue,
        priorControlValue: current.value,
      } as SuggestionReviewSnapshot;
      return { ...next, lastReview: { taskId: action.id, snapshots: [snapshot] } };
    }
    case 'suggestion/control-edited': {
      // The user's own value, written in place of the proposed one, for this
      // control alone (AC 2) — and the control's stored `value` moves to
      // match, so the panel never shows a value the Task does not carry.
      const task = state.tasks.find((candidate) => candidate.id === action.id);
      const current = task?.suggestion?.[action.control];
      if (task === undefined || current === undefined) return state;
      const priorFieldValue = controlFieldValue(task, action.control);
      // The *original proposal*, captured before this edit's own write
      // overwrites the control's stored value with the user's applied one
      // (Design Notes) — not the value the user just chose.
      const priorControlValue = current.value;
      const next = applySuggestionControl(state, action.id, action.control, {
        fieldValue: action.value,
        controlValue: action.value,
        controlState: 'punched',
      });
      if (next === state) return next;
      // A blank/whitespace-only Summary edit normalizes the Task's own field
      // to `null` here, in the same reduce call that sets `lastReview` below
      // — not as a second dispatch. A second dispatch would run through this
      // function's own top-of-reduce clear and wipe the slot this case just
      // set, since only `suggestion/control-undo` is exempt from it.
      const withNormalizedSummary =
        action.control === 'summary' && (action.value as string).trim() === ''
          ? mergeOneTask(next, action.id, { summary: null })
          : next;
      const snapshot = { control: action.control, priorFieldValue, priorControlValue } as SuggestionReviewSnapshot;
      return { ...withNormalizedSummary, lastReview: { taskId: action.id, snapshots: [snapshot] } };
    }
    case 'suggestion/control-undo': {
      // No payload: there is one slot, global to the store, so there is
      // nothing to look up beyond it (Design Notes).
      const review = state.lastReview;
      if (review === null) return state;
      const matchIndex = state.tasks.findIndex((task) => task.id === review.taskId);
      // The slot clears either way (AC 3) — "Undo after the Task is gone"
      // still clears to `null` and touches no Task (I/O matrix).
      if (matchIndex === -1) return { ...state, lastReview: null };
      const tasks = state.tasks.map((task, index) => {
        if (index !== matchIndex) return task;
        let reverted = task;
        for (const snapshot of review.snapshots) {
          reverted = revertSnapshot(reverted, snapshot);
        }
        return reverted;
      });
      return { ...state, tasks, lastReview: null };
    }
    case 'suggestion/control-struck': {
      // The control's own current value stands — strike writes no Task field
      // (AC 3), so `fieldValue` is omitted, and the value carried forward on
      // the control itself is whatever it already was.
      const current = state.tasks.find((task) => task.id === action.id)?.suggestion?.[action.control];
      if (current === undefined) return state;
      return applySuggestionControl(state, action.id, action.control, {
        controlValue: current.value,
        controlState: 'struck',
      });
    }
    case 'suggestion/all-punched':
      return applyToAllOpenControls(state, action.id, 'punched');
    case 'suggestion/all-struck':
      return applyToAllOpenControls(state, action.id, 'struck');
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
  // restore (AD-7). `lastReview` is `null` for the same reason — no undo
  // survives a reload either (Story 2.4, AC 4).
  return {
    tasks: value,
    readFailure: failure,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };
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

/**
 * A `TaskSuggestion` — every control still `'open'`, straight off
 * `proposeForTask`/`resolveModelSuggestion` — read back as the engine's raw
 * `Suggestion` (Story 8.1).
 *
 * `mergeFreshSuggestion` needs the fresh *value* of each control, not its
 * state (every control here is `'open'` regardless of which engine
 * produced it), so this undoes `toTaskSuggestion`'s own wrapping rather than
 * adding a second return shape to `suggestion-service.ts`, which Boundaries
 * says to reuse unchanged.
 */
function toSuggestion(taskSuggestion: TaskSuggestion): Suggestion {
  return {
    engine: taskSuggestion.engine,
    tags: taskSuggestion.tags.value,
    priority: taskSuggestion.priority.value,
    summary: taskSuggestion.summary.value,
  };
}

/**
 * "Suggest again"'s whole effect (Story 8.1, AC 1, AC 2, AC 5, AC 7),
 * extracted out of the `requestFreshSuggestion` hook below exactly the way
 * `captureTask` above is already extracted out of `createTaskFromText` — a
 * plain function, so the gate, the fallback and the two dispatches it makes
 * can be exercised directly, with no React render needed to prove them.
 *
 * `state` and `today` are arguments rather than something this function
 * closes over, and every dispatch goes through the `dispatch` it is handed
 * — the hook's own `useCallback` supplies the live values on every call, so
 * a render in between two presses always sees the current Task. Both
 * `maySuggestAgain` and the already-pending check gate here, in addition to
 * the UI's own disabled attribute (AC 5), because a caller — a test, a
 * future surface — may call this with neither guard in front of it.
 */
export function requestFreshSuggestionEffect(
  state: StoreState,
  id: string,
  today: LocalDate,
  apiKeyStorage: ApiKeyStorage,
  settingsStorage: SettingsStorage,
  engine: SuggestionEngine,
  dispatch: (action: Action) => void,
): void {
  const task = state.tasks.find((candidate) => candidate.id === id);
  if (task === undefined) return;
  if (state.pendingSuggestionTaskIds.has(id)) return;
  if (!maySuggestAgain(task)) return;

  dispatch({ type: 'suggestion/refresh-requested', id });

  // The due-date span is re-derived the same way `captureTask` derives it,
  // even though a refresh never touches `dueDate` itself (FR-23's, never a
  // Suggestion's, to propose): `proposeForTask`'s Summary rule strips the
  // date phrase using this span, and skipping the re-parse would leave that
  // phrase in a refreshed Summary for a Task whose text contains a date
  // word — not "exactly as initial capture does" (AC 7).
  const parsed = parseDateWord(task.text, today);
  // The Rule Engine's own Suggestion, computed once — the fallback for the
  // async path, and the whole answer when the gate is closed.
  const fallback = proposeForTask(task, parsed === null ? null : parsed.span);

  // The gate, read fresh for this request (AD-3), same as capture.
  if (!mayAttemptModelEngine(apiKeyStorage, settingsStorage)) {
    dispatch({ type: 'suggestion/refreshed', id, suggestion: toSuggestion(fallback) });
    return;
  }

  // Unreachable today, same as `createTaskFromText`'s own guard: the gate
  // above already confirmed a key is present. Guarded anyway so a refresh
  // can never stay pending forever (NFR-6).
  const apiKey = apiKeyStorage.readKey();
  if (apiKey === null) {
    dispatch({ type: 'suggestion/refreshed', id, suggestion: toSuggestion(fallback) });
    return;
  }

  // Exactly one call, fired after the dispatch above and never awaited — the
  // same "dispatch pending, then decide" order `createTaskFromText` follows
  // (FR-8, NFR-1).
  void resolveModelSuggestion(engine, apiKey, task.text, fallback).then((outcome) => {
    dispatch({ type: 'suggestion/refreshed', id, suggestion: toSuggestion(outcome.suggestion) });
    dispatch({ type: 'model-engine/failure-updated', update: outcome.failureUpdate });
  });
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
  /** Punches one control of one Task's Suggestion (FR-10, Story 2.3, AC 1). */
  readonly punchSuggestionControl: (id: string, control: SuggestionControlKey) => void;
  /** Edits one control and applies the user's own value (FR-10, Story 2.3, AC 2). */
  readonly editSuggestionControl: (id: string, edit: SuggestionControlEdit) => void;
  /** Strikes one control, writing no Task field (FR-10, Story 2.3, AC 3). */
  readonly strikeSuggestionControl: (id: string, control: SuggestionControlKey) => void;
  /** Undoes the most recently accepted control, if any (Story 2.4, AC 1). */
  readonly undoLastReview: () => void;
  /** Punches every currently-`open` control of one Task's Suggestion (FR-10, Story 2.5, AC 1). */
  readonly punchAllSuggestionControls: (id: string) => void;
  /** Strikes every currently-`open` control of one Task's Suggestion (FR-10, Story 2.5, AC 2). */
  readonly strikeAllSuggestionControls: (id: string) => void;
  /**
   * "Suggest again": re-runs the same gate/fallback sequence
   * `createTaskFromText` uses and merges the result into the named Task's
   * Suggestion (FR-22, Story 8.1, AC 1, AC 4, AC 5, AC 6, AC 7).
   */
  readonly requestFreshSuggestion: (id: string) => void;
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
  /**
   * The API Key port, read fresh on every capture (Story 6.3, AD-3) to
   * decide whether the Model Engine may be attempted, and again for the key
   * value itself when it may.
   */
  apiKeyStorage: ApiKeyStorage;
  /** The Cloud Suggestions consent port, read fresh on every capture alongside `apiKeyStorage` (AD-3). */
  settingsStorage: SettingsStorage;
  /**
   * The Model Engine, called at most once per capture when the gate is open
   * (Story 6.3, AD-14). A prop rather than a module-scope construction here,
   * same as `storage` and `ids` above — the composition root is the only
   * place an adapter is built.
   */
  engine: SuggestionEngine;
  children: ReactNode;
}

export function StoreProvider({
  storage,
  ids,
  today,
  apiKeyStorage,
  settingsStorage,
  engine,
  children,
}: StoreProviderProps) {
  const reducer = useMemo(() => createPersistingReducer(storage), [storage]);
  const [state, dispatch] = useReducer(reducer, storage, initialStoreState);

  const createTaskFromText = useCallback(
    (text: string): Task | null => {
      const task = captureTask(ids, text, today);
      if (task === null) return null;

      // The gate, read fresh for this request (AD-3) — a key with consent
      // off, or consent with no key, both take the unchanged Rule-Engine-only
      // path below.
      if (!mayAttemptModelEngine(apiKeyStorage, settingsStorage)) {
        dispatch({ type: 'task/created', task });
        return task;
      }

      // The Rule Engine's own Suggestion, computed once already by
      // `captureTask`/`proposeForTask` — held as the fallback for the async
      // path and never recomputed, never discarded, even though the Task
      // that carries it starts with `suggestion: null` below.
      const fallback = task.suggestion;
      const pendingTask: Task = { ...task, suggestion: null };
      dispatch({ type: 'task/created', task: pendingTask });
      dispatch({ type: 'suggestion/requested', id: pendingTask.id });

      // `apiKeyStorage.readKey()` cannot be `null` here — the gate above
      // already read `readKey() !== null` as one of its two inputs — but the
      // boolean gate does not carry the string itself, so it is read again
      // for its value, still within this same synchronous call.
      const apiKey = apiKeyStorage.readKey();
      if (apiKey === null || fallback === null) {
        // Unreachable today — `mayAttemptModelEngine` above already
        // confirmed a key is present, and `captureTask` always attaches a
        // non-null Rule Engine Suggestion. Guarded anyway: `pendingTask`
        // above already dispatched `suggestion/requested`, and NFR-6 forbids
        // a Task that stays pending forever with no Suggestion ever
        // attached — so if either invariant is ever weakened by a future
        // change, this still clears the pending flag immediately rather than
        // leaving it stuck.
        dispatch({ type: 'suggestion/arrived', id: pendingTask.id, suggestion: fallback });
        return pendingTask;
      }

      // Exactly one call, kicked off here and nowhere else (AD-14) — fired
      // after the dispatches above, its `.then` landing after this function
      // has already returned, never awaited on this path (FR-8, NFR-1).
      // `resolveModelSuggestion` never throws (its own port contract
      // guarantees `propose` never rejects), so there is nothing to catch.
      void resolveModelSuggestion(engine, apiKey, text, fallback).then((outcome) => {
        dispatch({ type: 'suggestion/arrived', id: pendingTask.id, suggestion: outcome.suggestion });
        dispatch({ type: 'model-engine/failure-updated', update: outcome.failureUpdate });
      });

      return pendingTask;
    },
    [ids, today, apiKeyStorage, settingsStorage, engine],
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
  // No value to carry: the proposed value already lives in `TaskSuggestion`,
  // and the reducer reads it from there (Story 2.3, AC 1).
  const punchSuggestionControl = useCallback(
    (id: string, control: SuggestionControlKey): void => {
      dispatch({ type: 'suggestion/control-punched', id, control });
    },
    [],
  );

  // The control and its value ride together, as `SuggestionControlEdit`
  // already types them, so `{ control: 'priority', value: ['school'] }`
  // cannot reach the reducer (Story 2.3, AC 2).
  const editSuggestionControl = useCallback((id: string, edit: SuggestionControlEdit): void => {
    dispatch({ type: 'suggestion/control-edited', id, ...edit });
  }, []);

  // No value at all: strike writes no Task field, only the control's own
  // state (Story 2.3, AC 3).
  const strikeSuggestionControl = useCallback(
    (id: string, control: SuggestionControlKey): void => {
      dispatch({ type: 'suggestion/control-struck', id, control });
    },
    [],
  );

  const deleteTask = useCallback((id: string): void => {
    dispatch({ type: 'task/deleted', id });
  }, []);

  // No arguments: there is exactly one slot, global to the store, so no
  // caller is ever choosing which undo to perform (Design Notes).
  const undoLastReview = useCallback((): void => {
    dispatch({ type: 'suggestion/control-undo' });
  }, []);

  // The id alone: every control it acts on, and the value each one writes,
  // is read from `TaskSuggestion` inside the reducer, same as a single punch
  // (Story 2.5, AC 1, AC 6).
  const punchAllSuggestionControls = useCallback((id: string): void => {
    dispatch({ type: 'suggestion/all-punched', id });
  }, []);

  // The id alone, and no value to carry: Strike all writes no Task field,
  // same as a single strike (Story 2.5, AC 2, AC 6).
  const strikeAllSuggestionControls = useCallback((id: string): void => {
    dispatch({ type: 'suggestion/all-struck', id });
  }, []);

  // "Suggest again" (Story 8.1, AC 1, AC 2, AC 5, AC 7): `requestFreshSuggestionEffect`
  // above is the whole of it — this hook only supplies the live `state`,
  // `today`, ports, `engine` and `dispatch` on every call, so a render in
  // between two presses always sees the current Task.
  const requestFreshSuggestion = useCallback(
    (id: string): void => {
      requestFreshSuggestionEffect(state, id, today, apiKeyStorage, settingsStorage, engine, dispatch);
    },
    [state, today, apiKeyStorage, settingsStorage, engine],
  );

  const value = useMemo<StoreValue>(
    () => ({
      state,
      createTaskFromText,
      editTaskField,
      completeTask,
      unCompleteTask,
      deleteTask,
      punchSuggestionControl,
      editSuggestionControl,
      strikeSuggestionControl,
      undoLastReview,
      punchAllSuggestionControls,
      strikeAllSuggestionControls,
      requestFreshSuggestion,
    }),
    [
      state,
      createTaskFromText,
      editTaskField,
      completeTask,
      unCompleteTask,
      deleteTask,
      punchSuggestionControl,
      editSuggestionControl,
      strikeSuggestionControl,
      undoLastReview,
      punchAllSuggestionControls,
      strikeAllSuggestionControls,
      requestFreshSuggestion,
    ],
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
 * This session's read failure, if any — read for the first time by Settings
 * (Story 2.6, AC 4). `null` means the last read succeeded, or none has
 * happened yet.
 */
export function useReadFailure(): StorageFailure | null {
  return useStore().state.readFailure;
}

/**
 * This session's write failure, if any — read for the first time by Settings
 * (Story 2.6, AC 4). `null` means the last write succeeded, or none has
 * happened yet.
 */
export function useWriteFailure(): StorageFailure | null {
  return useStore().state.writeFailure;
}

/**
 * Ids of Tasks with a Suggestion request in flight — the second source of the
 * start triangle (AD-7). Empty until Epic 6's Model Engine has a caller slow
 * enough to dispatch `suggestion/requested`.
 */
export function usePendingSuggestionIds(): ReadonlySet<string> {
  return useStore().state.pendingSuggestionTaskIds;
}

/**
 * Why the Model Engine stopped working, if it has, latched for the session
 * (Story 6.4, AD-4). `null` means the last attempt succeeded, or none has
 * happened yet. Unused by any surface until Story 6.5, the same precedent
 * `suggestion/requested` already set by sitting unused since Epic 2.
 */
export function useModelEngineFailure(): PersistentFailureReason | null {
  return useStore().state.modelEngineFailure;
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

/**
 * Punches one control of one Task's Suggestion (FR-10, Story 2.3, AC 1).
 *
 * The id and the control alone — the value is already the proposal sitting in
 * `TaskSuggestion`, so no surface is in a position to punch a control to a
 * value it was never shown.
 */
export function usePunchSuggestionControl(): (id: string, control: SuggestionControlKey) => void {
  return useStore().punchSuggestionControl;
}

/**
 * Edits one control and applies the user's own value in place of the proposed
 * one (FR-10, Story 2.3, AC 2).
 *
 * The control and its value ride together as `SuggestionControlEdit`, so a
 * Tags value cannot reach the Priority field or vice versa.
 */
export function useEditSuggestionControl(): (id: string, edit: SuggestionControlEdit) => void {
  return useStore().editSuggestionControl;
}

/**
 * Strikes one control, writing no Task field (FR-10, Story 2.3, AC 3).
 *
 * The id and the control alone: strike has no value to carry, because nothing
 * about the Task moves.
 */
export function useStrikeSuggestionControl(): (id: string, control: SuggestionControlKey) => void {
  return useStore().strikeSuggestionControl;
}

/**
 * The one undo slot, global to the store (Story 2.4, AD-7).
 *
 * `null` whenever there is nothing to undo: no accept has happened yet this
 * session, or anything else has happened since the last one.
 */
export function useLastReview(): LastReview | null {
  return useStore().state.lastReview;
}

/**
 * Undoes the most recently accepted control, if any (Story 2.4, AC 1).
 *
 * No arguments: there is exactly one slot, so no caller is ever in a position
 * to name which undo to perform. Calling it with nothing pending is a no-op.
 */
export function useUndoLastReview(): () => void {
  return useStore().undoLastReview;
}

/**
 * Punches every currently-`open` control of one Task's Suggestion, in one
 * dispatched action (FR-10, Story 2.5, AC 1, AC 6).
 *
 * The id alone — every control it acts on, and the value each one writes, is
 * read from `TaskSuggestion` inside the reducer, exactly as a single punch
 * already is.
 */
export function usePunchAllSuggestionControls(): (id: string) => void {
  return useStore().punchAllSuggestionControls;
}

/**
 * Strikes every currently-`open` control of one Task's Suggestion, in one
 * dispatched action (FR-10, Story 2.5, AC 2, AC 6).
 *
 * The id alone: Strike all has no value to carry, same as a single strike.
 */
export function useStrikeAllSuggestionControls(): (id: string) => void {
  return useStore().strikeAllSuggestionControls;
}

/**
 * "Suggest again": re-runs the Suggestion Engine for an existing Task
 * (FR-22, Story 8.1, AC 1, AC 5).
 *
 * The id alone — the gate, the fallback and the merge all happen inside the
 * store. A no-op when a refresh is already pending for the Task or
 * `maySuggestAgain` says it is not yet eligible (AC 2, AC 5), both checked
 * again here even though the UI's own `disabled` attribute already means a
 * press cannot normally reach this call.
 */
export function useRequestFreshSuggestion(): (id: string) => void {
  return useStore().requestFreshSuggestion;
}
