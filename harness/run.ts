/**
 * Story 4.2: the one command that reports Rule Engine accuracy against the
 * Fixture (FR-20, SM-1).
 *
 * Runs `npm run harness` under `tsx`, with no API Key and no network. It
 * reads the Fixture Story 4.1 committed, builds a `Clock` from its
 * `referenceDate` (never the system clock — AD-2, NFR-10), runs
 * `proposeSuggestion`/`parseDateWord`/the two Smart List selectors directly
 * from `src/core/` over every entry, and prints four accuracy lines — Tags,
 * Priority, Due date, Smart List placement — each with the entries that
 * disagreed, plus a Summary line that carries no accuracy fraction (FR-20,
 * SM-1): there is no hand-written expected Summary in the Fixture to grade
 * against, so folding it into the other four would dilute a real score with
 * one that does not exist.
 *
 * This file is the only new place an engine is addressed by name — it
 * bypasses `app/suggestion-service.ts` deliberately, reading the Rule Engine
 * directly, and never touches the Model Engine (FR-21, Epic 7).
 *
 * Story 4.4: the per-field numbers Story 4.2's first run actually produced
 * (13/13, every field) are committed below as `FLOORS` — the baseline *is*
 * the justification, not a target drawn from research (PRD §7, OQ-6, SM-1).
 * `meetsFloor` compares each field's percentage against its floor after
 * printing that field's report; a breach prints an extra line and sets
 * `process.exitCode = 1`. A thrown error while reading the Fixture or
 * running the engine remains the other, unchanged, non-zero path.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { LocalDate } from '../src/core/localdate';
import { parseDateWord } from '../src/core/date-words';
import { proposeSuggestion } from '../src/core/rule-engine';
import { isActiveHighPriority, isDueThisWeek } from '../src/core/selectors';
import type { Task } from '../src/core/task';
import type { Clock } from '../src/ports/clock';

/** One Fixture entry, Story 4.1's hand-written expectation for one sentence. */
interface FixtureEntry {
  readonly text: string;
  readonly tags: readonly string[];
  readonly priority: string;
  readonly dueDate: string;
  readonly placement: readonly string[];
}

/** The whole Fixture document: a fixed reference date, and its entries. */
interface Fixture {
  readonly referenceDate: LocalDate;
  readonly entries: readonly FixtureEntry[];
}

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);

const fixture = JSON.parse(
  readFileSync(join(ROOT, 'fixture', 'tasks.json'), 'utf8'),
) as Fixture;

/**
 * The Fixture's fixed reference date, injected through the `Clock` port —
 * read once, here, and never again from the system clock (AD-2, NFR-10).
 */
const clock: Clock = {
  today(): LocalDate {
    return fixture.referenceDate;
  },
};

/** One field's running tally: how many entries matched, and which did not. */
export interface FieldReport {
  readonly label: string;
  correct: number;
  readonly failed: string[];
}

export function makeReport(label: string): FieldReport {
  return { label, correct: 0, failed: [] };
}

export function record(report: FieldReport, matched: boolean, text: string): void {
  if (matched) {
    report.correct += 1;
  } else {
    report.failed.push(text);
  }
}

/** Order-sensitive equality — placement arrays are compared as ordered (Boundaries). */
export function arraysEqual(actual: readonly string[], expected: readonly string[]): boolean {
  if (actual.length !== expected.length) return false;
  return actual.every((value, index) => value === expected[index]);
}

/** Tags match — order-sensitive, same rule as Smart List placement (Boundaries). */
export function matchesTags(actual: readonly string[], expected: readonly string[]): boolean {
  return arraysEqual(actual, expected);
}

/** Priority is a single value — plain equality. */
export function matchesPriority(actual: string, expected: string): boolean {
  return actual === expected;
}

/** Due date is a `LocalDate` string or `null` — plain equality, no calendar math. */
export function matchesDueDate(actual: LocalDate | null, expected: LocalDate | null): boolean {
  return actual === expected;
}

/** Smart List placement — order-sensitive (Boundaries). */
export function matchesPlacement(actual: readonly string[], expected: readonly string[]): boolean {
  return arraysEqual(actual, expected);
}

function printReport(report: FieldReport, total: number): number {
  const percent = total === 0 ? 0 : (report.correct / total) * 100;
  console.log(`${report.label}: ${report.correct}/${total} (${percent.toFixed(1)}%)`);
  if (report.failed.length > 0) {
    console.log('Failed:');
    for (const text of report.failed) {
      console.log(`  - ${text}`);
    }
  }
  return percent;
}

