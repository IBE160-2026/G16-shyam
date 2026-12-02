/**
 * The shared Suggestion shape both engines produce and the store persists
 * (FR-6, FR-7, AD-3, AD-7).
 *
 * `Suggestion` is what an engine hands back: a value for each of the three
 * reviewable parts, plus which engine produced it. `TaskSuggestion` is what
 * gets attached to a Task — the same three values, each paired with its own
 * review state, so a control's proposed value and its `open`/`punched`/
 * `struck` state travel together and cannot drift out of sync.
 *
 * Pure types and predicates only (AD-1): nothing here reads a clock or does
 * I/O.
 */

import { z } from 'zod';
import type { Priority, Task } from './task';
import { capAtWordBoundary } from './rule-engine';
import { SUMMARY_MAX_LENGTH } from './constants';

/** The four and only four Tags the Rule Engine may propose (FR-7). */
export type Tag = 'school' | 'group' | 'work' | 'personal';

/** `Tag`'s values, in the table order FR-7 fixes — proposed order follows it. */
export const TAGS: readonly Tag[] = ['school', 'group', 'work', 'personal'];

/** Whether `value` is one of the four Tags. */
export function isTag(value: unknown): value is Tag {
  return typeof value === 'string' && (TAGS as readonly string[]).includes(value);
}

/** Where one control of a Suggestion stands, per-control (FR-10, AD-7). */
export type ControlState = 'open' | 'punched' | 'struck';

/** Whether `value` is one of the three control states. */
export function isControlState(value: unknown): value is ControlState {
  return value === 'open' || value === 'punched' || value === 'struck';
}

/** Which Suggestion Engine produced a Suggestion (FR-11). */
export type Engine = 'rule' | 'model';

/** Whether `value` is one of the two engines. */
export function isEngine(value: unknown): value is Engine {
  return value === 'rule' || value === 'model';
}

/**
 * Whether a Model Engine call is allowed right now (Story 6.2, AD-3).
 *
 * The single pure gate both of this story's two inputs feed: a stored
 * Anthropic API Key, and the user's own Cloud Suggestions consent. Both must
 * hold — a key with consent off, or consent with no key, both answer `false`
 * — so the Rule Engine remains the only path until the user has both brought
 * their own key and said yes to sending task text off-device.
 *
 * Pure, as AD-1 requires: no storage, no React, no I/O. Story 6.3/6.4 is the
 * first production caller; until then this is reachable and tested but
 * uncalled, the same pattern `suggestion/requested` already follows.
 */
export function mayUseModelEngine(hasKey: boolean, cloudSuggestions: boolean): boolean {
  return hasKey && cloudSuggestions;
}

/** What an engine hands back for one Task: a value per part, and its source. */
export interface Suggestion {
  readonly tags: readonly Tag[];
  readonly priority: Priority;
  readonly summary: string;
  readonly engine: Engine;
}

/** One reviewable part: its current value, and this control's review state. */
export interface Control<T> {
  readonly value: T;
  readonly state: ControlState;
}

/**
 * A Suggestion as it is persisted with a Task: a `Control` per part, all three
 * starting `open` (AD-7). `engine` is one field on the whole record rather
 * than per-control, since one engine call produces all three parts together.
 */
export interface TaskSuggestion {
  readonly engine: Engine;
  readonly tags: Control<readonly Tag[]>;
  readonly priority: Control<Priority>;
  readonly summary: Control<string>;
}

/**
 * The three parts of a Suggestion a user can act on independently (FR-10,
 * Story 2.3) — `TaskSuggestion`'s own three control keys, named rather than
 * re-derived with `keyof`, because `engine` is a fourth key of that interface
 * and is not a control.
 *
 * Moved here from `src/app/store.tsx` (Story 8.1, Code Map): `core/task.ts`
 * needs it for `Task.strickenControls`, and `core/` may not import from
 * `app/` (AD-1). `src/app/store.tsx` re-exports it so every existing import
 * site there keeps working unchanged.
 */
