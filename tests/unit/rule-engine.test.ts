import { describe, expect, it } from 'vitest';
import { parseDateWord } from '../../src/core/date-words';
import { proposeSuggestion } from '../../src/core/rule-engine';

/**
 * FR-7's fixed tables, as a pure function (AC 1–AC 6, NFR-5, AD-1).
 *
 * The spec's I/O & Edge-Case Matrix, reproduced row by row, plus the PRD's
 * worked example as a literal runnable case. `dueDateSpan` is always the span
 * `parseDateWord` itself returns for the same text and reference date, never
 * a hand-built one — stripping has to be proven against the real producer of
 * that span, not a convenient stand-in for it.
 */

const MONDAY = '2026-11-16';

function spanFor(text: string, today = MONDAY) {
  return parseDateWord(text, today)?.span ?? null;
}

describe('the worked example (FR-7, PRD worked example)', () => {
  it('proposes school, high and a Friday-stripped Summary', () => {
    const text = 'Submit assignment in IBE160 Friday';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion).toEqual({
      tags: ['school'],
      priority: 'high',
      summary: 'Submit assignment in IBE160',
      engine: 'rule',
    });
  });
});

describe('the I/O & Edge-Case Matrix', () => {
  it('no keyword match: Tags [], Priority medium, still an ordinary proposal', () => {
    const text = 'Figure out the thing';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion.tags).toEqual([]);
    expect(suggestion.priority).toBe('medium');
    expect(suggestion.summary).toBe('Figure out the thing');
  });

  it('multi-tag: every matching Tag, in table order', () => {
    const text = 'group meeting with my boss for the invoice';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion.tags).toEqual(['group', 'work']);
  });

  it('high beats low when both fire', () => {
    const text = 'deadline due someday';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion.priority).toBe('high');
  });

  it('Norwegian text: a scope boundary, not a bug', () => {
    // Not the spec's own example sentence: that one also contains "IBE160",
    // which is a literal FR-7 school keyword, so it correctly proposes
    // Tags [school] rather than [] (see this story's Review Triage Log). This
    // sentence has no keyword overlap at all, which is what the row is
    // actually testing — that non-English words themselves never match.
    const text = 'Lever innlevering i morgen';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion.tags).toEqual([]);
    expect(suggestion.priority).toBe('medium');
  });

  it("the spec's own Norwegian example still tags [school], because IBE160 is a literal keyword", () => {
    // Documents the discrepancy rather than hiding it: FR-7's fixed table is
    // the locked requirement, and this sentence contains one of its keywords
    // verbatim. See this story's Review Triage Log.
    const text = 'Lever innlevering i IBE160';
    expect(proposeSuggestion(text, spanFor(text)).tags).toEqual(['school']);
  });

  it('determinism: byte-identical for the same text and reference date, any number of times', () => {
    const text = 'Submit assignment in IBE160 Friday';
    const span = spanFor(text);
    const once = proposeSuggestion(text, span);
    const twice = proposeSuggestion(text, span);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });
});

describe('Tags (AC 2)', () => {
  it('proposes every Tag with at least one keyword match, in table order', () => {
    expect(proposeSuggestion('buy a birthday gift', null).tags).toEqual(['personal']);
    expect(proposeSuggestion('study for the exam', null).tags).toEqual(['school']);
    expect(proposeSuggestion('nothing matches here', null).tags).toEqual([]);
  });

  it('matches case-insensitively, as whole words only', () => {
    expect(proposeSuggestion('SUBMIT the form', null).tags).toEqual(['school']);
    expect(proposeSuggestion('classmates are not a classmate', null).tags).toEqual(['group']);
  });
});

describe('Priority (AC 3)', () => {
  it('any high keyword yields high', () => {
    expect(proposeSuggestion('this is urgent', null).priority).toBe('high');
  });

  it('else any low keyword yields low', () => {
    expect(proposeSuggestion('maybe someday', null).priority).toBe('low');
  });

  it('else medium', () => {
    expect(proposeSuggestion('a plain sentence', null).priority).toBe('medium');
  });
});

describe('Summary (AC 7)', () => {
  it('is the trimmed text when there is no due-date span', () => {
    expect(proposeSuggestion('  Pay the rent  ', null).summary).toBe('Pay the rent');
  });

  it('strips exactly the due-date span, not a keyword or any other substring', () => {
    // Removing only the six characters of "Monday" leaves the single space on
    // each side of it in place — the rule strips a span, it does not also
    // collapse whitespace, which would be a second rewrite the spec never asks
    // for.
    const text = 'Email Monday about the invoice';
    const suggestion = proposeSuggestion(text, spanFor(text));
    expect(suggestion.summary).toBe('Email  about the invoice');
  });

  it('caps at SUMMARY_MAX_LENGTH on a word boundary, never mid-word', () => {
    const text = 'a '.repeat(50).trim();
    const suggestion = proposeSuggestion(text, null);
    expect(suggestion.summary.length).toBeLessThanOrEqual(80);
    expect(suggestion.summary.endsWith(' ')).toBe(false);
    expect(text.startsWith(suggestion.summary)).toBe(true);
  });

  it('is never a summarization: no rewriting beyond trim, strip and cap', () => {
    const text = 'buy milk';
    expect(proposeSuggestion(text, null).summary).toBe(text);
  });
});
