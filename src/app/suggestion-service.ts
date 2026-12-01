/**
 * The one module that may address an engine by name (AD-3).
 *
 * `src/ui/` never imports `core/rule-engine.ts`, and `src/app/store.tsx`
 * never imports `src/adapters/anthropic-engine.ts` — only this module
 * touches either engine directly. Story 6.3 is the second branch that
 * sentence always promised: `resolveModelSuggestion` is the one place that
 * calls a `SuggestionEngine`, and `proposeForTask`/`toTaskSuggestion` are the
 * one place that wraps the Rule Engine's own `Suggestion` the same way.
 */

import type { Span } from '../core/tokenize';
import { proposeSuggestion } from '../core/rule-engine';
import type { Task } from '../core/task';
import { mayUseModelEngine, type PersistentFailureReason, type Suggestion, type TaskSuggestion } from '../core/suggestion';
import type { ApiKeyStorage, SettingsStorage } from '../ports/storage';
import type { SuggestionEngine } from '../ports/suggestion-engine';

/**
 * A `Suggestion` — whichever engine produced it — wrapped as a
 * `TaskSuggestion` with every control starting `open` (AD-7).
 *
 * Extracted out of `proposeForTask`'s own inline wrapping (Story 6.3, Code
 * Map) so `resolveModelSuggestion` below can wrap the Model Engine's
 * `Suggestion` the same way, with no behavior change to `proposeForTask`
 * itself.
 */
export function toTaskSuggestion(suggestion: Suggestion): TaskSuggestion {
  return {
    engine: suggestion.engine,
    tags: { value: suggestion.tags, state: 'open' },
    priority: { value: suggestion.priority, state: 'open' },
    summary: { value: suggestion.summary, state: 'open' },
  };
}

/**
 * The Rule Engine's proposal for `task`, wrapped as a `TaskSuggestion` with
 * every control starting `open` (AD-7).
 *
 * `dueDateSpan` is the span `core/date-words.ts`'s `parseDateWord` already
 * returned for this Task's text, if any — the caller (`captureTask`) has it
 * on hand from resolving the due date, and passing it through is what lets
 * the Summary rule strip the date phrase without re-parsing it.
 */
export function proposeForTask(task: Task, dueDateSpan: Span | null): TaskSuggestion {
  return toTaskSuggestion(proposeSuggestion(task.text, dueDateSpan));
}

/**
 * Whether a Model Engine call may be attempted right now (Story 6.3, AD-3).
 *
 * Reads both ports **fresh**, on every call — "evaluated per request" is
 * AD-3's own phrase — rather than caching either answer, so a key cleared or
 * consent withdrawn between two captures is honoured on the very next one.
 * Both values are read here, together, and handed to the pure gate
 * `core/suggestion.ts`'s `mayUseModelEngine` already is.
 */
export function mayAttemptModelEngine(apiKeyStorage: ApiKeyStorage, settingsStorage: SettingsStorage): boolean {
  return mayUseModelEngine(apiKeyStorage.readKey() !== null, settingsStorage.readCloudSuggestions());
}

/**
 * What `resolveModelSuggestion` resolves to (Story 6.4, AD-4): the
 * `TaskSuggestion` to attach, paired with how `modelEngineFailure` should
 * move.
 *
 * `failureUpdate` is `'clear'` on success (the cause resolving is what
 * clears a persisted failure — Story 6.5's own AC, plumbed here since the
 * state lives in this story), a `PersistentFailureReason` on a persistent
 * failure, or `'unchanged'` on a transient one. `'unchanged'` exists as its
 * own member rather than letting `null` mean "don't touch it" — `null`
 * already means "no failure" in `PersistentFailureReason | null`, so reusing
 * it here would make a transient failure indistinguishable from a success's
 * deliberate clear at the call site (Design Notes).
 */
export interface ModelEngineOutcome {
  readonly suggestion: TaskSuggestion;
  readonly failureUpdate: 'clear' | 'unchanged' | PersistentFailureReason;
}

/**
 * Calls the Model Engine once and resolves to the `TaskSuggestion` to attach
 * — its own, bounded Suggestion on success, or `fallback` unchanged on any
 * failure — paired with how `modelEngineFailure` should move (Story 6.3/6.4,
 * AD-4, AD-14).
 *
 * **Never throws.** `engine.propose`'s own port contract already guarantees
 * it never rejects (every `SuggestionEngine` must answer with an
 * `EngineResult`), so there is no `try`/`catch` needed here — this function
 * only has to read which branch of that result came back.
 *
 * `fallback` is the Rule Engine's `TaskSuggestion`, computed once at capture
 * time and handed in by the caller — this function never computes one of
 * its own and never calls the Rule Engine itself, which is what keeps "the
 * Rule Engine runs exactly once per capture" true regardless of how the
 * Model Engine call resolves.
 */
export async function resolveModelSuggestion(
  engine: SuggestionEngine,
  apiKey: string,
  text: string,
  fallback: TaskSuggestion,
): Promise<ModelEngineOutcome> {
  const result = await engine.propose(text, apiKey);
  if (result.ok) return { suggestion: toTaskSuggestion(result.suggestion), failureUpdate: 'clear' };
  if (result.kind === 'persistent') return { suggestion: fallback, failureUpdate: result.reason };
  return { suggestion: fallback, failureUpdate: 'unchanged' };
}
