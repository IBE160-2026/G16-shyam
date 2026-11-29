/**
 * The one module that may address an engine by name (AD-3).
 *
 * `src/ui/` never imports `core/rule-engine.ts` — only this module does — so a
 * later Model Engine (Epic 6) is a second branch here, not a second import
 * scattered across every surface that renders a Suggestion.
 */

import type { Span } from '../core/tokenize';
import { proposeSuggestion } from '../core/rule-engine';
import type { Task } from '../core/task';
import type { TaskSuggestion } from '../core/suggestion';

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
  const suggestion = proposeSuggestion(task.text, dueDateSpan);
  return {
    engine: suggestion.engine,
    tags: { value: suggestion.tags, state: 'open' },
    priority: { value: suggestion.priority, state: 'open' },
    summary: { value: suggestion.summary, state: 'open' },
  };
}
