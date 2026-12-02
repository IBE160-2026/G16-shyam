import type { Task } from '../core/task';

/**
 * Persistence enters the application here and nowhere else (AD-6).
 *
 * **Synchronous, on purpose.** FR-8 gives capture 100 ms from submit to the
 * record being on screen, and the way that is met is structural rather than
 * optimised: the store writes storage *after* the reducer has already produced
 * the new state, so the render never waits on persistence. An asynchronous port
 * would put an `await` on the capture path and make the budget a matter of luck
 * — and it would let an in-flight write be clobbered by the next one.
 *
 * **Nothing here throws.** `localStorage` can be absent (a browser with site
 * data blocked, a private window in some browsers) and `setItem` can be refused
 * for quota. Both are ordinary conditions, and the product forbids an error
 * state in capture (UX-DR22), so they arrive as a value. A thrown exception
 * would have exactly one place to go: a surface that is not allowed to show it.
 */

/** Why a storage operation could not do what was asked. */
export type StorageFailure =
  /** `localStorage` is not reachable at all, so nothing persists this session. */
  | 'unavailable'
  /** The write was refused — the document is larger than the origin's quota. */
  | 'quota-exceeded'
  /**
   * Something was stored under the key and it is not a valid task document.
   * The raw string is kept under a backup key; it is never discarded (AD-6).
   */
  | 'unreadable';

/**
 * The outcome of a read: **always a usable value**, plus what went wrong.
 *
 * Not a success-or-failure union, and the asymmetry is deliberate. A caller
 * must never have to decide what an unreadable document means — AD-6 puts that
 * answer in one named defaults factory — so the port resolves it and hands back
 * the defaults with the reason attached. The reason exists for Settings, which
 * is the only surface allowed to mention it (Epic 5), and for tests.
 */
export interface StorageRead<T> {
  readonly value: T;
  readonly failure: StorageFailure | null;
}

/** The outcome of a write. There is nothing to return but what went wrong. */
export interface StorageWrite {
  readonly failure: StorageFailure | null;
}

/**
 * The task document, read and written whole.
 *
 * The whole document per mutation is AD-6's accepted cost: FR-12–FR-15
 * recompute from every non-archived Task on every render, so all Tasks are in
 * memory anyway and a per-Task write would buy nothing. The cost is bounded by
 * FR-8's performance test against a Fixture-sized document, so the trade is
 * audited rather than merely accepted.
 *
 * `schemaVersion` does not appear in either signature. It is in the bytes and
 * only the adapter ever sees it (AD-6), which is why this port speaks in Tasks.
 */
export interface TaskStorage {
  readTasks(): StorageRead<readonly Task[]>;
  writeTasks(tasks: readonly Task[]): StorageWrite;
}

/**
 * The user's own Anthropic API Key, read and written as a plain string
 * (Story 6.1, AD-6, AD-8).
 *
 * **A second, independent port, not a field on `TaskStorage`.** The key and
 * the task document are two documents under one origin with nothing in
 * common: a Task mutation must never be the thing that happens to persist a
 * key, and clearing a key must never be the thing that happens to persist a
 * Task. Two ports make that true by construction rather than by discipline at
 * each call site.
 *
 * **No `StorageRead`/`StorageWrite` envelope.** Those exist so a caller never
 * has to decide what an unreadable *task document* means — there is no
 * equivalent decision here: a key is either present, or it is not, and there
 * is no schema to fail validation against. `readKey` returns `string | null`
 * directly, and `writeKey`/`clearKey` have nothing to report (no
 * `StorageFailure` plumbing for this key — out of scope for this story).
 *
 * **Why the shape is read/write/clear and not a `hasKey` boolean.** Epic
 * 6.3's adapter needs the literal value to call Anthropic, and reusing this
 * port rather than inventing a second one is the point — the boolean that
 * Settings actually wants is `src/app/use-api-key.ts`'s job, not the port's.
 */
export interface ApiKeyStorage {
  readKey(): string | null;
  writeKey(key: string): void;
  clearKey(): void;
}

/**
 * Whether the user has consented to Cloud Suggestions — the fourth document,
 * `todo.settings.v1` (Story 6.2, AD-6).
 *
 * **A boolean with a hard default, not a `StorageRead`/`StorageWrite`
 * envelope.** An absent or corrupt settings document has exactly one correct
 * reading — Cloud Suggestions is off — which is already the safe default
 * FR-18 requires, so there is nothing a `StorageFailure` would add here: no
 * document to preserve, no partial write to report. The same reasoning
 * `ApiKeyStorage` already gives for a key, one document earlier.
 *
 * **A third, independent port**, for the same reason `ApiKeyStorage` is a
 * second one rather than a field on `TaskStorage`: this flag and the key are
 * two documents under one origin with nothing in common, and keeping them on
 * separate ports is what makes Story 6.1 AC 5's "saving a key never sets this
 * true" true by construction (two code paths, two ports) rather than by a
 * check someone has to remember to add.
 */
export interface SettingsStorage {
  /** `false` on first run and on any unreadable/absent document. */
  readCloudSuggestions(): boolean;
  writeCloudSuggestions(enabled: boolean): void;
  /**
   * How many days a completed Task stays in the ordinary lists before it is
   * archived (Story 8.2, FR-16, AD-7). `DEFAULT_RETENTION_DAYS` on first run
   * and on any unreadable/absent document — the one named defaults factory,
   * same reasoning as `readCloudSuggestions` above.
   */
  readRetentionDays(): number;
  /**
   * Persists `days`. A non-integer or non-positive value (zero, negative,
   * `NaN`) is rejected: nothing is written, and the store keeps its prior
   * value — the same "reject rather than store garbage" stance
   * `useApiKey`'s `saveKey` already takes for a blank key.
   */
  writeRetentionDays(days: number): void;
}

/**
 * Whether `days` is a value `SettingsStorage.writeRetentionDays` accepts: a
 * finite, positive integer (Story 8.2, Boundaries).
 *
 * The one place this rule is spelled: `src/adapters/local-storage.ts`'s
 * `isSettingsDocument` and `src/ui/settings/Settings.tsx`'s blur handler
 * both import it rather than restating `Number.isInteger(…) && … > 0` a
 * second and third time.
 */
export function isValidRetentionDays(days: unknown): days is number {
  return typeof days === 'number' && Number.isInteger(days) && days > 0;
}
