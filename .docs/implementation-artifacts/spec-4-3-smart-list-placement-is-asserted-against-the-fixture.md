---
title: 'Story 4.3: Smart List placement is asserted against the Fixture'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
baseline_revision: '111531571378d5185c1d9848e9b0b11d3871aaa2'
---

<intent-contract>

## Intent

**Problem:** Story 4.2's harness reports aggregate accuracy as a CLI run, but nothing in the
ordinary `npm test` suite asserts, per Fixture entry, that it lands in the Smart Lists its row
names — Due this week, High priority, and one per FR-7 Tag. A predicate regression (e.g.
`isDueThisWeek`'s boundary, or `hasTag`) could move a Task between lists with no test failing it.

**Approach:** Add `tests/unit/fixture-placement.test.ts`: a parameterized test, one case per Fixture
entry (titled by the entry's `text`, so a failure names the entry per AC 2), asserting the entry's
actual Smart List membership — `due-this-week`, `high-priority`, and each of the four FR-7 Tag
lists — matches the Fixture's `placement`/`tags`. It imports `core/selectors.ts`'s `isDueThisWeek`,
`isActiveHighPriority` and `hasTag` directly, computes each entry's actual Suggestion and due date
the same way `harness/run.ts` already does, and runs entirely against the Fixture's
`referenceDate`, never the system clock.

## Boundaries & Constraints

**Always:**
- One test case per Fixture entry, titled with the entry's own `text`, so a failing entry is
  named in the suite's own output (AC 2) — not one aggregate assertion over the whole array.
- Every assertion runs against `fixture.referenceDate` (`"2026-11-16"`), read from the committed
  Fixture, never `Date.now()` or a zero-argument `new Date()` (AC 3, NFR-10).
- Tag-list membership is asserted for all four FR-7 Tags (`school`, `group`, `work`, `personal`)
  per entry, via `hasTag` — not only the two existing Smart Lists.
- Computing each entry's actual due date and Suggestion reuses the exact approach
  `harness/run.ts` already established (`parseDateWord` then `proposeSuggestion` with its span) —
  not a second, slightly different derivation.

**Never:**
- Do not add a Fixture entry or assertion for "Need Attention" or the archive retention window —
  AC 4 states both stay covered by Story 3.1's and Story 3.4's own selector unit tests against an
  injected reference date, by design (PRD §13 item 26); this story adds no new coverage for either.
- Do not modify `fixture/tasks.json`, `harness/run.ts`, or any `src/core/` module.
- Do not change the Rule Engine's or selectors' behavior — this story only adds assertions.

</intent-contract>

## Code Map

- `tests/unit/fixture-placement.test.ts` -- new file (does not exist yet) -- the whole of this
  story.
- `fixture/tasks.json` -- read-only input (Story 4.1).
- `src/core/date-words.ts:113-119` (`parseDateWord`), `src/core/rule-engine.ts:88-95`
  (`proposeSuggestion`) -- compute each entry's actual due date and Suggestion, same approach as
  `harness/run.ts:132-143`.
- `src/core/selectors.ts:138-151` (`isDueThisWeek`), `:200-202` (`isActiveHighPriority`), `:223-225`
  (`hasTag`) -- the membership predicates this story asserts against.
- `src/core/suggestion.ts:17-21` -- `TAGS` -- the four Tags to assert `hasTag` against per entry.
- `src/core/task.ts:61-82` -- `Task` interface -- the same throwaway-probe pattern
  `harness/run.ts:147-157` uses, reused here rather than re-derived.
- `tests/unit/selectors.test.ts` -- existing style reference for asserting selectors against a
  fixed reference date.

## Tasks & Acceptance

**Execution:**
- `tests/unit/fixture-placement.test.ts` -- new -- reads `fixture/tasks.json`; for every entry,
  computes its actual due date (`parseDateWord`) and Suggestion (`proposeSuggestion`), builds the
  same throwaway probe `Task` `harness/run.ts` builds, then runs one `it.each`-style case per entry
  (titled by `entry.text`) asserting: `isDueThisWeek(probe, referenceDate) ===
  entry.placement.includes('due-this-week')`; `isActiveHighPriority(probe) ===
  entry.placement.includes('high-priority')`; and for each of the four `TAGS`, `hasTag(probe, tag)
  === entry.tags.includes(tag)` -- AC 1-3.

**Acceptance Criteria:**
- Given each Fixture entry, when the suite runs, then it asserts the entry lands in the Smart List
  its row names, drawn from Due this week, High priority and one per FR-7 Tag.
- Given an entry that lands in a different list than expected, when the suite runs, then it fails
  and names the entry.
- Given every placement assertion, when it runs, then it runs against the Fixture's fixed
  reference date rather than the machine's clock.
- Given "Need Attention" and FR-16's window, when coverage is reviewed, then they stay covered by
  Story 3.1's and Story 3.4's selector unit tests against an injected reference date, and this
  story adds no new assertion for either.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 1 finding — high 0, medium 0, low 0, false 1, maybe-false 0
- findings:
  - `[false]` `[reject]` Tag membership via `hasTag` (per `TAGS`) is set-equality, while `harness/run.ts`'s `matchesTags` is order-sensitive array equality — currently indistinguishable since no Fixture entry carries 2+ tags. Refutation: reviewer confirmed this is not a bug — `hasTag` is the real, order-independent Smart List membership rule (FR-14), and the spec's Code Map explicitly calls for `hasTag` rather than array equality; the two tests deliberately assert different things (CLI accuracy vs. per-entry list membership) and both are correct for what they measure.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npx vitest run tests/unit/fixture-placement.test.ts` -- expected: one passing case per Fixture
  entry (13 cases), each titled by the entry's `text`.
- `npm run lint` -- expected: no new lint errors.
- `npm test` -- expected: full suite still passes.

## Auto Run Result

Status: done

**Summary:** Added `tests/unit/fixture-placement.test.ts`: one test per Fixture entry (13), titled
by the entry's own `text`, asserting actual `due-this-week`/`high-priority` membership
(`isDueThisWeek`/`isActiveHighPriority`) and per-Tag membership (`hasTag`, all four `TAGS`) against
the Fixture's `placement`/`tags`, computed via the same `parseDateWord`/`proposeSuggestion`
derivation `harness/run.ts` uses, entirely against the Fixture's fixed `referenceDate`.

**Files changed:**
- `tests/unit/fixture-placement.test.ts` -- new. The whole of this story.

**Review findings breakdown:**
- Rejected (1, false): the `hasTag`-based per-Tag check is order-independent while the harness's
  `matchesTags` is order-sensitive — confirmed not a defect; `hasTag` is the real Smart List
  membership rule (FR-14) and is what the spec's Code Map specifically calls for. The two tests
  measure different things by design (CLI accuracy vs. per-entry list membership).
- Patched: none.

**Verification performed:** `npm run typecheck` (clean), `npx vitest run
tests/unit/fixture-placement.test.ts` (13/13 passing, one per Fixture entry), `npm run lint`
(clean), `npm test` (full suite, 439/439 passing, up from 426 before this story).

**Follow-up review recommended:** false -- no findings were patched.

**Residual risks:** None. AC 4 ("Need Attention" and the archive window stay covered elsewhere)
was independently confirmed true by reading `tests/unit/selectors.test.ts`'s existing coverage,
not merely assumed.
