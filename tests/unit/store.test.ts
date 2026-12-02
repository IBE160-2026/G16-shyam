import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  captureTask,
  createPersistingReducer,
  initialStoreState,
  reduce,
  requestFreshSuggestionEffect,
  type Action,
  type StoreState,
} from '../../src/app/store';
import { STORAGE_KEYS } from '../../src/adapters/local-storage';
import { DEFAULT_RETENTION_DAYS } from '../../src/core/constants';
import { createTask, type Task } from '../../src/core/task';
import type { EngineResult, Suggestion, TaskSuggestion } from '../../src/core/suggestion';
import type { Ids } from '../../src/ports/id';
import type { ApiKeyStorage, SettingsStorage, StorageFailure, StorageRead, StorageWrite, TaskStorage } from '../../src/ports/storage';
import type { SuggestionEngine } from '../../src/ports/suggestion-engine';

/**
 * The single store: its named actions, the single-writer rule, and what happens
 * when storage will not take the write (AC 1, AC 4, AC 5, AD-6).
 *
 * The state transitions are tested as the pure function they are, and the one
 * place that writes is tested through a recording fake. The two rules that
 * cannot be shown by exercising a function — "no other module writes storage"
 * and "nothing on the capture path is awaited" — are checked mechanically over
 * the source tree, because both are properties of the whole codebase and both
 * fail silently when they are broken.
 */

const SRC = fileURLToPath(new URL('../../src', import.meta.url));

