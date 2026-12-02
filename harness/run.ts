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
 * directly.
 *
 * Story 4.4: the per-field numbers Story 4.2's first run actually produced
 * (13/13, every field) are committed below as `FLOORS` — the baseline *is*
 * the justification, not a target drawn from research (PRD §7, OQ-6, SM-1).
 * `meetsFloor` compares each field's percentage against its floor after
 * printing that field's report; a breach prints an extra line and sets
 * `process.exitCode = 1`. A thrown error while reading the Fixture or
 * running the engine remains the other, unchanged, non-zero path. The
 * Model Engine pass below is never floor-gated (Story 7.1 Boundaries) — its
 * reports print with no `checkFloor` call, so a Model Engine disagreement
 * never flips `process.exitCode`.
 *
 * Story 7.1: a second measurement pass over the same Fixture, this time
 * against the real Model Engine adapter (`src/adapters/anthropic-engine.ts`)
 * — the same one `src/app/suggestion-service.ts`'s `resolveModelSuggestion`
 * calls in the app — reusing the Fixture's injected `Clock` for due-date
 * resolution and the same probe-`Task` pattern the Rule Engine pass already
 * uses for Smart List placement. With no `ANTHROPIC_API_KEY` in the Node
 * environment, that pass is skipped with a plain message, never an error
 * (FR-21).
 *
 * All of the above runs inside `main()`, invoked only when this file is the
 * process entry point (the `import.meta.url`/`process.argv[1]` check at the
 * bottom) — never merely from being imported, which is what lets
 * `tests/unit/harness.test.ts` import this module's pure helpers directly
 * without triggering a real network call as a side effect of that import.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { LocalDate } from '../src/core/localdate';
import { parseDateWord } from '../src/core/date-words';
import { proposeSuggestion } from '../src/core/rule-engine';
import { isActiveHighPriority, isDueThisWeek } from '../src/core/selectors';
import type { Priority, Task } from '../src/core/task';
import type { Tag } from '../src/core/suggestion';
import type { Clock } from '../src/ports/clock';
import { createAnthropicEngine } from '../src/adapters/anthropic-engine';
import type { SuggestionEngine } from '../src/ports/suggestion-engine';
import { labels } from '../src/ui/labels';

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

/** One Fixture entry's due-date fact, computed once (Boundaries) and shared by both passes. */
interface DueDateFact {
  readonly actual: LocalDate | null;
  readonly expected: LocalDate | null;
}

/**
 * The Rule Engine measurement pass (Story 4.2/4.4) — unchanged behavior,
 * extracted into a function so `main()` can run it before the Model Engine
 * pass. Returns the per-entry due-date fact so the Model Engine pass below
 * can reuse the same `parseDateWord` result rather than re-parsing (Story
 * 7.1 Boundaries: due date is never Model-Engine-produced).
 */
function runRuleEnginePass(today: LocalDate): readonly DueDateFact[] {
  const tagsReport = makeReport('Tags');
  const priorityReport = makeReport('Priority');
  const dueDateReport = makeReport('Due date');
  const placementReport = makeReport('Smart List placement');
  const dueDateFacts: DueDateFact[] = [];

  for (const entry of fixture.entries) {
    const dateMatch = parseDateWord(entry.text, today);
    const suggestion = proposeSuggestion(entry.text, dateMatch?.span ?? null);

    const actualDueDate: LocalDate | null = dateMatch?.date ?? null;
    // The Fixture's `"none"` is Story 4.1's spelling of "no due date", matching
    // `parseDateWord`'s own `null` return (Boundaries).
    const expectedDueDate: LocalDate | null = entry.dueDate === 'none' ? null : entry.dueDate;
    dueDateFacts.push({ actual: actualDueDate, expected: expectedDueDate });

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
      project: null,
      tags: suggestion.tags,
      priority: suggestion.priority,
      summary: null,
      completedAt: null,
      suggestion: null,
      strickenControls: [],
      textAtLastSuggestion: null,
    };

    const actualPlacement: string[] = [];
    if (isDueThisWeek(probe, today)) actualPlacement.push('due-this-week');
    if (isActiveHighPriority(probe)) actualPlacement.push('high-priority');

    record(placementReport, matchesPlacement(actualPlacement, entry.placement), entry.text);
  }

  const total = fixture.entries.length;
  console.log('Rule Engine:');
  checkFloor('Tags', printReport(tagsReport, total));
  checkFloor('Priority', printReport(priorityReport, total));
  checkFloor('Due date', printReport(dueDateReport, total));
  checkFloor('Smart List placement', printReport(placementReport, total));
  // No hand-written expected Summary exists in the Fixture (FR-7's Summary is
  // a deterministic truncation, not a judgment call to grade) — reported
  // apart, folded into none of the four accuracy lines above (FR-20, SM-1).
  console.log('Summary: not scored against the Fixture');

  return dueDateFacts;
}

