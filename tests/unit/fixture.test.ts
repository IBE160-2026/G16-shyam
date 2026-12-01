import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TAGS } from '../../src/core/suggestion';
import { PRIORITIES, type Priority } from '../../src/core/task';

/**
 * Story 4.1's standing regression guard (SM-C2 anti-drift): the committed
 * Fixture (`fixture/tasks.json`) is well-formed, sized within bounds, and
 * still carries every hand-written case Epic 4 and Epic 7 will need to
 * measure against. This test checks shape and coverage only — it does not
 * re-run the Rule Engine or the selectors against the Fixture, because
 * reporting accuracy is Story 4.2's harness, not this one (Boundaries).
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURE_PATH = `${ROOT}/fixture/tasks.json`;

const VALID_PLACEMENTS = ['due-this-week', 'high-priority'] as const;

interface FixtureEntry {
  readonly text: string;
  readonly tags: readonly string[];
  readonly priority: string;
  readonly dueDate: string;
  readonly placement: readonly string[];
}

interface Fixture {
  readonly referenceDate: string;
  readonly entries: readonly FixtureEntry[];
}

function readFixture(): Fixture {
  const raw = readFileSync(FIXTURE_PATH, 'utf8');
  return JSON.parse(raw) as Fixture;
}

/**
 * The closed date-word vocabulary (`core/date-words.ts`'s `DATE_WORDS`),
 * each as a whole-word, case-insensitive pattern — written independently of
 * `core/tokenize.ts` so this test does not rely on the module whose output
 * the Fixture is meant to be checked against by hand.
 */
const DATE_WORD_PATTERNS: Record<string, RegExp> = {
  today: /\btoday\b/i,
  tomorrow: /\btomorrow\b/i,
  monday: /\bmonday\b/i,
  tuesday: /\btuesday\b/i,
  wednesday: /\bwednesday\b/i,
  thursday: /\bthursday\b/i,
  friday: /\bfriday\b/i,
  nextWeek: /\bnext\s+week\b/i,
};

/** A phrase that is *not* in the closed vocabulary, deliberately typed in full. */
const UNRECOGNIZED_PHRASE = /\bend of month\b/i;
/** A weekday abbreviation the vocabulary does not recognise. */
const ABBREVIATED_WEEKDAY = /\bfri\b/i;
/** The one weekend day FR-23's vocabulary has no entry for. */
const NAMED_SATURDAY = /\bsaturday\b/i;