/** Every `.ts`/`.tsx` file under `src/`, excluding the lint fixtures. */
function sourceFiles(directory = SRC): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__fixtures__') continue;
      found.push(...sourceFiles(path));
    } else if (/\.tsx?$/.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/**
 * A file's code with its comments removed.
 *
 * Every mechanical check below looks for a word, and the project's own
 * documentation uses those words constantly — `src/ports/storage.ts` explains
 * what happens when `localStorage` is absent, and `src/app/store.tsx` explains
 * why nothing on the capture path is `async`. Prose about a rule must not fail
 * the rule.
 */
function code(path: string): string {
  return (
    readFileSync(path, 'utf8')
      .replaceAll(/\/\*[\s\S]*?\*\//g, '')
      // Trailing comments too, not only line-initial ones: a note written
      // beside real code — `backing.getItem(key); // localStorage can throw` —
      // is still prose, and stripping only whole comment lines would fail the
      // assertion on it.
      .replaceAll(/\/\/.*$/gm, '')
  );
}

/** A counter, injected where the browser would use `crypto.randomUUID()`. */
function countingIds(): Ids {
  let next = 0;
  return {
    newId(): string {
      next += 1;
      return `id-${String(next)}`;
    },
  };
}

interface RecordingStorage extends TaskStorage {
  readonly writes: readonly Task[][];
  failWrite: StorageFailure | null;
}

function recordingStorage(initial: readonly Task[] = []): RecordingStorage {
  const writes: Task[][] = [];
  return {
    writes,
    failWrite: null,
    readTasks(): StorageRead<readonly Task[]> {
      return { value: initial, failure: null };
    },
    writeTasks(tasks): StorageWrite {
      if (this.failWrite !== null) return { failure: this.failWrite };
      writes.push([...tasks]);
      return { failure: null };
    },
  };
}

const EMPTY: StoreState = { tasks: [], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };

/** A fake `ApiKeyStorage` that answers with whatever `key` is set to (mirrors `suggestion-service.test.ts`). */
function fakeApiKeyStorage(key: string | null): ApiKeyStorage {
  return {
    readKey: () => key,
    writeKey: () => undefined,
    clearKey: () => undefined,
  };
}

/**
 * A fake `SettingsStorage` that answers with whatever `enabled` is set to.
 * `retentionDays` defaults to `DEFAULT_RETENTION_DAYS` — nothing in this
 * file's tests exercises the retention window itself (Story 8.2's own unit
 * coverage lives in `local-storage.test.ts`), but the fake has to satisfy
 * the port's full shape.
 */
function fakeSettingsStorage(enabled: boolean): SettingsStorage {
  return {
    readCloudSuggestions: () => enabled,
    writeCloudSuggestions: () => undefined,
    readRetentionDays: () => DEFAULT_RETENTION_DAYS,
    writeRetentionDays: () => undefined,
  };
}

/** A fake `SuggestionEngine` that records every `propose` call and answers with `result`. */
function fakeEngine(result: EngineResult): { engine: SuggestionEngine; calls: Array<[string, string]> } {
  const calls: Array<[string, string]> = [];
  return {
    calls,
    engine: {
      async propose(text: string, apiKey: string): Promise<EngineResult> {
        calls.push([text, apiKey]);
        return result;
      },
    },
  };
}

/** Every action a call records, in order — the `dispatch` `requestFreshSuggestionEffect` is handed in these tests. */
function recordingDispatch(): { dispatch: (action: Action) => void; actions: Action[] } {
  const actions: Action[] = [];
  return { dispatch: (action) => actions.push(action), actions };
}

/**
 * Monday 2026-11-16 — the reference date, passed in as the argument it is.
 *
 * `captureTask` takes it because FR-23 resolves date words against it (AD-2).
 * Nothing here reads a clock, so every assertion below is identical on any day,
 * in any zone, on any machine (NFR-10, AC 7).
 */
const MONDAY = '2026-11-16';

describe('the named actions', () => {
  it('has exactly the mutations the app can perform', () => {
    // Five, one per act the app can carry out: capture (1.2), a field edit
    // (1.5), the two halves of completion (1.6) and deletion (1.7). Deletion
    // carries its own rather than any of these widening into a generic
    // `task/changed`.
    const actions: Action[] = [
      { type: 'task/created', task: createTask('id-1', 'Pay rent') },
      { type: 'task/field-edited', id: 'id-1', edit: { priority: 'high' } },
      { type: 'task/completed', id: 'id-1', completedAt: MONDAY },
      { type: 'task/un-completed', id: 'id-1' },
      { type: 'task/deleted', id: 'id-1' },
    ];
    expect(actions.map((action) => action.type)).toEqual([
      'task/created',
      'task/field-edited',
      'task/completed',
      'task/un-completed',
      'task/deleted',
    ]);
  });

  it('task/created puts the new Task at the head of the list', () => {
    const first = createTask('id-1', 'Pay rent');
    const second = createTask('id-2', 'Submit assignment in IBE160');

    const afterFirst = reduce(EMPTY, { type: 'task/created', task: first });
    const afterSecond = reduce(afterFirst, { type: 'task/created', task: second });

    // Newest first: the record you just captured is the one you are looking
    // for, and at 360 px that is the difference between seeing it and
    // scrolling for it.
    expect(afterSecond.tasks).toEqual([second, first]);
  });

  it('does not mutate the state it was given', () => {
    const before: StoreState = {
      tasks: [createTask('id-1', 'Pay rent')],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    };
    const after = reduce(before, { type: 'task/created', task: createTask('id-2', 'Study') });

    expect(before.tasks).toHaveLength(1);
    expect(after.tasks).not.toBe(before.tasks);
  });
});

describe('capture', () => {
  it('creates a Task at FR-1 defaults with an id from the port', () => {
    const task = captureTask(countingIds(), 'Submit assignment in IBE160', MONDAY);
    expect(task).toEqual({
      id: 'id-1',
      text: 'Submit assignment in IBE160',
      dueDate: null,
      notes: null,
      project: null,
      tags: [],
      priority: 'medium',
      summary: null,
      completedAt: null,
      suggestion: {
        engine: 'rule',
        tags: { value: ['school'], state: 'open' },
        priority: { value: 'high', state: 'open' },
        summary: { value: 'Submit assignment in IBE160', state: 'open' },
      },
      strickenControls: [],
      textAtLastSuggestion: null,
    });
  });

  it('creates nothing from a whitespace-only sentence, and says nothing', () => {
    const ids = countingIds();
    for (const blank of ['', ' ', '   ', '\t', '\n', ' \t\n ']) {
      expect(captureTask(ids, blank, MONDAY)).toBeNull();
    }
    // The id port was never asked either: nothing was created, so nothing was
    // allocated.
    expect(captureTask(ids, 'real', MONDAY)?.id).toBe('id-1');
  });

  it('stores the text verbatim even when it has edge whitespace', () => {
    expect(captureTask(countingIds(), '  Pay rent  ', MONDAY)?.text).toBe('  Pay rent  ');
  });
});

describe('the date word, applied at capture (FR-23)', () => {
  it('sets the due date from the date word the user already typed', () => {
    // AC 1, through the only funnel from text to Task there is. The reference
    // date is an argument, never a clock read, so this holds on any day.
    const task = captureTask(countingIds(), 'Submit assignment in IBE160 Friday', MONDAY);
    expect(task?.dueDate).toBe('2026-11-20');
  });

  it('leaves the sentence byte-identical, date word included', () => {
    const text = '  Pay RENT on Friday  ';
    const task = captureTask(countingIds(), text, MONDAY);
    // Parsing is a read. The date word is not consumed, stripped or normalised
    // out of the text it came from (FR-23).
    expect(task?.text).toBe(text);
    expect(task?.dueDate).toBe('2026-11-20');
  });

  it('creates the Task with no due date when nothing is recognised', () => {
    // AC 4: no date, no error, and a Task all the same.
    const task = captureTask(countingIds(), 'Pay RENT på fredag', MONDAY);
    expect(task?.text).toBe('Pay RENT på fredag');
    expect(task?.dueDate).toBeNull();
  });

  it('applies it directly rather than proposing it', () => {
    // PRD §13 item 2: the user typed the date, so there is nothing to review.
    // A Suggestion would arrive as its own action and leave `dueDate` null
    // here — this Task is complete the moment it is created.
    const task = captureTask(countingIds(), 'Call tomorrow', MONDAY);
    expect(task?.dueDate).toBe('2026-11-17');
    expect(task?.summary).toBeNull();
  });

  it('resolves against the reference date it is given, and no other', () => {
    // The same sentence, two reference dates, two answers — the mechanical
    // form of "the clock reaches capture as an argument" (AD-2). A module-scope
    // clock read would make these two equal.
    const dueDateOn = (today: string): string | null | undefined =>
      captureTask(countingIds(), 'Email Monday', today)?.dueDate;
    expect(dueDateOn(MONDAY)).toBe('2026-11-16');
    expect(dueDateOn('2026-11-19')).toBe('2026-11-23');
  });

  it('refuses a whitespace-only sentence even when it carries a date word', () => {
    expect(captureTask(countingIds(), '  \t  ', MONDAY)).toBeNull();
  });
});

describe('the Rule Engine proposal, attached at capture (Story 2.1)', () => {
  it('attaches a Suggestion synchronously, every control open', () => {
    const task = captureTask(countingIds(), 'Figure out the thing', MONDAY);
    expect(task?.suggestion).toEqual({
      engine: 'rule',
      tags: { value: [], state: 'open' },
      priority: { value: 'medium', state: 'open' },
      summary: { value: 'Figure out the thing', state: 'open' },
    });
  });

  it('strips the parsed due-date phrase out of the Summary, not the stored text', () => {
    const task = captureTask(countingIds(), 'Submit assignment in IBE160 Friday', MONDAY);
    expect(task?.text).toBe('Submit assignment in IBE160 Friday');
    expect(task?.dueDate).toBe('2026-11-20');
    expect(task?.suggestion?.summary.value).toBe('Submit assignment in IBE160');
  });

  it('gives the same Suggestion for the same text and reference date, every time', () => {
    const once = captureTask(countingIds(), 'Submit assignment in IBE160 Friday', MONDAY);
    const twice = captureTask(countingIds(), 'Submit assignment in IBE160 Friday', MONDAY);
    expect(once?.suggestion).toEqual(twice?.suggestion);
  });
});

describe('the single writer', () => {
  it('writes the whole document, synchronously, on every mutation', () => {
    const storage = recordingStorage();
    const reducer = createPersistingReducer(storage);

    const first = createTask('id-1', 'Pay rent');
    const second = createTask('id-2', 'Study');
    const afterFirst = reducer(EMPTY, { type: 'task/created', task: first });
    reducer(afterFirst, { type: 'task/created', task: second });

    // Two mutations, two writes, each of the whole document — AD-6's accepted
    // cost, and the thing FR-8's budget is measured against.
    expect(storage.writes).toEqual([[first], [second, first]]);
  });

  it('writes the same bytes however many times it is invoked for one action', () => {
    // Idempotence is the design's load-bearing claim, not an incidental
    // property. React invokes reducers more than once per action under
    // StrictMode in development, and may replay a queued action when a render
    // is interrupted — so a write that accumulated, appended or stamped
    // anything per call would corrupt the document in development only, where
    // no gate runs.
    const storage = recordingStorage();
    const reducer = createPersistingReducer(storage);
    const action: Action = { type: 'task/created', task: createTask('id-1', 'Pay rent') };

    const once = reducer(EMPTY, action);
    const twice = reducer(EMPTY, action);

    expect(storage.writes).toHaveLength(2);
    expect(storage.writes[0]).toEqual(storage.writes[1]);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });

  it('is the only thing in src/ that names the storage key', () => {
    const offenders = sourceFiles()
      .filter((path) => relative(SRC, path) !== join('adapters', 'local-storage.ts'))
      .filter((path) => code(path).includes(STORAGE_KEYS.tasks));
    // AD-6: a key spelled in a second file is a second file that can get it
    // wrong — and the reason clearing the API Key in Epic 5 cannot rewrite the
    // task document is that no other module is in a position to.
    expect(offenders.map((path) => relative(SRC, path))).toEqual([]);
  });

  it('is the only thing in src/ that names the API Key storage key (Story 6.1, AD-6)', () => {
    const offenders = sourceFiles()
      .filter((path) => relative(SRC, path) !== join('adapters', 'local-storage.ts'))
      .filter((path) => code(path).includes(STORAGE_KEYS.apikey));
    expect(offenders.map((path) => relative(SRC, path))).toEqual([]);
  });

  it('is the only thing in src/ that names the settings storage key (Story 6.2, AD-6)', () => {
    const offenders = sourceFiles()
      .filter((path) => relative(SRC, path) !== join('adapters', 'local-storage.ts'))
      .filter((path) => code(path).includes(STORAGE_KEYS.settings));
    expect(offenders.map((path) => relative(SRC, path))).toEqual([]);
  });

  it('is the only thing in src/ that reaches a storage API', () => {
    const offenders = sourceFiles()
      .filter((path) => relative(SRC, path) !== join('adapters', 'local-storage.ts'))
      .filter((path) => /\b(localStorage|sessionStorage|indexedDB)\b/.test(code(path)));
    expect(offenders.map((path) => relative(SRC, path))).toEqual([]);
  });
});

describe('task/field-edited', () => {
  /**
   * FR-3's whole promise, as a state transition: one field of one Task moves
   * and nothing else does.
   *
   * The action carries an **id and a one-key patch**, never a whole `Task`. A
   * surface that sent back a Task it captured when it rendered would also send
   * back the six fields as they were then, silently undoing anything that had
   * changed in between — which is the single-writer defect AD-6 exists to
   * prevent, and the reason this reducer merges rather than replaces.
   */
  const first = createTask('id-1', 'Submit assignment in IBE160');
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = { tasks: [first, second], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };

  it('writes one field and leaves the others alone', () => {
    const next = reduce(both, {
      type: 'task/field-edited',
      id: 'id-1',
      edit: { priority: 'high' },
    });
    const edited = next.tasks[0];
    expect(edited?.priority).toBe('high');
    // Every other field of that Task, unchanged.
    expect(edited).toEqual({ ...first, priority: 'high' });
  });

  it('leaves every other Task identical, by reference', () => {
    const next = reduce(both, {
      type: 'task/field-edited',
      id: 'id-1',
      edit: { notes: 'Hand in the PDF' },
    });
    // Not merely equal: the same object. A reducer that rebuilt every Task
    // would make React re-render every record for one field's edit.
    expect(next.tasks[1]).toBe(second);
  });

  it('keeps the order, because editing is not capturing', () => {
    const next = reduce(both, { type: 'task/field-edited', id: 'id-2', edit: { tags: ['school'] } });
    expect(next.tasks.map((task) => task.id)).toEqual(['id-1', 'id-2']);
  });

  it('writes each of the seven editable fields', () => {
    const edits = [
      { text: 'Submit the lab report' },
      { dueDate: '2026-11-20' },
      { notes: 'Hand in the PDF, not the .docx' },
      { project: 'IBE160' },
      { tags: ['school', 'group'] },
      { priority: 'low' },
      { summary: 'Submit assignment' },
    ] as const;
    for (const edit of edits) {
      const next = reduce(both, { type: 'task/field-edited', id: 'id-1', edit });
      expect(next.tasks[0], JSON.stringify(edit)).toEqual({ ...first, ...edit });
    }
  });

  it('clears a nullable field rather than dropping it', () => {
    const dated: Task = {
      ...first,
      dueDate: '2026-11-20',
      notes: 'something',
      project: 'something',
      summary: 'a summary',
    };
    const state: StoreState = { tasks: [dated], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };
    for (const edit of [{ dueDate: null }, { notes: null }, { project: null }, { summary: null }] as const) {
      const next = reduce(state, { type: 'task/field-edited', id: 'id-1', edit });
      expect(next.tasks[0], JSON.stringify(edit)).toEqual({ ...dated, ...edit });
    }
    // Tags clear to the empty list, which is their absence (there is no null).
    const cleared = reduce(
      { tasks: [{ ...first, tags: ['school'] }], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null },
      { type: 'task/field-edited', id: 'id-1', edit: { tags: [] } },
    );
    expect(cleared.tasks[0]?.tags).toEqual([]);
  });

  it('is a no-op for an id no Task carries, down to the state object', () => {
    // A surface outliving its Task — a link kept after a deletion. Returning
    // the identical state is what stops the persisting wrapper writing a
    // document that did not move.
    const next = reduce(both, { type: 'task/field-edited', id: 'missing', edit: { priority: 'low' } });
    expect(next).toBe(both);
  });

  it('persists through the reducer, like every other mutation', () => {
    const storage = recordingStorage([first, second]);
    const reducer = createPersistingReducer(storage);
    const next = reducer(both, {
      type: 'task/field-edited',
      id: 'id-2',
      edit: { summary: 'Rent for December' },
    });

    expect(storage.writes).toHaveLength(1);
    expect(storage.writes[0]?.[1]?.summary).toBe('Rent for December');
    expect(next.writeFailure).toBeNull();
  });

  it('keeps the Task in state when the write is refused', () => {
    const storage = recordingStorage([first]);
    const reducer = createPersistingReducer(storage);
    storage.failWrite = 'quota-exceeded';
    const next = reducer(
      { tasks: [first], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null },
      { type: 'task/field-edited', id: 'id-1', edit: { priority: 'high' } },
    );
    // An edit that could not be stored still happened, exactly as a capture
    // that could not be stored still happened (AC 5 of Story 1.2).
    expect(next.tasks[0]?.priority).toBe('high');
    expect(next.writeFailure).toBe('quota-exceeded');
  });
});

describe('task/completed and task/un-completed', () => {
  /**
   * FR-5's whole promise, as two state transitions: one date field moves, and
   * the act is reversible by its own inverse.
   *
   * **The date comes from the action**, never from inside the reducer. `core/`
   * reads no clock (AD-1) and the store is not allowed one either: the provider
   * already receives `today` from the Clock port, so the hook stamps it and the
   * reducer merges it. Every assertion here therefore passes a literal, which
   * is what makes it identical on any day, in any zone, on any machine
   * (NFR-10).
   */
  const first = createTask('id-1', 'Submit assignment in IBE160');
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = { tasks: [first, second], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };

  /** The same Task with every other field set, so "only `completedAt`" has something to prove. */
  const full: Task = {
    ...first,
    dueDate: '2026-11-20',
    notes: 'Hand in the PDF, not the .docx',
    tags: ['school', 'group'],
    priority: 'high',
    summary: 'Submit assignment in IBE160',
  };

  it('stamps the date the action carried, and moves nothing else', () => {
    const next = reduce(both, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    expect(next.tasks[0]?.completedAt).toBe(MONDAY);
    // Every other field of that Task, unchanged — field by field, not by
    // spot-checking one of them.
    expect(next.tasks[0]).toEqual({ ...first, completedAt: MONDAY });
  });

  it('stamps it on a Task with every other field set, and only it', () => {
    const state: StoreState = { tasks: [full], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };
    const next = reduce(state, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    expect(next.tasks[0]).toEqual({ ...full, completedAt: MONDAY });
  });

  it('records a day and no time of day (AC 6)', () => {
    const next = reduce(both, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    // A `LocalDate` and nothing more: no hours, no zone, no instant. AD-2's
    // accepted consequence, asserted rather than assumed — the field is typed
    // `LocalDate`, and this is the check that the value written through it is
    // the whole of what the document carries.
    expect(next.tasks[0]?.completedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('writes no completed boolean and no archived flag (AC 2, AD-7)', () => {
    const next = reduce(both, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    // Completion is one date and nothing else. A stored flag would be a second
    // source of truth free to disagree with the date it came from, which is why
    // `isCompleted` and `isArchived` derive both answers on every render.
    const keys = Object.keys(next.tasks[0] ?? {});
    expect(keys).toEqual(Object.keys(first));
    expect(keys).not.toContain('completed');
    expect(keys).not.toContain('archived');
  });

  it('clears the date when the Task is un-completed, and restores nothing else', () => {
    const completed = reduce(both, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    const undone = reduce(completed, { type: 'task/un-completed', id: 'id-1' });
    // Back to the Task exactly as it was: `null` is where every Task starts,
    // so un-completing has nothing else to put back (AC 3).
    expect(undone.tasks[0]).toEqual(first);
    expect(undone.tasks[0]?.completedAt).toBeNull();
  });

  it('un-completes a Task that was never completed, without inventing a change', () => {
    const next = reduce(both, { type: 'task/un-completed', id: 'id-1' });
    // Already `null`: the array is new and the bytes are not, which is the
    // honest price of not comparing field values in the reducer. What matters
    // is that the Task itself is untouched.
    expect(next.tasks[0]).toEqual(first);
  });

  it('leaves every other Task identical, by reference', () => {
    const next = reduce(both, { type: 'task/completed', id: 'id-1', completedAt: MONDAY });
    // Not merely equal: the same object. Ticking one record must not re-render
    // the other fourteen.
    expect(next.tasks[1]).toBe(second);
    expect(reduce(next, { type: 'task/un-completed', id: 'id-1' }).tasks[1]).toBe(second);
  });

  it('keeps the order, because completing is not capturing', () => {
    const next = reduce(both, { type: 'task/completed', id: 'id-2', completedAt: MONDAY });
    // Newest-first is a capture order, not a modified order: a completed Task
    // keeps its place in the list, struck through (AC 4).
    expect(next.tasks.map((task) => task.id)).toEqual(['id-1', 'id-2']);
  });

  it('is a no-op for an id no Task carries, down to the state object', () => {
    // A record outliving its Task. Returning the identical state is what stops
    // the persisting wrapper writing a document that did not move.
    expect(reduce(both, { type: 'task/completed', id: 'missing', completedAt: MONDAY })).toBe(both);
    expect(reduce(both, { type: 'task/un-completed', id: 'missing' })).toBe(both);
  });

  it('persists through the reducer, like every other mutation', () => {
    const storage = recordingStorage([first, second]);
    const reducer = createPersistingReducer(storage);
    const completed = reducer(both, { type: 'task/completed', id: 'id-2', completedAt: MONDAY });

    expect(storage.writes).toHaveLength(1);
    expect(storage.writes[0]?.[1]?.completedAt).toBe(MONDAY);
    expect(completed.writeFailure).toBeNull();

    // And so does taking it back: AD-6's single writer covers both halves, and
    // no component is ever in a position to write storage itself.
    reducer(completed, { type: 'task/un-completed', id: 'id-2' });
    expect(storage.writes).toHaveLength(2);
    expect(storage.writes[1]?.[1]?.completedAt).toBeNull();
  });

  it('writes the same bytes twice for one action, which is what StrictMode needs', () => {
    // The reason the date rides in the action rather than being read inside the
    // reducer. React invokes reducers more than once per action in development
    // under StrictMode, and may replay a queued action when a render is
    // interrupted — a `Date.now()` in the reducer would make the second
    // invocation write a different document, in development only, where no gate
    // runs.
    const storage = recordingStorage([first, second]);
    const reducer = createPersistingReducer(storage);
    const action: Action = { type: 'task/completed', id: 'id-1', completedAt: MONDAY };

    const once = reducer(both, action);
    const twice = reducer(both, action);

    expect(storage.writes).toHaveLength(2);
    expect(storage.writes[0]).toEqual(storage.writes[1]);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });

  it('keeps the completion in state when the write is refused', () => {
    const storage = recordingStorage([first]);
    const reducer = createPersistingReducer(storage);
    storage.failWrite = 'quota-exceeded';
    const next = reducer(
      { tasks: [first], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null },
      { type: 'task/completed', id: 'id-1', completedAt: MONDAY },
    );
    // A completion that could not be stored still happened, exactly as a
    // capture that could not be stored still happened. The app stays usable in
    // memory for the session, and only Settings ever says otherwise (AD-6).
    expect(next.tasks[0]?.completedAt).toBe(MONDAY);
    expect(next.writeFailure).toBe('quota-exceeded');
  });
});

describe('task/deleted', () => {
  /**
   * FR-4's whole promise, as a state transition: one Task leaves the list, the
   * rest do not move, and there is nothing left behind to restore from.
   *
   * Deletion is the one mutation with **nothing to validate** — no value to
   * parse, no field to narrow, no date to resolve — so it needs no domain
   * function and takes no reference date. Every assertion here is therefore
   * identical on any day, in any zone, on any machine for the same reason as
   * the rest of this file, and for one less reason than the others (NFR-10).
   */
  const first = createTask('id-1', 'Submit assignment in IBE160');
  const second = createTask('id-2', 'Pay rent');
  const third = createTask('id-3', 'Book the room');
  const three: StoreState = {
    tasks: [first, second, third],
    readFailure: null,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };

  it('removes the named Task and no other', () => {
    const next = reduce(three, { type: 'task/deleted', id: 'id-2' });
    expect(next.tasks.map((task) => task.id)).toEqual(['id-1', 'id-3']);
  });

  it('leaves the survivors identical, by reference, and in order', () => {
    const next = reduce(three, { type: 'task/deleted', id: 'id-2' });
    // Not merely equal: the same objects. A reducer that rebuilt the survivors
    // would re-render every remaining record for one deletion — and the order
    // is a capture order, which removing a sibling does not change.
    expect(next.tasks[0]).toBe(first);
    expect(next.tasks[1]).toBe(third);
  });

  it('writes no flag, no tombstone and no second field', () => {
    const next = reduce(three, { type: 'task/deleted', id: 'id-1' });
    // There is no soft delete: the Task is absent, not marked. A `deletedAt`
    // anywhere would be a Task the document still carries and some later list
    // could still be made to show (AC 1, AC 2).
    expect(next.tasks.some((task) => task.id === 'id-1')).toBe(false);
    for (const task of next.tasks) {
      expect(Object.keys(task)).toEqual(Object.keys(first));
    }
  });

  it('deletes a completed Task like any other', () => {
    const completed: Task = { ...first, completedAt: MONDAY };
    const state: StoreState = { tasks: [completed, second], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };
    // Completion is neither a precondition for deletion nor a shield against
    // it: the two acts are distinct, and Archive is not where a deleted Task
    // goes (AC 2).
    const next = reduce(state, { type: 'task/deleted', id: 'id-1' });
    expect(next.tasks).toEqual([second]);
  });

  it('empties the list when the last Task is deleted', () => {
    const one: StoreState = { tasks: [first], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null };
    const next = reduce(one, { type: 'task/deleted', id: 'id-1' });
    // Zero Tasks, and no flag recording that there once were any. The
    // task document's schema has deliberately avoided a "has had a Task" field
    // since Story 1.2, so Today renders first run again — the accepted reading,
    // since `NOTHING ON FILE YET` is literally true of a list the user emptied.
    expect(next.tasks).toEqual([]);
    expect(Object.keys(next)).toEqual([
      'tasks',
      'readFailure',
      'writeFailure',
      'pendingSuggestionTaskIds',
      'lastReview',
      'modelEngineFailure',
    ]);
  });

  it('is a no-op for an id no Task carries, down to the state object', () => {
    // A surface outliving its Task — a second tab, a kept link, a double
    // dispatch. Returning the identical state is what stops the persisting
    // wrapper writing a document that did not move.
    expect(reduce(three, { type: 'task/deleted', id: 'missing' })).toBe(three);
    // Including the empty list, where a filter has nothing to compare.
    expect(reduce(EMPTY, { type: 'task/deleted', id: 'id-1' })).toBe(EMPTY);
  });

  it('persists through the reducer, like every other mutation', () => {
    const storage = recordingStorage([first, second, third]);
    const reducer = createPersistingReducer(storage);
    const next = reducer(three, { type: 'task/deleted', id: 'id-2' });

    // One write, of the shorter document — AD-6's single writer, and the reason
    // a reload cannot bring the Task back.
    expect(storage.writes).toHaveLength(1);
    expect(storage.writes[0]).toEqual([first, third]);
    expect(next.writeFailure).toBeNull();
  });

  it('writes nothing at all for an id no Task carries', () => {
    const storage = recordingStorage([first, second, third]);
    const reducer = createPersistingReducer(storage);
    reducer(three, { type: 'task/deleted', id: 'missing' });
    expect(storage.writes).toEqual([]);
  });

  it('writes the same bytes twice for one action, which is what StrictMode needs', () => {
    const storage = recordingStorage([first, second, third]);
    const reducer = createPersistingReducer(storage);
    const action: Action = { type: 'task/deleted', id: 'id-2' };

    const once = reducer(three, action);
    const twice = reducer(three, action);

    expect(storage.writes).toHaveLength(2);
    expect(storage.writes[0]).toEqual(storage.writes[1]);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });

  it('keeps the Task deleted when the write is refused', () => {
    const storage = recordingStorage([first, second]);
    const reducer = createPersistingReducer(storage);
    storage.failWrite = 'quota-exceeded';
    const next = reducer(
      { tasks: [first, second], readFailure: null, writeFailure: null, pendingSuggestionTaskIds: new Set(), lastReview: null, modelEngineFailure: null },
      { type: 'task/deleted', id: 'id-1' },
    );
    // The deletion happened, exactly as a capture that could not be stored
    // still happened: the app stays usable in memory for the session, and only
    // Settings ever says otherwise (AD-6, AC 5 of Story 1.2). The alternative —
    // putting the Task back because the write failed — would make the list
    // disagree with the screen for the rest of the session.
    expect(next.tasks).toEqual([second]);
    expect(next.writeFailure).toBe('quota-exceeded');
  });
});

describe('suggestion/requested and suggestion/arrived (Story 2.2)', () => {
  /**
   * The start triangle's second source (AD-7): a Task "being set" while a
   * Suggestion request is in flight. Nothing in production dispatches either
   * action yet — the Rule Engine has no I/O — so these are tested directly
   * against `reduce`, for Epic 6's Model Engine to call later.
   */
  const first = createTask('id-1', 'Submit assignment in IBE160');
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = {
    tasks: [first, second],
    readFailure: null,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };

  it('adds the id and shows no other change', () => {
    const next = reduce(both, { type: 'suggestion/requested', id: 'id-1' });
    expect(next.pendingSuggestionTaskIds.has('id-1')).toBe(true);
    // Task fields untouched, and the array itself unmoved.
    expect(next.tasks).toBe(both.tasks);
  });

  it('removes the id on arrival', () => {
    const requested = reduce(both, { type: 'suggestion/requested', id: 'id-1' });
    const arrived = reduce(requested, { type: 'suggestion/arrived', id: 'id-1', suggestion: null });
    expect(arrived.pendingSuggestionTaskIds.has('id-1')).toBe(false);
  });

  it('never arriving leaves the Task fully usable, with no error anywhere', () => {
    const next = reduce(both, { type: 'suggestion/requested', id: 'id-1' });
    // Defaults untouched: nothing about a pending request changes the Task.
    expect(next.tasks[0]).toEqual(first);
  });

  it('is idempotent: a second request leaves the id in the set once', () => {
    const once = reduce(both, { type: 'suggestion/requested', id: 'id-1' });
    const twice = reduce(once, { type: 'suggestion/requested', id: 'id-1' });
    expect(twice.pendingSuggestionTaskIds.size).toBe(1);
    // No change the second time: the identical state object comes back.
    expect(twice).toBe(once);
  });

  it('is a no-op, down to the state object, for an id no Task carries', () => {
    expect(reduce(both, { type: 'suggestion/requested', id: 'missing' })).toBe(both);
    expect(reduce(both, { type: 'suggestion/arrived', id: 'missing', suggestion: null })).toBe(both);
  });

  it('never triggers a write: the persisting reducer sees the same tasks array', () => {
    const storage = recordingStorage([first, second]);
    const reducer = createPersistingReducer(storage);
    const requested = reducer(both, { type: 'suggestion/requested', id: 'id-1' });
    reducer(requested, { type: 'suggestion/arrived', id: 'id-1', suggestion: null });
    // `createPersistingReducer` writes only when `tasks` moves by reference
    // (AD-6); neither action touches it, so storage is never asked to write.
    expect(storage.writes).toEqual([]);
  });
});

describe('suggestion/arrived with a Model Engine Suggestion (Story 6.3)', () => {
  /**
   * The I/O matrix's own rows: a non-`null` `suggestion` attaches when the
   * named Task still exists and is still waiting (`suggestion: null`); it
   * is a no-op on `tasks` — down to the identical array — the moment either
   * condition fails, mirroring every other reducer case's "an id matching
   * nothing is a no-op" contract. The pending flag always clears, either
   * way.
   */
  const modelSuggestion: TaskSuggestion = {
    engine: 'model',
    tags: { value: ['work'], state: 'open' },
    priority: { value: 'high', state: 'open' },
    summary: { value: 'Call the boss', state: 'open' },
  };

  it('attaches the Suggestion to a matching, still-pending Task, and clears the pending flag', () => {
    const pending: Task = { ...createTask('id-1', 'Call the boss'), suggestion: null };
    const state: StoreState = {
      tasks: [pending],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(['id-1']),
      lastReview: null,
      modelEngineFailure: null,
    };

    const next = reduce(state, { type: 'suggestion/arrived', id: 'id-1', suggestion: modelSuggestion });

    expect(next.tasks[0]?.suggestion).toEqual(modelSuggestion);
    expect(next.pendingSuggestionTaskIds.has('id-1')).toBe(false);
  });

  it('is a no-op on tasks, down to the identical array, for an id no Task carries', () => {
    const pending: Task = { ...createTask('id-1', 'Call the boss'), suggestion: null };
    const state: StoreState = {
      tasks: [pending],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    };

    const next = reduce(state, { type: 'suggestion/arrived', id: 'missing', suggestion: modelSuggestion });
    expect(next.tasks).toBe(state.tasks);
  });

  it('is a no-op on tasks when the Task already carries a non-null Suggestion', () => {
    const resolved: Task = {
      ...createTask('id-1', 'Call the boss'),
      suggestion: {
        engine: 'rule',
        tags: { value: [], state: 'open' },
        priority: { value: 'medium', state: 'open' },
        summary: { value: 'Call the boss', state: 'open' },
      },
    };
    const state: StoreState = {
      tasks: [resolved],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(['id-1']),
      lastReview: null,
      modelEngineFailure: null,
    };

    const next = reduce(state, { type: 'suggestion/arrived', id: 'id-1', suggestion: modelSuggestion });
    // Untouched: a late arrival after the Task's Suggestion already resolved
    // some other way is a no-op on `tasks` (the pending flag still clears).
    expect(next.tasks).toBe(state.tasks);
    expect(next.pendingSuggestionTaskIds.has('id-1')).toBe(false);
  });

  it('leaves every other Task identical, by reference', () => {
    const pending: Task = { ...createTask('id-1', 'Call the boss'), suggestion: null };
    const other = createTask('id-2', 'Pay rent');
    const state: StoreState = {
      tasks: [pending, other],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(['id-1']),
      lastReview: null,
      modelEngineFailure: null,
    };

    const next = reduce(state, { type: 'suggestion/arrived', id: 'id-1', suggestion: modelSuggestion });
    expect(next.tasks[1]).toBe(other);
  });

  it('triggers a write, since tasks moves by reference', () => {
    const pending: Task = { ...createTask('id-1', 'Call the boss'), suggestion: null };
    const storage = recordingStorage([pending]);
    const reducer = createPersistingReducer(storage);
    const state: StoreState = {
      tasks: [pending],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(['id-1']),
      lastReview: null,
      modelEngineFailure: null,
    };

    reducer(state, { type: 'suggestion/arrived', id: 'id-1', suggestion: modelSuggestion });
    expect(storage.writes).toHaveLength(1);
    expect(storage.writes[0]?.[0]?.suggestion).toEqual(modelSuggestion);
  });
});

/**
 * `suggestion/refresh-requested` and `suggestion/refreshed` (Story 8.1, AC
 * 1, AC 2, AC 4, AC 5, AC 6, AC 7) — "Suggest again"'s own two actions,
 * exercised the same way `suggestion/requested`/`suggestion/arrived` are
 * above: directly against `reduce`, with the I/O matrix's punched-survives
 * and struck-stays-struck rows as the two cases that matter most.
 */
describe('suggestion/refresh-requested and suggestion/refreshed (Story 8.1)', () => {
  const openSuggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: ['school'], state: 'open' },
    priority: { value: 'medium', state: 'open' },
    summary: { value: 'Old summary', state: 'open' },
  };

  const fresh: Suggestion = { tags: ['work'], priority: 'low', summary: 'Fresh summary', engine: 'model' };

  function stateWith(task: Task): StoreState {
    return {
      tasks: [task],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    };
  }

  describe('suggestion/refresh-requested', () => {
    it('marks the Task pending and snapshots textAtLastSuggestion to its current text', () => {
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: openSuggestion };
      const next = reduce(stateWith(task), { type: 'suggestion/refresh-requested', id: 'id-1' });
      expect(next.pendingSuggestionTaskIds.has('id-1')).toBe(true);
      expect(next.tasks[0]?.textAtLastSuggestion).toBe('Pay the rent');
    });

    it('overwrites a prior snapshot rather than accumulating it', () => {
      const task: Task = {
        ...createTask('id-1', 'Pay the rent now'),
        suggestion: openSuggestion,
        textAtLastSuggestion: 'Pay the rent',
      };
      const next = reduce(stateWith(task), { type: 'suggestion/refresh-requested', id: 'id-1' });
      expect(next.tasks[0]?.textAtLastSuggestion).toBe('Pay the rent now');
    });

    it('is a no-op, down to the state object, for an id no Task carries', () => {
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: openSuggestion };
      const state = stateWith(task);
      expect(reduce(state, { type: 'suggestion/refresh-requested', id: 'missing' })).toBe(state);
    });
  });

  describe('suggestion/refreshed', () => {
    it('clears the pending flag and replaces the Task\'s Suggestion wholesale', () => {
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: openSuggestion };
      const pending: StoreState = { ...stateWith(task), pendingSuggestionTaskIds: new Set(['id-1']) };
      const next = reduce(pending, { type: 'suggestion/refreshed', id: 'id-1', suggestion: fresh });
      expect(next.pendingSuggestionTaskIds.has('id-1')).toBe(false);
      expect(next.tasks[0]?.suggestion?.engine).toBe('model');
    });

    it('keeps a punched control verbatim — its value and state survive the refresh untouched (AC 6)', () => {
      const punchedSuggestion: TaskSuggestion = {
        ...openSuggestion,
        priority: { value: 'high', state: 'punched' },
      };
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: punchedSuggestion, priority: 'high' };
      const next = reduce(stateWith(task), { type: 'suggestion/refreshed', id: 'id-1', suggestion: fresh });
      expect(next.tasks[0]?.suggestion?.priority).toEqual({ value: 'high', state: 'punched' });
      // The Task field a punch would have written is untouched too — a
      // refresh never writes a Task field itself (AD-15).
      expect(next.tasks[0]?.priority).toBe('high');
    });

    it('gives a struck control key the fresh value, immediately struck, never open (AC 4)', () => {
      const task: Task = {
        ...createTask('id-1', 'Pay the rent'),
        suggestion: openSuggestion,
        strickenControls: ['summary'],
      };
      const next = reduce(stateWith(task), { type: 'suggestion/refreshed', id: 'id-1', suggestion: fresh });
      expect(next.tasks[0]?.suggestion?.summary).toEqual({ value: 'Fresh summary', state: 'struck' });
    });

    it('is a no-op on tasks, down to the identical array, for an id no Task carries', () => {
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: openSuggestion };
      const state = stateWith(task);
      const next = reduce(state, { type: 'suggestion/refreshed', id: 'missing', suggestion: fresh });
      expect(next.tasks).toBe(state.tasks);
    });

    it('triggers a write, since tasks moves by reference', () => {
      const task: Task = { ...createTask('id-1', 'Pay the rent'), suggestion: openSuggestion };
      const storage = recordingStorage([task]);
      const reducer = createPersistingReducer(storage);
      reducer(stateWith(task), { type: 'suggestion/refreshed', id: 'id-1', suggestion: fresh });
      expect(storage.writes).toHaveLength(1);
    });
  });
});

/**
 * `requestFreshSuggestionEffect` (Story 8.1, AC 1, AC 2, AC 5, AC 7) —
 * `requestFreshSuggestion`'s whole orchestration, extracted out of the
 * `useCallback` hook the same way `captureTask` is extracted out of
 * `createTaskFromText`, so the gate, the fallback and the dispatches it
 * makes can be exercised directly rather than only through the two reducer
 * actions in isolation.
 */
describe('requestFreshSuggestionEffect (Story 8.1)', () => {
  const MONDAY_LOCAL = '2026-11-16';

  const openSuggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: ['school'], state: 'open' },
    priority: { value: 'medium', state: 'open' },
    summary: { value: 'Old summary', state: 'open' },
  };

  // `textAtLastSuggestion` differs from `text`, which is what makes
  // `maySuggestAgain` eligible (AC 2) — the "is a no-op" test below covers
  // the pending guard, not eligibility, so eligibility is a given here.
  const task: Task = {
    ...createTask('id-1', 'Submit assignment in IBE160'),
    suggestion: openSuggestion,
    textAtLastSuggestion: 'An earlier version of the sentence',
  };

  function stateWith(overrides: Partial<StoreState> = {}): StoreState {
    return {
      tasks: [task],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
      ...overrides,
    };
  }

  it('is a no-op when a refresh is already pending for the Task (AC 5)', () => {
    const { dispatch, actions } = recordingDispatch();
    const pending = stateWith({ pendingSuggestionTaskIds: new Set(['id-1']) });

    requestFreshSuggestionEffect(
      pending,
      'id-1',
      MONDAY_LOCAL,
      fakeApiKeyStorage(null),
      fakeSettingsStorage(false),
      fakeEngine({ ok: false, kind: 'transient' }).engine,
      dispatch,
    );

    expect(actions).toEqual([]);
  });

  it('with the gate closed, dispatches refresh-requested then refreshed with the Rule Engine fallback', () => {
    const { dispatch, actions } = recordingDispatch();

    requestFreshSuggestionEffect(
      stateWith(),
      'id-1',
      MONDAY_LOCAL,
      fakeApiKeyStorage(null),
      fakeSettingsStorage(false),
      fakeEngine({ ok: false, kind: 'transient' }).engine,
      dispatch,
    );

    expect(actions).toHaveLength(2);
    expect(actions[0]).toEqual({ type: 'suggestion/refresh-requested', id: 'id-1' });
    const refreshed = actions[1];
    if (refreshed?.type !== 'suggestion/refreshed') throw new Error('expected suggestion/refreshed');
    // The Rule Engine's own proposal for this sentence (FR-7): never the
    // Model Engine, since the gate (no key, no consent) never opens.
    expect(refreshed.suggestion.engine).toBe('rule');
    expect(refreshed.suggestion.tags).toEqual(['school']);
  });

  it('with the gate open and the engine resolving successfully, dispatches refreshed with the Model Suggestion (AC 7)', async () => {
    const { dispatch, actions } = recordingDispatch();
    const modelSuggestion: Suggestion = { tags: ['work'], priority: 'high', summary: 'A fresh take', engine: 'model' };
    const { engine, calls } = fakeEngine({ ok: true, suggestion: modelSuggestion, engine: 'model' });

    requestFreshSuggestionEffect(
      stateWith(),
      'id-1',
      MONDAY_LOCAL,
      fakeApiKeyStorage('sk-fake'),
      fakeSettingsStorage(true),
      engine,
      dispatch,
    );

    // The call is fired but never awaited by the function itself (FR-8,
    // NFR-1) — only `suggestion/refresh-requested` has landed synchronously.
    expect(actions).toEqual([{ type: 'suggestion/refresh-requested', id: 'id-1' }]);
    expect(calls).toEqual([['Submit assignment in IBE160', 'sk-fake']]);

    // Letting the microtask queue drain is what settles the `.then`.
    await Promise.resolve();
    await Promise.resolve();

    expect(actions).toHaveLength(3);
    const refreshed = actions[1];
    if (refreshed?.type !== 'suggestion/refreshed') throw new Error('expected suggestion/refreshed');
    expect(refreshed.suggestion).toEqual(modelSuggestion);
    expect(actions[2]).toEqual({ type: 'model-engine/failure-updated', update: 'clear' });
  });

  it('with the gate open and the engine failing, dispatches refreshed with the Rule Engine fallback plus the failure update (AC 7)', async () => {
    const { dispatch, actions } = recordingDispatch();
    const { engine } = fakeEngine({ ok: false, kind: 'persistent', reason: 'invalid_key' });

    requestFreshSuggestionEffect(
      stateWith(),
      'id-1',
      MONDAY_LOCAL,
      fakeApiKeyStorage('sk-fake'),
      fakeSettingsStorage(true),
      engine,
      dispatch,
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(actions).toHaveLength(3);
    const refreshed = actions[1];
    if (refreshed?.type !== 'suggestion/refreshed') throw new Error('expected suggestion/refreshed');
    // The fallback, not the failed call's own (absent) Suggestion.
    expect(refreshed.suggestion.engine).toBe('rule');
    expect(refreshed.suggestion.tags).toEqual(['school']);
    expect(actions[2]).toEqual({ type: 'model-engine/failure-updated', update: 'invalid_key' });
  });

  it('re-derives the due-date span the same way captureTask does, so a refreshed Summary strips a date word too (AC 7)', async () => {
    const dated: Task = {
      ...createTask('id-2', 'Submit assignment in IBE160 Friday'),
      suggestion: openSuggestion,
      textAtLastSuggestion: 'An earlier version of the sentence',
    };
    const { dispatch, actions } = recordingDispatch();

    requestFreshSuggestionEffect(
      stateWith({ tasks: [dated] }),
      'id-2',
      MONDAY_LOCAL,
      fakeApiKeyStorage(null),
      fakeSettingsStorage(false),
      fakeEngine({ ok: false, kind: 'transient' }).engine,
      dispatch,
    );

    const refreshed = actions[1];
    if (refreshed?.type !== 'suggestion/refreshed') throw new Error('expected suggestion/refreshed');
    // `captureTask`'s own Summary for this exact sentence strips "Friday" —
    // asserted directly against it below, so this cannot pass by agreeing
    // with a value computed twice the same wrong way.
    const captured = captureTask(countingIds(), 'Submit assignment in IBE160 Friday', MONDAY_LOCAL);
    expect(refreshed.suggestion.summary).toBe(captured?.suggestion?.summary.value);
    expect(refreshed.suggestion.summary).not.toContain('Friday');
  });
});

/**
 * `model-engine/failure-updated` (Story 6.4, AD-4): `'unchanged'` is a no-op
 * (a transient failure records nothing), `'clear'` sets `modelEngineFailure`
 * to `null` (and is itself a no-op when already `null`), and a reason sets
 * it — with a later `'clear'` clearing it again.
 */
describe('model-engine/failure-updated (Story 6.4)', () => {
  it('unchanged is a no-op, down to the identical state object', () => {
    const next = reduce(EMPTY, { type: 'model-engine/failure-updated', update: 'unchanged' });
    expect(next).toBe(EMPTY);
  });

  it('a reason sets modelEngineFailure to that reason', () => {
    const next = reduce(EMPTY, { type: 'model-engine/failure-updated', update: 'invalid_key' });
    expect(next.modelEngineFailure).toBe('invalid_key');
  });

  it('clear sets modelEngineFailure to null, and is itself a no-op when already null', () => {
    const next = reduce(EMPTY, { type: 'model-engine/failure-updated', update: 'clear' });
    expect(next).toBe(EMPTY);
  });

  it('a later clear, after a reason was recorded, clears it back to null', () => {
    const withReason = reduce(EMPTY, { type: 'model-engine/failure-updated', update: 'quota_exhausted' });
    expect(withReason.modelEngineFailure).toBe('quota_exhausted');

    const cleared = reduce(withReason, { type: 'model-engine/failure-updated', update: 'clear' });
    expect(cleared.modelEngineFailure).toBeNull();
  });

  it('a transient failure (unchanged) leaves an already-recorded reason exactly as it was', () => {
    const withReason = reduce(EMPTY, { type: 'model-engine/failure-updated', update: 'org_forbids_browser' });
    const next = reduce(withReason, { type: 'model-engine/failure-updated', update: 'unchanged' });
    expect(next).toBe(withReason);
    expect(next.modelEngineFailure).toBe('org_forbids_browser');
  });

  it('touches no other field of state', () => {
    const withTask = reduce(EMPTY, { type: 'task/created', task: createTask('id-1', 'Pay rent') });
    const next = reduce(withTask, { type: 'model-engine/failure-updated', update: 'invalid_key' });
    expect(next.tasks).toBe(withTask.tasks);
  });
});

describe('punch, edit-and-apply and strike one control (Story 2.3)', () => {
  /**
   * The I/O matrix: punch writes the proposed value, edit writes the user's
   * own, strike writes neither — and all three move only the control they
   * name, never the other two, and never a control that is not `open` (AC 1,
   * AC 2, AC 3, AC 9).
   */
  const suggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: ['school'], state: 'open' },
    priority: { value: 'high', state: 'open' },
    summary: { value: 'Submit assignment', state: 'open' },
  };
  const withSuggestion: Task = { ...createTask('id-1', 'Submit assignment in IBE160'), suggestion };
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = {
    tasks: [withSuggestion, second],
    readFailure: null,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };

  it('punch writes the proposed value and punches that control alone (AC 1)', () => {
    const next = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    const task = next.tasks[0];
    expect(task?.tags).toEqual(['school']);
    expect(task?.suggestion?.tags).toEqual({ value: ['school'], state: 'punched' });
    // The other two fields and controls, untouched.
    expect(task?.priority).toBe('medium');
    expect(task?.summary).toBeNull();
    expect(task?.suggestion?.priority).toEqual({ value: 'high', state: 'open' });
    expect(task?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'open' });
  });

  it('edit and apply writes the given value, not the proposed one (AC 2)', () => {
    const next = reduce(both, {
      type: 'suggestion/control-edited',
      id: 'id-1',
      control: 'priority',
      value: 'low',
    });
    const task = next.tasks[0];
    // The Task field carries the user's own value.
    expect(task?.priority).toBe('low');
    // And the control's stored value moves to match, so the panel never
    // shows a value the Task does not carry.
    expect(task?.suggestion?.priority).toEqual({ value: 'low', state: 'punched' });
    // Tags and Summary, untouched.
    expect(task?.tags).toEqual([]);
    expect(task?.suggestion?.tags).toEqual({ value: ['school'], state: 'open' });
  });

  it('editing Summary to blank normalizes the field to null and still arms Undo (regression, 2026-12-02)', () => {
    // A blank/whitespace-only Summary draft used to need a second dispatch
    // (`task/field-edited`) to normalize the Task's field to `null`, which
    // cleared `lastReview` right after this case had just set it — every
    // other action but `suggestion/control-undo` clears the slot at the top
    // of `reduce`. The normalization now happens inside this one dispatch.
    const next = reduce(both, {
      type: 'suggestion/control-edited',
      id: 'id-1',
      control: 'summary',
      value: '   ',
    });
    const task = next.tasks[0];
    // The Task field is normalized to `null`, not the literal whitespace.
    expect(task?.summary).toBeNull();
    // The control still shows exactly what was typed, so the panel does not
    // lie about what the user entered.
    expect(task?.suggestion?.summary).toEqual({ value: '   ', state: 'punched' });
    // The one-step Undo offer survives this single dispatch.
    expect(next.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [{ control: 'summary', priorFieldValue: null, priorControlValue: 'Submit assignment' }],
    });
    // Undo puts back the pre-edit Task field and control exactly.
    const undone = reduce(next, { type: 'suggestion/control-undo' });
    const revertedTask = undone.tasks[0];
    expect(revertedTask?.summary).toBeNull();
    expect(revertedTask?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'open' });
    expect(undone.lastReview).toBeNull();
  });

  it('strike leaves the field exactly as it was (AC 3)', () => {
    const next = reduce(both, { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' });
    const task = next.tasks[0];
    // No field written: `summary` is still `null`, as `createTask` left it.
    expect(task?.summary).toBeNull();
    expect(task?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'struck' });
    // The other two controls and fields, untouched.
    expect(task?.tags).toEqual([]);
    expect(task?.priority).toBe('medium');
  });

  it('records a struck control on the Task itself, so it stays struck across a later refresh (Story 8.1, AC 4)', () => {
    const next = reduce(both, { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' });
    expect(next.tasks[0]?.strickenControls).toEqual(['summary']);
    // The other Task, and the rest of this one, are untouched.
    expect(next.tasks[1]?.strickenControls).toEqual([]);
  });

  it('is a no-op, down to the state object, for a control that already resolved', () => {
    // `lastReview` is orthogonal to this test and is covered on its own
    // terms below (Story 2.4) — a fresh punch always sets it, which would
    // make every one of these actions clear it and so return a *new* object
    // even though `tasks` never moves. Neutralising it here keeps this test
    // about what it has always been about: no Task field, and no state
    // object, moves for an already-resolved control.
    const punched = { ...reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' }), lastReview: null };
    const onPunchedTags: Action[] = [
      { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' },
      { type: 'suggestion/control-edited', id: 'id-1', control: 'tags', value: ['work'] },
      { type: 'suggestion/control-struck', id: 'id-1', control: 'tags' },
    ];
    for (const action of onPunchedTags) {
      expect(reduce(punched, action)).toBe(punched);
    }

    const struck = reduce(both, { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' });
    const onStruckSummary: Action[] = [
      { type: 'suggestion/control-punched', id: 'id-1', control: 'summary' },
      { type: 'suggestion/control-edited', id: 'id-1', control: 'summary', value: 'Something else' },
      { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' },
    ];
    for (const action of onStruckSummary) {
      expect(reduce(struck, action)).toBe(struck);
    }
  });

  it('is a no-op, down to the state object, for an id no Task carries', () => {
    const actions: Action[] = [
      { type: 'suggestion/control-punched', id: 'missing', control: 'tags' },
      { type: 'suggestion/control-edited', id: 'missing', control: 'tags', value: ['work'] },
      { type: 'suggestion/control-struck', id: 'missing', control: 'tags' },
    ];
    for (const action of actions) {
      expect(reduce(both, action)).toBe(both);
    }
  });

  it('is a no-op, down to the state object, for a Task with no Suggestion', () => {
    const state: StoreState = {
      tasks: [second],
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    };
    const actions: Action[] = [
      { type: 'suggestion/control-punched', id: 'id-2', control: 'tags' },
      { type: 'suggestion/control-edited', id: 'id-2', control: 'tags', value: ['work'] },
      { type: 'suggestion/control-struck', id: 'id-2', control: 'tags' },
    ];
    for (const action of actions) {
      expect(reduce(state, action)).toBe(state);
    }
  });

  it('leaves every other Task identical, by reference', () => {
    const next = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    expect(next.tasks[1]).toBe(second);
  });

  it('resolves every control once each has been acted on, none left open', () => {
    const punchedTags = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    const editedPriority = reduce(punchedTags, {
      type: 'suggestion/control-edited',
      id: 'id-1',
      control: 'priority',
      value: 'low',
    });
    const struckSummary = reduce(editedPriority, {
      type: 'suggestion/control-struck',
      id: 'id-1',
      control: 'summary',
    });

    const resolved = struckSummary.tasks[0]?.suggestion;
    if (resolved === undefined || resolved === null) throw new Error('expected a Suggestion');
    expect(resolved.tags.state).toBe('punched');
    expect(resolved.priority.state).toBe('punched');
    expect(resolved.summary.state).toBe('struck');
    // No control is `open` any longer, which is the last row of the matrix —
    // the condition `hasOpenControl` in `Record.tsx` checks to unmount the
    // panel (AC 6).
    expect([resolved.tags.state, resolved.priority.state, resolved.summary.state]).not.toContain('open');
  });

  it('persists through the reducer, like every other mutation', () => {
    const storage = recordingStorage([withSuggestion, second]);
    const reducer = createPersistingReducer(storage);
    const next = reducer(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });

    expect(storage.writes).toHaveLength(1);
    expect(storage.writes[0]?.[0]?.suggestion?.tags.state).toBe('punched');
    expect(next.writeFailure).toBeNull();
  });
});

describe('undo one accepted control (Story 2.4)', () => {
  /**
   * The I/O matrix: punch and edit-and-apply each set `lastReview` to one
   * snapshot; strike and every other action clear it; undo restores both
   * halves of the accept it names and reopens the control; and the slot is
   * a no-op with nothing pending (AC 1, AC 3, AC 4, AC 5).
   */
  const suggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: ['school'], state: 'open' },
    priority: { value: 'high', state: 'open' },
    summary: { value: 'Submit assignment', state: 'open' },
  };
  const withSuggestion: Task = { ...createTask('id-1', 'Submit assignment in IBE160'), suggestion };
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = {
    tasks: [withSuggestion, second],
    readFailure: null,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };

  it("punch sets the slot to the field's old value and the proposal", () => {
    const next = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    // The field held `[]` (the default) and the control already held the
    // proposal `['school']`, unchanged by punching it in — the two differ in
    // kind, exactly as the Design Notes describe.
    expect(next.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [{ control: 'tags', priorFieldValue: [], priorControlValue: ['school'] }],
    });
  });

  it("edit sets the slot to the field's old value and the *original* proposal, not the applied value", () => {
    const next = reduce(both, {
      type: 'suggestion/control-edited',
      id: 'id-1',
      control: 'priority',
      value: 'low',
    });
    expect(next.tasks[0]?.priority).toBe('low');
    expect(next.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [{ control: 'priority', priorFieldValue: 'medium', priorControlValue: 'high' }],
    });
  });

  it('strike clears the slot and behaves exactly as Story 2.3 otherwise (AC 3)', () => {
    const punched = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    expect(punched.lastReview).not.toBeNull();

    const struck = reduce(punched, { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' });
    expect(struck.lastReview).toBeNull();
    // No field written: strike writes no Task field (AC 3 of Story 2.3).
    expect(struck.tasks[0]?.summary).toBeNull();
    expect(struck.tasks[0]?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'struck' });
  });

  it('never sets the slot by striking', () => {
    const struck = reduce(both, { type: 'suggestion/control-struck', id: 'id-1', control: 'summary' });
    expect(struck.lastReview).toBeNull();
  });

  it('undo restores both the field and the control, and reopens it (AC 1)', () => {
    const punched = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    expect(punched.tasks[0]?.tags).toEqual(['school']);

    const undone = reduce(punched, { type: 'suggestion/control-undo' });
    expect(undone.tasks[0]?.tags).toEqual([]);
    expect(undone.tasks[0]?.suggestion?.tags).toEqual({ value: ['school'], state: 'open' });
    expect(undone.lastReview).toBeNull();

    // Every other control and field, untouched throughout.
    expect(undone.tasks[0]?.suggestion?.priority).toEqual({ value: 'high', state: 'open' });
    expect(undone.tasks[0]?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'open' });
    expect(undone.tasks[1]).toBe(second);
  });

  it('punch and undo on Summary restores the field to null and the control to open', () => {
    // Tags and Priority are both covered above; Summary is the one control
    // whose field starts `null` rather than a default value typed like the
    // proposal, which is worth its own round trip.
    const punched = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'summary' });
    expect(punched.tasks[0]?.summary).toBe('Submit assignment');
    expect(punched.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [{ control: 'summary', priorFieldValue: null, priorControlValue: 'Submit assignment' }],
    });

    const undone = reduce(punched, { type: 'suggestion/control-undo' });
    expect(undone.tasks[0]?.summary).toBeNull();
    expect(undone.tasks[0]?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'open' });
    expect(undone.lastReview).toBeNull();
  });

  it('undo after an edit restores the original proposal, not the rejected edit', () => {
    const edited = reduce(both, {
      type: 'suggestion/control-edited',
      id: 'id-1',
      control: 'priority',
      value: 'low',
    });
    const undone = reduce(edited, { type: 'suggestion/control-undo' });
    // Back to the field's pre-edit value and the control's *original*
    // proposal — not the value the user had just applied (Design Notes).
    expect(undone.tasks[0]?.priority).toBe('medium');
    expect(undone.tasks[0]?.suggestion?.priority).toEqual({ value: 'high', state: 'open' });
  });

  it('is a no-op, down to the identical state object, with nothing pending', () => {
    expect(reduce(both, { type: 'suggestion/control-undo' })).toBe(both);
  });

  it('clears the slot even when the named Task is gone, and touches no Task', () => {
    // The matrix's own scenario: `lastReview` names a `taskId` no Task
    // carries, directly, rather than reached by first punching and then
    // deleting (which clears the slot itself, on the deletion).
    const orphaned: StoreState = {
      ...both,
      lastReview: {
        taskId: 'missing',
        snapshots: [{ control: 'tags', priorFieldValue: [], priorControlValue: ['school'] }],
      },
    };
    const undone = reduce(orphaned, { type: 'suggestion/control-undo' });
    expect(undone.lastReview).toBeNull();
    expect(undone.tasks).toBe(orphaned.tasks);
  });

  it('a no-op accept still clears the slot, even though tasks does not move', () => {
    const punchedOnTags = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    expect(punchedOnTags.lastReview).not.toBeNull();
    // Tags already resolved — punching it again writes nothing, but the
    // slot still clears: no exception is carved out for "but nothing else
    // happened" (AC 3).
    const next = reduce(punchedOnTags, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    expect(next.tasks).toBe(punchedOnTags.tasks);
    expect(next.lastReview).toBeNull();
  });

  it('an unrelated action clears the slot without otherwise changing behaviour', () => {
    const punched = reduce(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });
    const next = reduce(punched, { type: 'task/created', task: createTask('id-3', 'Something new') });
    expect(next.lastReview).toBeNull();
    // `task/created`'s own behaviour, unaffected: newest first.
    expect(next.tasks[0]?.id).toBe('id-3');
  });

  it('starts null on every load, same as a fresh session (AC 4)', () => {
    expect(initialStoreState(recordingStorage([withSuggestion])).lastReview).toBeNull();
  });

  it('is never written to storage', () => {
    const storage = recordingStorage([withSuggestion, second]);
    const reducer = createPersistingReducer(storage);
    reducer(both, { type: 'suggestion/control-punched', id: 'id-1', control: 'tags' });

    expect(storage.writes).toHaveLength(1);
    // `writeTasks` receives `tasks` alone (AD-6) — `lastReview` cannot appear
    // in the document, because nothing ever hands it to the one writer.
    expect(JSON.stringify(storage.writes[0])).not.toContain('lastReview');
  });
});

