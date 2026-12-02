import {
  defaultTaskDocument,
  validateTaskDocument,
  type Task,
  type TaskDocument,
} from '../core/task';
import { DEFAULT_RETENTION_DAYS, TASK_SCHEMA_VERSION } from '../core/constants';
import {
  isValidRetentionDays,
  type ApiKeyStorage,
  type SettingsStorage,
  type StorageFailure,
  type StorageRead,
  type StorageWrite,
  type TaskStorage,
} from '../ports/storage';

/**
 * The only file in the application that names a storage key (AD-6).
 *
 * That is the whole point of the rule: three documents live under this origin —
 * the task document, the settings document and the API Key — and the reason
 * clearing the key cannot rewrite the task document is that no other module is
 * in a position to write either. A key spelled in a second file is a second
 * file that can get it wrong.
 *
 * Four documents live under this origin as of this story: the task document,
 * `todo.apikey.v1` (Story 6.1), and `todo.settings.v1` (Story 6.2, added
 * here).
 *
 * It is also the only file that knows `schemaVersion` exists: it is stripped on
 * read and re-attached on write, so the store holds Tasks and nothing else
 * (AD-6).
 */

/** The task document. */
const TASKS_KEY = 'todo.tasks.v1';

/**
 * Where a document that failed validation is kept (AD-6).
 *
 * A stored document is **never discarded**. If the bytes under `TASKS_KEY` are
 * not a valid document, the raw string is copied here verbatim and the app
 * starts empty — so a shape mistake in a later version costs the user a visit to
 * Settings, not their tasks. Nothing reads this key; it exists to be recovered
 * from by hand.
 */
const BACKUP_KEY = 'todo.tasks.v1.backup';

/**
 * Written and removed by `browserStorage`'s probe, and never read.
 *
 * It is spelled here with the other two so the rule "only this file names a
 * key" is true of every key, including a transient one — a probe left under a
 * name nobody can find is still litter in the user's origin.
 */
const PROBE_KEY = '__todo.probe__';

/**
 * The user's own Anthropic API Key (Story 6.1, AD-6, AD-8).
 *
 * Read and written only through `localStorage` at runtime, through
 * `createApiKeyStorage` below — never from `import.meta.env`, `process.env`,
 * or any build-time constant, and never logged or rendered anywhere.
 */
export const API_KEY_KEY = 'todo.apikey.v1';

/**
 * The Cloud Suggestions consent flag — the fourth document (Story 6.2, AD-6).
 *
 * Holds `{ cloudSuggestions: boolean }` as JSON. Unlike the task document,
 * nothing here is preserved on failure: an absent key, a throw, or JSON that
 * does not parse to that shape all read as `{ cloudSuggestions: false }`,
 * which is already the safe default FR-18 requires — there is no backup key
 * for this document, because there is nothing worth recovering that the
 * default does not already answer.
 */
export const SETTINGS_KEY = 'todo.settings.v1';

/**
 * The slice of the Web Storage API this adapter uses.
 *
 * Narrow on purpose, and injected rather than reached for: it is what lets
 * `tests/unit/local-storage.test.ts` drive an absent store and a throwing
 * `setItem` without a DOM, which are the two conditions AC 5 is about and the
 * two that are hardest to arrange in a real browser.
 *
 * `removeItem` widens the contract this story's `createApiKeyStorage` needs
 * to clear a key — the ambient `localStorage` cast inside `browserStorage()`
 * already includes it for the probe cleanup, so every real caller already
 * satisfies this; it is not a behaviour change.
 */
export interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * The browser's own `localStorage`, or `null` when there is no such object.
 *
 * Reading the property is itself what throws in a browser configured to block
 * site data — the access, not a later call — so the access is inside the `try`.
 * That, and only that, is what `null` means here.
 *
 * **A failed probe does not mean no storage.** An origin already at quota
 * refuses the probe write, and a store that refuses writes still *reads*
 * perfectly well. Returning `null` there would hide a document the user
 * already has: they would open the app, see first run, and find their tasks
 * still sitting in `localStorage` where nothing would ever look at them again.
 * So a refused probe downgrades the store to read-only rather than discarding
 * it — writes will fail and be reported as quota, which is exactly what they
 * are.
 *
 * Called once, from `src/main.tsx`. Nothing else constructs an adapter.
 */