function recognizedDateWordsIn(text: string): string[] {
  return Object.entries(DATE_WORD_PATTERNS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}

/**
 * The recognized date word that appears first in `text` (by character
 * position), independent of `DATE_WORD_PATTERNS`' own key order.
 */
function firstRecognizedDateWordIn(text: string): string {
  const matches = Object.entries(DATE_WORD_PATTERNS)
    .map(([name, pattern]) => ({ name, index: text.search(pattern) }))
    .filter(({ index }) => index !== -1);
  matches.sort((a, b) => a.index - b.index);
  const [first] = matches;
  if (!first) {
    throw new Error(`no recognized date word in "${text}"`);
  }
  return first.name;
}

/**
 * The offset, in days from the Fixture's pinned Monday referenceDate
 * (2026-11-16), each date word resolves to — written independently of
 * `core/date-words.ts`/`core/tokenize.ts` for the same reason
 * `DATE_WORD_PATTERNS` is.
 */
const DATE_WORD_OFFSET: Record<string, number> = {
  today: 0,
  tomorrow: 1,
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  nextWeek: 7,
};

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`not an ISO date: "${isoDate}"`);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe('fixture/tasks.json', () => {
  it('exists and parses as JSON', () => {
    expect(() => readFixture()).not.toThrow();
  });

  const fixture = readFixture();

  it('holds between 10 and 15 entries', () => {
    expect(fixture.entries.length).toBeGreaterThanOrEqual(10);
    expect(fixture.entries.length).toBeLessThanOrEqual(15);
  });

  it('pins the reference date to the Monday the whole Fixture is written against', () => {
    expect(fixture.referenceDate).toBe('2026-11-16');
  });

  it('gives every entry all four expected fields, populated with only valid values', () => {
    for (const entry of fixture.entries) {
      expect(typeof entry.text, entry.text).toBe('string');
      expect(entry.text.length, entry.text).toBeGreaterThan(0);

      expect(Array.isArray(entry.tags), entry.text).toBe(true);
      for (const tag of entry.tags) {
        expect((TAGS as readonly string[]).includes(tag), `${entry.text}: ${tag}`).toBe(true);
      }

      expect(PRIORITIES.includes(entry.priority as Priority), entry.text).toBe(true);

      expect(typeof entry.dueDate, entry.text).toBe('string');
      expect(
        entry.dueDate === 'none' || /^\d{4}-\d{2}-\d{2}$/.test(entry.dueDate),
        `${entry.text}: dueDate "${entry.dueDate}"`,
      ).toBe(true);

      expect(Array.isArray(entry.placement), entry.text).toBe(true);
      for (const placement of entry.placement) {
        expect(
          (VALID_PLACEMENTS as readonly string[]).includes(placement),
          `${entry.text}: ${placement}`,
        ).toBe(true);
      }
    }
  });

  it('never places an entry in need-attention (AC 8 — no dueDate is before referenceDate)', () => {
    for (const entry of fixture.entries) {
      expect(entry.placement, entry.text).not.toContain('need-attention');
    }
  });

  it('covers today, tomorrow, every weekday Monday-Friday, and next week, each at least once', () => {
    const required = ['today', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'nextWeek'];
    for (const form of required) {
      const covered = fixture.entries.some((entry) =>
        recognizedDateWordsIn(entry.text).includes(form),
      );
      expect(covered, `no entry covers "${form}"`).toBe(true);
    }
  });

  it('covers an entry with no date word and no keyword match at all', () => {
    const covered = fixture.entries.some(
      (entry) =>
        entry.tags.length === 0 &&
        entry.priority === 'medium' &&
        entry.dueDate === 'none' &&
        recognizedDateWordsIn(entry.text).length === 0,
    );
    expect(covered).toBe(true);
  });

  it('covers an unrecognized phrase ("end of month"), an abbreviated weekday ("fri"), and a named Saturday', () => {
    const unrecognized = fixture.entries.some(
      (entry) => UNRECOGNIZED_PHRASE.test(entry.text) && entry.dueDate === 'none',
    );
    expect(unrecognized, 'no entry covers the unrecognized "end of month" phrase').toBe(true);

    const abbreviated = fixture.entries.some(
      (entry) => ABBREVIATED_WEEKDAY.test(entry.text) && entry.dueDate === 'none',
    );
    expect(abbreviated, 'no entry covers the abbreviated weekday "fri"').toBe(true);

    const saturday = fixture.entries.some(
      (entry) => NAMED_SATURDAY.test(entry.text) && entry.dueDate === 'none',
    );
    expect(saturday, 'no entry covers a named Saturday').toBe(true);
  });

  it('covers an entry with two recognized date words, the first winning', () => {
    const entry = fixture.entries.find((candidate) => recognizedDateWordsIn(candidate.text).length >= 2);
    expect(entry, 'no entry covers two recognized date words').toBeDefined();

    const firstWord = firstRecognizedDateWordIn(entry!.text);
    const offset = DATE_WORD_OFFSET[firstWord];
    if (offset === undefined) {
      throw new Error(`no offset for date word "${firstWord}"`);
    }
    const expectedDueDate = addDays(fixture.referenceDate, offset);
    expect(entry?.dueDate, `${entry!.text}: expected the first date word ("${firstWord}") to win`).toBe(
      expectedDueDate,
    );
  });

  it('carries the worked example, "Submit assignment in IBE160 Friday", with dueDate 2026-11-20', () => {
    const entry = fixture.entries.find((candidate) => candidate.text === 'Submit assignment in IBE160 Friday');
    expect(entry, 'the worked-example entry is missing').toBeDefined();
    expect(entry?.dueDate).toBe('2026-11-20');
  });

  it('carries a separate entry naming Monday, with dueDate 2026-11-16 (Monday on a Monday is today)', () => {
    const entry = fixture.entries.find(
      (candidate) =>
        candidate.text !== 'Submit assignment in IBE160 Friday' && /\bmonday\b/i.test(candidate.text),
    );
    expect(entry, 'no separate entry names Monday').toBeDefined();
    expect(entry?.dueDate).toBe('2026-11-16');
  });
});