export type SuggestionControlKey = 'tags' | 'priority' | 'summary';

/** Whether `value` is one of the three `SuggestionControlKey`s. */
export function isSuggestionControlKey(value: unknown): value is SuggestionControlKey {
  return value === 'tags' || value === 'priority' || value === 'summary';
}

/**
 * The three named, persistent reasons the Model Engine stopped working
 * (Story 6.4, AD-4) — pulled out of `EngineResult`'s own `persistent` branch
 * as its own type so `src/app/store.tsx`'s `modelEngineFailure` state and its
 * action can name it without re-deriving it from `EngineResult`.
 *
 * - `'invalid_key'` — an `AuthenticationError` (401) with no organization
 *   wording: the key itself is rejected.
 * - `'org_forbids_browser'` — the same `AuthenticationError` (401), but one
 *   whose `apiMessage` names an organization policy against browser calls.
 * - `'quota_exhausted'` — a `PaymentRequiredError` (402): credit or quota is
 *   gone.
 */
export type PersistentFailureReason = 'invalid_key' | 'org_forbids_browser' | 'quota_exhausted';

/**
 * What `SuggestionEngine.propose` resolves to, always (Story 6.3/6.4, AD-4).
 *
 * The port's contract is that `propose` never rejects or throws — every
 * failure, including a thrown error inside an adapter, becomes one of these
 * two failure members instead. `kind: 'persistent'`'s `reason` is
 * `PersistentFailureReason` — the three named reasons Story 6.4 classifies
 * real adapter failures into; everything else, including a timeout-driven
 * abort, stays `kind: 'transient'`.
 */
export type EngineResult =
  | { readonly ok: true; readonly suggestion: Suggestion; readonly engine: Engine }
  | { readonly ok: false; readonly kind: 'transient' }
  | {
      readonly ok: false;
      readonly kind: 'persistent';
      readonly reason: PersistentFailureReason;
    };

/**
 * The raw shape the Model Engine's structured output must match (Story 6.3,
 * AD-4) — three fields, loosely typed on purpose: `tags` is any array of
 * strings and `priority` is any string, because the Model Engine's own
 * vocabulary is not trusted until `boundModelSuggestion` bounds it below. A
 * shape that failed this schema (missing a field, wrong type) is treated
 * exactly like a thrown error by `src/adapters/anthropic-engine.ts` — both
 * become `{ ok: false, kind: 'transient' }`.
 */
export const ModelSuggestionSchema = z.object({
  tags: z.array(z.string()),
  priority: z.string(),
  summary: z.string(),
});

/**
 * `ModelSuggestionSchema`'s raw shape, already schema-valid, bounded into a
 * `Suggestion` the rest of the app can trust (Story 6.3, AD-4, §13 item 18).
 *
 * Every bounding rule lives here and only here:
 * - **Tags**: lowercased, and limited to `TAGS` — an out-of-vocabulary Tag
 *   (`"urgent"`) is dropped rather than kept or substituted.
 * - **Priority**: matched case-insensitively against the three Priorities;
 *   anything else (an unrecognised word, a different casing that still does
 *   not match, an empty string) defaults to `medium` — the same safe default
 *   `core/rule-engine.ts` falls back to on no keyword match.
 * - **Summary**: capped at `SUMMARY_MAX_LENGTH` on a word boundary, reusing
 *   `core/rule-engine.ts`'s own `capAtWordBoundary` rather than a second
 *   truncation implementation that could drift from it.
 *
 * Pure (AD-1): no I/O, no engine addressed by name here — this function does
 * not know it is bounding a Model Engine response, only that it is bounding
 * three raw values. `engine: 'model'` is always on the result, because this
 * function has exactly one caller and that caller is the Model Engine's own
 * adapter.
 */