export function browserStorage(): WebStorage | null {
  try {
    // Read through a widened `globalThis` rather than the DOM declaration: the
    // ambient type says `localStorage` is always a `Storage`, which is exactly
    // the thing being tested, and comparing a non-nullable type to `undefined`
    // does not typecheck.
    const ambient = globalThis as {
      localStorage?: WebStorage;
    };
    const candidate = ambient.localStorage;
    if (candidate === undefined) return null;

    try {
      candidate.setItem(PROBE_KEY, '1');
    } catch {
      // Present and readable, but it will not take a write. Still worth having.
    } finally {
      try {
        // In a `finally` so a probe that *did* land is cleaned up even when the
        // removal path is the one that throws: a key left behind is litter in
        // the user's own origin, and this one has no owner.
        candidate.removeItem(PROBE_KEY);
      } catch {
        // Nothing can be done about it, and nothing depends on it.
      }
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * The ordered migration chain, applied on read (AD-6).
 *
 * Empty at version 1, and present anyway: the chain is the mechanism, and the
 * first story to bump the version should add `migrate1to2` to this array rather
 * than invent a place for it under pressure. A document whose version is higher
 * than this build understands is **unmigratable**, which means the backup key —
 * not a guess at its shape.
 */
export type Migration = (document: unknown) => unknown;

const MIGRATIONS: readonly Migration[] = [];

/**
 * Walks `parsed` up the chain to `target`.
 *
 * The chain and the target are parameters so the walk itself can be tested:
 * with `MIGRATIONS` empty the loop never runs, which would leave both the body
 * and the `chain[from - 1]` offset — the easiest thing here to get wrong by one
 * — unexecuted until the first story that bumps the version, and wrong for the
 * first time in a user's own document. `tests/unit/local-storage.test.ts`
 * injects a stub chain instead.
 */
export function migrateDocument(
  parsed: unknown,
  chain: readonly Migration[] = MIGRATIONS,
  target: number = TASK_SCHEMA_VERSION,
): unknown {
  if (typeof parsed !== 'object' || parsed === null) return parsed;
  const version = (parsed as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) return parsed;
  if (version > target || version < 1) return null;

  let document: unknown = parsed;
  // `chain[0]` is `migrate1to2`, so the step that takes version N upward is at
  // index N-1.
  for (let from = version; from < target; from += 1) {
    const step = chain[from - 1];
    if (step === undefined) return null;
    document = step(document);
  }
  return document;
}

function parse(raw: string): TaskDocument | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return validateTaskDocument(migrateDocument(parsed));
}

/**
 * Whether a thrown value is the browser saying "out of room".
 *
 * Worth telling apart from every other failure because the two lead different
 * places in Epic 5: a quota failure is about the size of the document and an
 * unavailable store is about the browser's configuration. Firefox uses its own
 * legacy name, and the numeric code is checked too because a `DOMException`
 * reaches `catch` as `unknown` under `useUnknownInCatchVariables`.
 */
function isQuotaFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22
  );
}

/**
 * The adapter, over a `WebStorage` that may be `null`.
 *
 * `null` is not an error path with its own behaviour — it is the in-memory
 * session, and every operation already has to answer for a failure, so there is
 * nothing extra to write. That is what makes AC 5 structural: the app is fully
 * usable with no storage because the adapter's failure answer and its
 * no-storage answer are the same answer.
 */