describe('Punch all and Strike all (Story 2.5)', () => {
  /**
   * The I/O matrix: Punch all and Strike all act only on controls currently
   * `open`, applying the exact per-control effect their single-control
   * counterparts already do; Punch all folds every control it actually
   * punches into one combined `lastReview`, undone in one step; an id no
   * Task carries, or a Task with nothing left `open`, is a no-op down to the
   * identical state object (AC 1, AC 2, AC 3, AC 6).
   */
  const suggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: ['school'], state: 'open' },
    priority: { value: 'high', state: 'open' },
    summary: { value: 'Submit assignment', state: 'open' },
  };
  const withSuggestion: Task = { ...createTask('id-1', 'Submit assignment in IBE160'), suggestion };
  const second = createTask('id-2', 'Pay rent');
  const both: StoreState = {
    tasks: [withSuggestion, second],
    readFailure: null,
    writeFailure: null,
    pendingSuggestionTaskIds: new Set(),
    lastReview: null,
    modelEngineFailure: null,
  };

  it('Punch all, three open: all three fields and controls punch, one combined lastReview (AC 1, AC 3)', () => {
    const next = reduce(both, { type: 'suggestion/all-punched', id: 'id-1' });
    const task = next.tasks[0];
    expect(task?.tags).toEqual(['school']);
    expect(task?.priority).toBe('high');
    expect(task?.summary).toBe('Submit assignment');
    expect(task?.suggestion?.tags.state).toBe('punched');
    expect(task?.suggestion?.priority.state).toBe('punched');
    expect(task?.suggestion?.summary.state).toBe('punched');

    expect(next.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [
        { control: 'tags', priorFieldValue: [], priorControlValue: ['school'] },
        { control: 'priority', priorFieldValue: 'medium', priorControlValue: 'high' },
        { control: 'summary', priorFieldValue: null, priorControlValue: 'Submit assignment' },
      ],
    });

    // The other Task, untouched by reference.
    expect(next.tasks[1]).toBe(second);
  });

  it('Punch all, one already resolved: the resolved control is untouched, the other two punch, lastReview carries only those two', () => {
    const tagsStruck = reduce(both, { type: 'suggestion/control-struck', id: 'id-1', control: 'tags' });
    const next = reduce({ ...tagsStruck, lastReview: null }, { type: 'suggestion/all-punched', id: 'id-1' });

    const task = next.tasks[0];
    // Tags, struck before Punch all ran, is untouched.
    expect(task?.tags).toEqual([]);
    expect(task?.suggestion?.tags).toEqual({ value: ['school'], state: 'struck' });
    // Priority and Summary punch as normal.
    expect(task?.priority).toBe('high');
    expect(task?.summary).toBe('Submit assignment');
    expect(task?.suggestion?.priority.state).toBe('punched');
    expect(task?.suggestion?.summary.state).toBe('punched');

    expect(next.lastReview).toEqual({
      taskId: 'id-1',
      snapshots: [
        { control: 'priority', priorFieldValue: 'medium', priorControlValue: 'high' },
        { control: 'summary', priorFieldValue: null, priorControlValue: 'Submit assignment' },
      ],
    });
  });

  it('Punch all, none open: a no-op, down to the identical tasks array, lastReview stays null', () => {
    const allStruck = reduce(both, { type: 'suggestion/all-struck', id: 'id-1' });
    const next = reduce(allStruck, { type: 'suggestion/all-punched', id: 'id-1' });
    expect(next.tasks).toBe(allStruck.tasks);
    expect(next.lastReview).toBeNull();
  });

  it('Strike all, three open: all three controls struck, no Task field changes, lastReview stays null (AC 2)', () => {
    const next = reduce(both, { type: 'suggestion/all-struck', id: 'id-1' });
    const task = next.tasks[0];
    expect(task?.tags).toEqual([]);
    expect(task?.priority).toBe('medium');
    expect(task?.summary).toBeNull();
    expect(task?.suggestion?.tags.state).toBe('struck');
    expect(task?.suggestion?.priority.state).toBe('struck');
    expect(task?.suggestion?.summary.state).toBe('struck');
    expect(next.lastReview).toBeNull();
    // Strike all shares `applySuggestionControl`'s own struck-set tracking
    // with a single strike (Story 8.1, AC 4) — every control it struck is
    // recorded on the Task, so a later refresh keeps all three struck.
    expect(task?.strickenControls).toEqual(['tags', 'priority', 'summary']);
  });

  it('Strike all, none open: a no-op, down to the identical tasks array', () => {
    const allStruck = reduce(both, { type: 'suggestion/all-struck', id: 'id-1' });
    const next = reduce(allStruck, { type: 'suggestion/all-struck', id: 'id-1' });
    expect(next.tasks).toBe(allStruck.tasks);
  });

  it('Undo after Punch all reverts all three fields and controls in one step, and clears lastReview', () => {
    const punchedAll = reduce(both, { type: 'suggestion/all-punched', id: 'id-1' });
    const undone = reduce(punchedAll, { type: 'suggestion/control-undo' });
    const task = undone.tasks[0];
    expect(task?.tags).toEqual([]);
    expect(task?.priority).toBe('medium');
    expect(task?.summary).toBeNull();
    expect(task?.suggestion?.tags).toEqual({ value: ['school'], state: 'open' });
    expect(task?.suggestion?.priority).toEqual({ value: 'high', state: 'open' });
    expect(task?.suggestion?.summary).toEqual({ value: 'Submit assignment', state: 'open' });
    expect(undone.lastReview).toBeNull();
  });

  it('is a no-op, down to the identical state object, for an id no Task carries', () => {
    const actions: Action[] = [
      { type: 'suggestion/all-punched', id: 'missing' },
      { type: 'suggestion/all-struck', id: 'missing' },
    ];
    for (const action of actions) {
      expect(reduce(both, action)).toBe(both);
    }
  });
});

