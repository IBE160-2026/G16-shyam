/**
 * Story 4.3: Smart List placement asserted against the Fixture, per entry
 * (FR-7, FR-12, FR-13, AD-9).
 *
 * `harness/run.ts` (Story 4.2) reports aggregate accuracy as a CLI run, but
 * nothing in the ordinary `npm test` suite asserts, per Fixture entry, that it
 * lands in the Smart Lists its row names — Due this week, High priority, and
 * one per FR-7 Tag. This file is that assertion: one `it` per Fixture entry,
 * titled by the entry's own `text` so a failing entry is named in the suite's
 * own output (AC 2), computing the entry's actual due date and Suggestion the
 * same way `harness/run.ts` already does, and checking the result against
 * `isDueThisWeek`, `isActiveHighPriority` and `hasTag` directly.
 *
 * Every assertion runs against the Fixture's own `referenceDate`
 * (`"2026-11-16"`), never `Date.now()` or a zero-argument `new Date()` (AC 3,
 * NFR-10). "Need Attention" and FR-16's archive retention window are not
 * asserted here — Story 3.1's and Story 3.4's own selector unit tests already
 * cover both against an injected reference date (AC 4), by design.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import type { LocalDate } from '../../src/core/localdate';
import { parseDateWord } from '../../src/core/date-words';
import { proposeSuggestion } from '../../src/core/rule-engine';
import { hasTag, isActiveHighPriority, isDueThisWeek } from '../../src/core/selectors';
import { TAGS } from '../../src/core/suggestion';
import type { Task } from '../../src/core/task';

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
const ROOT = dirname(dirname(HERE));

const fixture = JSON.parse(
  readFileSync(join(ROOT, 'fixture', 'tasks.json'), 'utf8'),
) as Fixture;

/** The Fixture's fixed reference date — read once, never the system clock (AD-2, NFR-10). */
const today = fixture.referenceDate;

describe('Smart List placement against the Fixture', () => {
  for (const entry of fixture.entries) {
    it(entry.text, () => {
      const dateMatch = parseDateWord(entry.text, today);
      const suggestion = proposeSuggestion(entry.text, dateMatch?.span ?? null);
      const actualDueDate: LocalDate | null = dateMatch?.date ?? null;

      // The same throwaway probe `harness/run.ts` builds (Code Map:
      // `core/task.ts:61-82`), handed to the selectors exactly as the Rule
      // Engine's own output describes the Task.
      const probe: Task = {
        id: 'fixture-placement',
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

      expect(isDueThisWeek(probe, today)).toBe(entry.placement.includes('due-this-week'));
      expect(isActiveHighPriority(probe)).toBe(entry.placement.includes('high-priority'));

      for (const tag of TAGS) {
        expect(hasTag(probe, tag)).toBe(entry.tags.includes(tag));
      }
    });
  }
});