/**
 * The Model Engine measurement pass (Story 7.1, FR-21).
 *
 * `engine` is handed in rather than constructed here, which is the seam
 * `tests/unit/harness.test.ts` uses to inject a stub client (via
 * `createAnthropicEngine`'s own `clientFor` parameter) instead of a real
 * `Anthropic` client — no network call, no real key, in CI (Boundaries).
 *
 * With no `apiKey`, the whole pass is skipped and a plain, non-error message
 * prints instead (FR-21 AC2) — the house tone `labels.settings.engineStatus
 * .noKeyConfigured` already states in the Settings panel, extended here to
 * name what is being skipped.
 *
 * Tags and Priority come straight from `EngineResult.suggestion` on
 * `ok:true`; on `ok:false` (a transient or persistent failure), both are
 * recorded as a miss for this entry, exactly like a wrong-answer Rule Engine
 * entry (I/O & Edge-Case Matrix) — the probe built for Smart List placement
 * then falls back to no tags and the Rule Engine's own safe default Priority
 * (`medium`), since there is no Suggestion to build it from. Due date is
 * never Model-Engine-produced (`ModelSuggestionSchema` has no date field), so
 * it is scored here from the same `dueDateFacts` the Rule Engine pass already
 * computed, regardless of whether this entry's call succeeded.
 */
export async function runModelEnginePass(
  engine: SuggestionEngine,
  apiKey: string | undefined,
  today: LocalDate,
  dueDateFacts: readonly DueDateFact[],
): Promise<void> {
  if (!apiKey) {
    console.log(`${labels.settings.engineStatus.noKeyConfigured} Skipping the Model Engine measurement pass.`);
    return;
  }

  const tagsReport = makeReport('Tags');
  const priorityReport = makeReport('Priority');
  const dueDateReport = makeReport('Due date');
  const placementReport = makeReport('Smart List placement');

  for (const [index, entry] of fixture.entries.entries()) {
    const dueDateFact = dueDateFacts[index];
    if (!dueDateFact) {
      throw new Error(`runModelEnginePass: no due-date fact supplied for entry ${index}`);
    }
    const { actual: actualDueDate, expected: expectedDueDate } = dueDateFact;

    const result = await engine.propose(entry.text, apiKey);

    let tags: readonly Tag[] = [];
    let priority: Priority = 'medium';
    if (result.ok) {
      tags = result.suggestion.tags;
      priority = result.suggestion.priority;
      record(tagsReport, matchesTags(tags, entry.tags), entry.text);
      record(priorityReport, matchesPriority(priority, entry.priority), entry.text);
    } else {
      // ok:false — a miss for both Model-Engine-sourced fields, never a thrown
      // error (Boundaries, I/O & Edge-Case Matrix).
      record(tagsReport, false, entry.text);
      record(priorityReport, false, entry.text);
    }

    record(dueDateReport, matchesDueDate(actualDueDate, expectedDueDate), entry.text);

    const probe: Task = {
      id: 'harness-model',
      text: entry.text,
      dueDate: actualDueDate,
      notes: null,
      project: null,
      tags,
      priority,
      summary: null,
      completedAt: null,
      suggestion: null,
      strickenControls: [],
      textAtLastSuggestion: null,
    };

    const actualPlacement: string[] = [];
    if (isDueThisWeek(probe, today)) actualPlacement.push('due-this-week');
    if (isActiveHighPriority(probe)) actualPlacement.push('high-priority');

    record(placementReport, matchesPlacement(actualPlacement, entry.placement), entry.text);
  }

  const total = fixture.entries.length;
  console.log('Model Engine:');
  printReport(tagsReport, total);
  printReport(priorityReport, total);
  printReport(dueDateReport, total);
  printReport(placementReport, total);
  // Symmetric with the Rule Engine pass above — this pass is never floor-gated
  // (Story 7.1 Boundaries), so there is no accuracy fraction to fold in here.
  console.log('Summary: not scored against the Fixture');
}

/**
 * The process entry point — both measurement passes, in order (Story 7.1).
 * Exported not because any test calls `main()` itself (the happy-path tests
 * call `runModelEnginePass` directly), but so the entry-point guard below can
 * call it after the `import.meta.url`/`process.argv[1]` check, while the
 * no-key and real-CLI paths stay covered by the existing
 * `execSync`/`execFileSync` spawn in `tests/unit/harness.test.ts`.
 */
export async function main(): Promise<void> {
  const today = clock.today();
  const dueDateFacts = runRuleEnginePass(today);
  console.log('');
  await runModelEnginePass(createAnthropicEngine(), process.env.ANTHROPIC_API_KEY, today, dueDateFacts);
}

// Runs only when this file is the process entry point — never merely from
// being imported (Boundaries) — so `tests/unit/harness.test.ts`'s static
// import of this module's pure helpers never triggers a real Model Engine
// call as a side effect of that import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