describe('the capture path is synchronous', () => {
  /**
   * Submit to render: the store, the field, the surface, the adapters — and,
   * since Story 1.3, the four `core` modules the date-word parse runs through.
   *
   * The parse happens inside `captureTask`, between the id and the Task, so a
   * `Promise` or a deferral introduced anywhere in that chain would put a
   * persisted `dueDate` one render behind the record it belongs to. The whole
   * chain is listed rather than its entry point, because that is where such a
   * thing would be added.
   *
   * Story 1.4 adds two. `app/router.ts` is here because the record's sentence
   * link asks it for an href, so the router now renders on every capture; it
   * holds the one `hashchange` subscription in the product, and a timer or a
   * deferred navigation added beside it would land on this path. `core/
   * constants.ts` is here because Today reads the retention window from it to
   * decide what the list contains.
   *
   * **Story 6.3 removes `app/suggestion-service.ts`.** It now legitimately
   * contains an `async` function — `resolveModelSuggestion`, the Model
   * Engine's own orchestration — which this mechanical check cannot tell
   * apart from one that blocks the synchronous return. The property that
   * matters is proven structurally instead: `createTaskFromText` in
   * `app/store.tsx` (itself still on this list, still with no `async`,
   * `await` or `Promise` of its own) never awaits that function — it fires
   * `resolveModelSuggestion(...).then(...)` and returns the Task before that
   * call can possibly have settled. `tests/e2e/model-engine.spec.ts` proves
   * this end-to-end, in a real browser, against an intercepted Anthropic
   * response — the record is visible and the field is clear before the
   * Suggestion ever arrives.
   */
  const CAPTURE_PATH = [
    join('app', 'store.tsx'),
    join('app', 'router.ts'),
    join('core', 'date-words.ts'),
    join('core', 'tokenize.ts'),
    join('core', 'selectors.ts'),
    join('core', 'localdate.ts'),
    join('core', 'constants.ts'),
    join('core', 'task.ts'),
    join('core', 'rule-engine.ts'),
    join('core', 'suggestion.ts'),
    join('adapters', 'local-storage.ts'),
    join('adapters', 'id.ts'),
    join('ui', 'today', 'Capture.tsx'),
    join('ui', 'today', 'Today.tsx'),
    join('ui', 'components', 'Record.tsx'),
    join('ui', 'components', 'PriorityLadder.tsx'),
  ];

  for (const file of CAPTURE_PATH) {
    it(`${file} contains no async boundary`, () => {
      // FR-8's 100 ms is not met by optimising; it is met by there being no
      // `await` between submit and the record rendering. This is the mechanical
      // form of that claim: an `await`, a Promise or a deferral introduced here
      // would make the budget a matter of luck, and the end-to-end timing test
      // would start failing on a slow machine rather than on the commit that
      // broke it. Comments are stripped first so prose about `async` does not
      // fail its own file.
      const source = code(join(SRC, file));
      expect(source).not.toMatch(/\basync\b/);
      expect(source).not.toMatch(/\bawait\b/);
      expect(source).not.toMatch(/\bPromise\b/);
      // `setInterval` and `requestAnimationFrame` are named too: the interval
      // is the timer Story 1.3 introduced, and it lives in
      // `src/app/use-today.ts` precisely because it may not live here.
      expect(source).not.toMatch(
        /\b(setTimeout|setInterval|requestAnimationFrame|requestIdleCallback|queueMicrotask)\b/,
      );
    });
  }
});