export function createTaskStorage(backing: WebStorage | null): TaskStorage {
  /**
   * Set when a read **threw**, and never cleared.
   *
   * A read that throws says nothing about whether a document is there — only
   * that this session cannot see it. Writing over it would destroy a document
   * that is still present and was never backed up, which is the one outcome
   * AD-6 exists to prevent. So a session that could not read refuses to write
   * for its whole life, and the Tasks stay in memory. A reload is what tries
   * again.
   */
  let readThrew = false;

  function backup(raw: string): void {
    if (backing === null) return;
    try {
      // **Only when it is absent.** A second unreadable document must not
      // overwrite the preserved copy of the first: the first is the one that
      // held the user's Tasks, and the second is most likely whatever replaced
      // it. "Never discarded" has to mean the earliest surviving copy wins.
      if (backing.getItem(BACKUP_KEY) === null) {
        backing.setItem(BACKUP_KEY, raw);
      }
    } catch {
      // The backup is best effort by necessity: the most likely reason it
      // fails is the same quota that would have been hit saving the document
      // itself. There is nowhere to report it — capture has no error state —
      // and failing the read because the *backup* failed would turn one
      // problem into two.
    }
  }

  function failedRead(failure: StorageFailure): StorageRead<readonly Task[]> {
    return { value: defaultTaskDocument().tasks, failure };
  }

  return {
    readTasks(): StorageRead<readonly Task[]> {
      if (backing === null) return failedRead('unavailable');

      let raw: string | null;
      try {
        raw = backing.getItem(TASKS_KEY);
      } catch {
        readThrew = true;
        return failedRead('unavailable');
      }

      // Absent is not a failure. It is a clean clone, and the defaults factory
      // is the right answer with nothing to report (AD-6).
      if (raw === null) return { value: defaultTaskDocument().tasks, failure: null };

      const document = parse(raw);
      if (document === null) {
        backup(raw);
        return failedRead('unreadable');
      }

      return { value: document.tasks, failure: null };
    },

    writeTasks(tasks: readonly Task[]): StorageWrite {
      if (backing === null) return { failure: 'unavailable' };
      // A session that could not read must never write: the document it would
      // overwrite may be perfectly good and has not been backed up.
      if (readThrew) return { failure: 'unavailable' };

      // Serialized whole, with the version re-attached here and only here.
      const document: TaskDocument = { schemaVersion: TASK_SCHEMA_VERSION, tasks };
      try {
        backing.setItem(TASKS_KEY, JSON.stringify(document));
      } catch (error) {
        return { failure: isQuotaFailure(error) ? 'quota-exceeded' : 'unavailable' };
      }
      return { failure: null };
    },
  };
}

/**
 * The adapter for the user's own Anthropic API Key, over the same
 * `WebStorage` abstraction `createTaskStorage` uses (Story 6.1, AD-6, AD-8).
 *
 * **No `StorageFailure` for this key.** `TaskStorage`'s failure plumbing
 * exists because an unreadable task document has to be preserved and
 * reported — there is no equivalent decision for a key: it is either present
 * or it is not, and a `localStorage` that throws is treated as simply not
 * holding one, which is indistinguishable from `backing === null` here and
 * is exactly the no-op-in-memory behaviour AC 5's matrix row describes.
 *
 * `API_KEY_KEY` is exported alongside `STORAGE_KEYS` (below) for
 * `tests/unit/local-storage.test.ts`, which has to name the key the same way
 * `STORAGE_KEYS.tasks` already does for the task document.
 *
 * **Never logs, renders or re-exposes the value beyond returning it.** The
 * only caller is `src/app/use-api-key.ts`, which turns it into a boolean and
 * never stores the string itself in React state.
 */
export function createApiKeyStorage(backing: WebStorage | null): ApiKeyStorage {
  return {
    readKey(): string | null {
      if (backing === null) return null;
      try {
        return backing.getItem(API_KEY_KEY);
      } catch {
        return null;
      }
    },

    writeKey(key: string): void {
      if (backing === null) return;
      try {
        backing.setItem(API_KEY_KEY, key);
      } catch {
        // Best effort, by necessity: there is no `StorageFailure` surface for
        // this key (Boundaries), and the in-memory session already behaves
        // the same whether the write silently failed or there was never a
        // backing store to write to.
      }
    },

    clearKey(): void {
      if (backing === null) return;
      try {
        backing.removeItem(API_KEY_KEY);
      } catch {
        // Same reasoning as writeKey: nothing to report, nothing to do.
      }
    },
  };
}

/** The shape stored under `SETTINGS_KEY`. */
interface SettingsDocument {
  cloudSuggestions: boolean;
  /**
   * How many days a completed Task stays in the ordinary lists before it is
   * archived (Story 8.2, FR-16, AD-7). Always a finite, positive integer on
   * this normalised shape — `read()` below resolves a *stored* document's
   * absent or invalid `retentionDays` to `DEFAULT_RETENTION_DAYS` before
   * returning it, so every other reader of `SettingsDocument` sees a
   * complete value.
   */
  retentionDays: number;
}

/**
 * The safe default: Cloud Suggestions off, and the retention window at
 * `DEFAULT_RETENTION_DAYS` — the only reading of an absent or broken
 * document, and the one named defaults factory this adapter falls back to
 * for both fields (AD-6, Story 8.2 AC 3).
 */
const DEFAULT_SETTINGS: SettingsDocument = {
  cloudSuggestions: false,
  retentionDays: DEFAULT_RETENTION_DAYS,
};

