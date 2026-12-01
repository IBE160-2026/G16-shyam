/**
 * The Rule Engine: FR-7's fixed keyword tables, as a pure function (NFR-5,
 * AD-1).
 *
 * No clock, no I/O, no network — same `text` and `dueDateSpan` always produce
 * the same `Suggestion`. The tables below are copied verbatim from FR-7 and
 * are the only place they are spelled; `core/tokenize.ts`'s `findFirstPhrase`
 * does the whole-word, case-insensitive match, so this module only decides
 * what counts as a match for each Tag and Priority.
 */

import { SUMMARY_MAX_LENGTH } from './constants';
import type { Priority } from './task';
import { findFirstPhrase, words, type Span } from './tokenize';
import { TAGS, type Suggestion, type Tag } from './suggestion';

/** FR-7's Tag table, in table order (`TAGS`). */
const TAG_KEYWORDS: ReadonlyMap<Tag, readonly string[]> = new Map([
  ['school', ['assignment', 'exam', 'lecture', 'course', 'study', 'homework', 'submit', 'IBE160']],
  ['group', ['group', 'meeting', 'team', 'presentation', 'classmate']],
  ['work', ['shift', 'work', 'boss', 'invoice', 'timesheet', 'customer']],
  ['personal', ['buy', 'call', 'doctor', 'rent', 'gym', 'birthday', 'clean', 'pay']],
]);

/** FR-7's Priority table. `high` is checked first, so it beats `low` when both fire. */
const HIGH_KEYWORDS = ['urgent', 'asap', 'deadline', 'due', 'exam', 'submit', 'important', 'today', 'tomorrow'];
const LOW_KEYWORDS = ['someday', 'maybe', 'eventually', 'sometime', 'whenever', 'later', 'optional'];

/** Every Tag with at least one keyword match, in table order (FR-7). */
function proposeTags(text: string): readonly Tag[] {
  const tags: Tag[] = [];
  for (const tag of TAGS) {
    const keywords = TAG_KEYWORDS.get(tag) ?? [];
    if (findFirstPhrase(text, keywords) !== null) tags.push(tag);
  }
  return tags;
}

/** `high` beats `low` beats `medium` — `medium` on no match at all (FR-7). */
function proposePriority(text: string): Priority {
  if (findFirstPhrase(text, HIGH_KEYWORDS) !== null) return 'high';
  if (findFirstPhrase(text, LOW_KEYWORDS) !== null) return 'low';
  return 'medium';
}

/**
 * `text` with the characters at `span` removed, or `text` unchanged when
 * `span` is `null`.
 *
 * Done against the *untouched* text and only then trimmed — `tokenize.ts`
 * reports every span over the caller's original string, so stripping has to
 * happen before any trim could shift the indices it relies on.
 */
function stripSpan(text: string, span: Span | null): string {
  if (span === null) return text;
  return text.slice(0, span.start) + text.slice(span.end);
}

/**
 * `text`, cut back to the last word boundary at or before `max` characters.
 *
 * Exported (Story 6.3, Code Map) so `core/suggestion.ts`'s
 * `boundModelSuggestion` can reuse this exact truncation rather than a second
 * implementation that could drift from it — no behavior change from Story
 * 2.1, only its visibility.
 */
export function capAtWordBoundary(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = max;
  for (const span of words(text)) {
    if (span.end > max) break;
    cut = span.end;
  }
  return text.slice(0, cut).trimEnd();
}

/**
 * A deterministic truncation of `text` — never a summarization (FR-7, §13
 * item 3): trimmed, with the due-date phrase's own characters removed when
 * one was parsed, capped at `SUMMARY_MAX_LENGTH` on a word boundary.
 */
function proposeSummary(text: string, dueDateSpan: Span | null): string {
  const trimmed = stripSpan(text, dueDateSpan).trim();
  return capAtWordBoundary(trimmed, SUMMARY_MAX_LENGTH);
}

/**
 * The whole of the Rule Engine: `text` and the due-date span already parsed
 * from it (if any) in, a `Suggestion` out.
 *
 * `dueDateSpan` is `core/date-words.ts`'s `parseDateWord(text, today)?.span ??
 * null` — the Rule Engine re-reads it rather than re-parsing the date itself,
 * so there is exactly one place FR-23's vocabulary is spelled.
 */
export function proposeSuggestion(text: string, dueDateSpan: Span | null): Suggestion {
  return {
    tags: proposeTags(text),
    priority: proposePriority(text),
    summary: proposeSummary(text, dueDateSpan),
    engine: 'rule',
  };
}