describe('when storage will not take the write', () => {
  it('keeps the Task in state and records why, so the session continues', () => {
    const storage = recordingStorage();
    const reducer = createPersistingReducer(storage);
    storage.failWrite = 'quota-exceeded';

    const task = createTask('id-1', 'Pay rent');
    const next = reducer(EMPTY, { type: 'task/created', task });

    // The Task happened. A failed write means it lives in memory for the
    // session — it does not mean capture failed, and capture will say nothing
    // about it (AC 5, UX-DR22). Only Settings may ever read this (Epic 5).
    expect(next.tasks).toEqual([task]);
    expect(next.writeFailure).toBe('quota-exceeded');
    expect(storage.writes).toEqual([]);
  });

  it('is fully usable with no storage at all', () => {
    const unavailable: TaskStorage = {
      readTasks: () => ({ value: [], failure: 'unavailable' }),
      writeTasks: () => ({ failure: 'unavailable' }),
    };
    const reducer = createPersistingReducer(unavailable);

    let state = initialStoreState(unavailable);
    expect(state).toEqual({
      tasks: [],
      readFailure: 'unavailable',
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    });

    const ids = countingIds();
    for (const text of ['one', 'two', 'three']) {
      const task = captureTask(ids, text, MONDAY);
      if (task === null) throw new Error(`capture refused ${text}`);
      state = reducer(state, { type: 'task/created', task });
    }
    // Three captures, no storage, and all three Tasks on screen: the app is
    // fully usable in memory for the session (AC 5).
    expect(state.tasks.map((task) => task.text)).toEqual(['three', 'two', 'one']);
    expect(state.writeFailure).toBe('unavailable');
    expect(state.readFailure, 'the read failure was overwritten').toBe('unavailable');
  });

  it('clears the reason once a write succeeds again', () => {
    const storage = recordingStorage();
    const reducer = createPersistingReducer(storage);
    storage.failWrite = 'quota-exceeded';
    const failed = reducer(EMPTY, { type: 'task/created', task: createTask('id-1', 'a') });

    storage.failWrite = null;
    const recovered = reducer(failed, { type: 'task/created', task: createTask('id-2', 'b') });

    // Settings' status "clears itself when the cause does" (AD-6), which only
    // holds if the reason is re-derived from the last write rather than latched.
    expect(recovered.writeFailure).toBeNull();
  });
});

describe('the initial state', () => {
  it('comes from the port, with no fallback written at the call site', () => {
    const stored = [createTask('id-1', 'Pay rent')];
    expect(initialStoreState(recordingStorage(stored))).toEqual({
      tasks: stored,
      readFailure: null,
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    });
  });

  it('carries the reason an unreadable document could not be used', () => {
    const unreadable: TaskStorage = {
      readTasks: () => ({ value: [], failure: 'unreadable' }),
      writeTasks: () => ({ failure: null }),
    };
    // AC 6: the app starts empty, and the backup key already holds the raw
    // string — the adapter did that before this point.
    expect(initialStoreState(unreadable)).toEqual({
      tasks: [],
      readFailure: 'unreadable',
      writeFailure: null,
      pendingSuggestionTaskIds: new Set(),
      lastReview: null,
      modelEngineFailure: null,
    });
  });
});