/**
 * Story 4.4: one scored field's committed baseline-as-floor, with a
 * justification tied to the first run's actual result and to the field's
 * deterministic nature — never phrased as a target drawn from research
 * (AC 1, AC 6).
 */
interface FieldFloor {
  readonly field: string;
  readonly floor: number;
  readonly justification: string;
}

export const FLOORS: readonly FieldFloor[] = [
  {
    field: 'Tags',
    floor: 100,
    justification:
      "Story 4.2's first run scored 13/13 on Tags, and tag assignment is a deterministic keyword match with no judgment call that could fall short of it.",
  },
  {
    field: 'Priority',
    floor: 100,
    justification:
      "Story 4.2's first run scored 13/13 on Priority, and priority assignment is a deterministic keyword match with no judgment call that could fall short of it.",
  },
  {
    field: 'Due date',
    floor: 100,
    justification:
      "Story 4.2's first run scored 13/13 on Due date, and date-word parsing is a deterministic lookup against a closed vocabulary with no judgment call that could fall short of it.",
  },
  {
    field: 'Smart List placement',
    floor: 100,
    justification:
      "Story 4.2's first run scored 13/13 on Smart List placement, and both selectors are deterministic comparisons with no judgment call that could fall short of it.",
  },
];

/**
 * Pure floor comparison, directly unit tested with synthetic inputs
 * (Boundaries) — forcing the real Fixture below its floor would mean
 * touching `fixture/tasks.json` or `src/core/`, which this story may not do.
 */
export function meetsFloor(percent: number, floor: number): boolean {
  return percent >= floor;
}

/**
 * Prints a breach line and marks the process failed when `percent` is below
 * the named field's committed floor (AC 2). Leaving `process.exitCode`
 * untouched when the field is at or above its floor is what keeps today's
 * all-`100%` output byte-for-byte unchanged (Boundaries). A `field` that
 * matches no `FLOORS` entry throws rather than silently no-opping, so a
 * future typo or rename cannot disable the floor gate for that field without
 * the test suite catching it.
 */
export function checkFloor(field: string, percent: number): void {
  const entry = FLOORS.find((candidate) => candidate.field === field);
  if (!entry) {
    throw new Error(`checkFloor: no FLOORS entry for field "${field}"`);
  }
  if (!meetsFloor(percent, entry.floor)) {
    console.log(`Breach: ${field} ${percent.toFixed(1)}% is below its floor of ${entry.floor}%`);
    process.exitCode = 1;
  }
}

const today = clock.today();

const tagsReport = makeReport('Tags');
const priorityReport = makeReport('Priority');
const dueDateReport = makeReport('Due date');
const placementReport = makeReport('Smart List placement');

for (const entry of fixture.entries) {
  const dateMatch = parseDateWord(entry.text, today);
  const suggestion = proposeSuggestion(entry.text, dateMatch?.span ?? null);

  const actualDueDate: LocalDate | null = dateMatch?.date ?? null;
  // The Fixture's `"none"` is Story 4.1's spelling of "no due date", matching
  // `parseDateWord`'s own `null` return (Boundaries).
  const expectedDueDate: LocalDate | null = entry.dueDate === 'none' ? null : entry.dueDate;

  record(tagsReport, matchesTags(suggestion.tags, entry.tags), entry.text);
  record(priorityReport, matchesPriority(suggestion.priority, entry.priority), entry.text);
  record(dueDateReport, matchesDueDate(actualDueDate, expectedDueDate), entry.text);

  // A throwaway probe built from the computed Suggestion, handed to the two
  // selectors exactly as the Code Map specifies (`core/task.ts:61-82`).
  const probe: Task = {
    id: 'harness',
    text: entry.text,
    dueDate: actualDueDate,
    notes: null,
    tags: suggestion.tags,
    priority: suggestion.priority,
    summary: null,
    completedAt: null,
    suggestion: null,
  };

  const actualPlacement: string[] = [];
  if (isDueThisWeek(probe, today)) actualPlacement.push('due-this-week');
  if (isActiveHighPriority(probe)) actualPlacement.push('high-priority');

  record(placementReport, matchesPlacement(actualPlacement, entry.placement), entry.text);
}

const total = fixture.entries.length;
checkFloor('Tags', printReport(tagsReport, total));
checkFloor('Priority', printReport(priorityReport, total));
checkFloor('Due date', printReport(dueDateReport, total));
checkFloor('Smart List placement', printReport(placementReport, total));
// No hand-written expected Summary exists in the Fixture (FR-7's Summary is a
// deterministic truncation, not a judgment call to grade) — reported apart,
// folded into none of the four accuracy lines above (FR-20, SM-1).
console.log('Summary: not scored against the Fixture');