export function boundModelSuggestion(raw: {
  readonly tags: readonly string[];
  readonly priority: string;
  readonly summary: string;
}): Suggestion {
  const tags = TAGS.filter((tag) => raw.tags.some((candidate) => candidate.toLowerCase() === tag));
  const lowerPriority = raw.priority.toLowerCase();
  const priority: Priority =
    lowerPriority === 'high' || lowerPriority === 'medium' || lowerPriority === 'low' ? lowerPriority : 'medium';
  const summary = capAtWordBoundary(raw.summary.trim(), SUMMARY_MAX_LENGTH);
  return { tags, priority, summary, engine: 'model' };
}

/**
 * One control's fresh value, resolved against whatever it held before a
 * refresh (Story 8.1, AC 4, AC 6).
 *
 * A `punched` control is returned **verbatim** — the fresh value for that
 * control key is dropped, not merged (Boundaries: "the fresh engine value for
 * that control key is dropped"). Otherwise the fresh value is kept, with its
 * state resolved to `'struck'` when `struckKey` says this control was ever
 * struck for the Task, or `'open'` when it was not — never `'punched'`,
 * because a fresh proposal is not yet accepted.
 */
function resolveFreshControl<T>(existingControl: Control<T> | undefined, freshValue: T, struckKey: boolean): Control<T> {
  if (existingControl !== undefined && existingControl.state === 'punched') return existingControl;
  return { value: freshValue, state: struckKey ? 'struck' : 'open' };
}

/**
 * A fresh engine `Suggestion`, merged onto a Task's existing `TaskSuggestion`
 * (or `null`, for a Task with no prior Suggestion) — the whole of what
 * "Suggest again" does to the review record (Story 8.1, AC 4, AC 6).
 *
 * Per control key: a `punched` existing control survives untouched (AC 6); a
 * key in `strickenControls` gets the fresh value but moves straight to
 * `'struck'`, never `'open'` (AC 4 — a control key ever struck for this Task
 * stays struck on every subsequent refresh); every other key gets the fresh
 * value, `'open'`. `engine` always comes from `fresh`, since one engine call
 * produces all three parts together.
 *
 * Pure (AD-1): this is the one place both the reducer
 * (`suggestion/refreshed`) and, indirectly through it, the UI's enablement
 * check share, so the merge rule cannot drift between the two.
 */
export function mergeFreshSuggestion(
  existing: TaskSuggestion | null,
  fresh: Suggestion,
  strickenControls: readonly SuggestionControlKey[],
): TaskSuggestion {
  const struck = new Set(strickenControls);
  return {
    engine: fresh.engine,
    tags: resolveFreshControl(existing?.tags, fresh.tags, struck.has('tags')),
    priority: resolveFreshControl(existing?.priority, fresh.priority, struck.has('priority')),
    summary: resolveFreshControl(existing?.summary, fresh.summary, struck.has('summary')),
  };
}

/**
 * Whether "Suggest again" is available for `task` right now (Story 8.1, AC
 * 2), independent of whether a refresh is already pending (that is
 * `pendingSuggestionTaskIds`'s own concern, checked at the call site in
 * `src/app/store.tsx` and `src/ui/task-detail/TaskDetail.tsx`, AC 5).
 *
 * `true` when there is no Suggestion yet (nothing to refine, but also nothing
 * refused — a Task can reach Task detail before Epic 6 gates a proposal at
 * all), when any control was ever struck, or when the task text has moved
 * since the last Suggestion was requested. `textAtLastSuggestion === null`
 * reads as "never requested", which a fresh Task's own `null` already means,
 * so that branch is deliberately excluded rather than comparing against an
 * empty string.
 */
export function maySuggestAgain(task: Task): boolean {
  if (task.suggestion === null) return true;
  const { tags, priority, summary } = task.suggestion;
  if (tags.state === 'struck' || priority.state === 'struck' || summary.state === 'struck') {
    return true;
  }
  return task.textAtLastSuggestion !== null && task.text !== task.textAtLastSuggestion;
}