/**
 * The shape read back off `JSON.parse`, before `retentionDays`'s absence is
 * resolved to the default — `retentionDays` is optional here on purpose
 * (Story 8.2, backward compatibility): a document written by Story 6.2,
 * before this field existed, carries only `cloudSuggestions` and must still
 * be read as valid, with `retentionDays` falling back to the default rather
 * than the whole document — and its `cloudSuggestions` value with it — being
 * discarded.
 */
interface StoredSettingsDocument {
  cloudSuggestions: boolean;
  retentionDays?: number;
}

/**
 * Whether `value` is a well-formed stored document: `cloudSuggestions` is
 * required, `retentionDays` is either absent (a pre-Story-8.2 document) or a
 * valid window — never present but malformed.
 */
function isSettingsDocument(value: unknown): value is StoredSettingsDocument {
  if (typeof value !== 'object' || value === null) return false;
  const { cloudSuggestions, retentionDays } = value as {
    cloudSuggestions?: unknown;
    retentionDays?: unknown;
  };
  if (typeof cloudSuggestions !== 'boolean') return false;
  return retentionDays === undefined || isValidRetentionDays(retentionDays);
}

/**
 * The adapter for the Cloud Suggestions flag, over the same `WebStorage`
 * abstraction the other two adapters use (Story 6.2, AD-6).
 *
 * **No `StorageFailure` for this document** (Boundaries, Design Notes): an
 * absent key, a throw, or JSON that does not parse to `SettingsDocument` all
 * read as `false` — the one correct reading, and already the safe default —
 * so there is nothing to preserve and nothing worth a backup key.
 *
 * **Never written by `createApiKeyStorage` or `createTaskStorage`.** Saving
 * or clearing a key touches only `API_KEY_KEY`; a Task mutation touches only
 * `TASKS_KEY`. This holds by construction — three separate functions, each
 * closing over its own key — not by a check (Story 6.1 AC 5's own argument,
 * extended to the third document).
 */
export function createSettingsStorage(backing: WebStorage | null): SettingsStorage {
  function read(): SettingsDocument {
    if (backing === null) return DEFAULT_SETTINGS;
    let raw: string | null;
    try {
      raw = backing.getItem(SETTINGS_KEY);
    } catch {
      return DEFAULT_SETTINGS;
    }
    if (raw === null) return DEFAULT_SETTINGS;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return DEFAULT_SETTINGS;
    }
    if (!isSettingsDocument(parsed)) return DEFAULT_SETTINGS;
    // `retentionDays` absent (pre-Story-8.2 document) resolves to the
    // default here, same as any other optional field's absence (AD-6) —
    // without discarding the `cloudSuggestions` value alongside it.
    return {
      cloudSuggestions: parsed.cloudSuggestions,
      retentionDays: parsed.retentionDays ?? DEFAULT_RETENTION_DAYS,
    };
  }

  function write(document: SettingsDocument): void {
    if (backing === null) return;
    try {
      backing.setItem(SETTINGS_KEY, JSON.stringify(document));
    } catch {
      // Best effort, by necessity, same reasoning as `createApiKeyStorage`:
      // there is no `StorageFailure` surface for this document, and the
      // in-memory session already behaves the same whether the write
      // silently failed or there was never a backing store to write to.
    }
  }

  return {
    readCloudSuggestions(): boolean {
      return read().cloudSuggestions;
    },

    writeCloudSuggestions(enabled: boolean): void {
      // Read-merge-write (Story 8.2, Boundaries): constructing the document
      // from only this field would silently erase a configured
      // `retentionDays`, the exact regression this story's Boundaries call
      // out.
      write({ ...read(), cloudSuggestions: enabled });
    },

    readRetentionDays(): number {
      return read().retentionDays;
    },

    writeRetentionDays(days: number): void {
      // Reject rather than store garbage (Boundaries, AC 3): zero, negative,
      // non-integer or `NaN` is a no-op — the stored/displayed value is left
      // exactly as it was.
      if (!isValidRetentionDays(days)) return;
      // Same read-merge-write reasoning as `writeCloudSuggestions`, in the
      // other direction: this write must never clobber a configured Cloud
      // Suggestions flag.
      write({ ...read(), retentionDays: days });
    },
  };
}

/** The keys this adapter owns, for the tests that have to name them. */
export const STORAGE_KEYS = {
  tasks: TASKS_KEY,
  backup: BACKUP_KEY,
  probe: PROBE_KEY,
  apikey: API_KEY_KEY,
  settings: SETTINGS_KEY,
} as const;
