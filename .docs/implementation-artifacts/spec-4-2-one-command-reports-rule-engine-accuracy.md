---
title: 'Story 4.2: One command reports Rule Engine accuracy'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true
context: []
warnings: []
deferred: []
baseline_revision: 'ebc2f5336ea709070a248b9d479d1ceb1484262e'
---

<intent-contract>

## Intent

**Problem:** Story 4.1 committed the Fixture, but nothing yet reads it. The README's claim that the
Rule Engine "works" is still an opinion — there is no command that runs the Rule Engine over the
Fixture and reports how often its Tags, Priority, due date and Smart List placement match the
hand-written expectations.

**Approach:** Add `harness/run.ts`, run via `npm run harness` under `tsx`. It imports
`proposeSuggestion`, `parseDateWord` and the Smart List selectors directly from `src/core/`
(never a copy), injects the Fixture's fixed `referenceDate` through a `Clock` it builds for the
Fixture (never the system clock), computes each entry's actual Tags/Priority/due date/placement,
and prints four separate accuracy lines plus the names of any entries that failed each field.
Summary gets its own line, stated as not scored against the Fixture (no hand-written expected
Summary exists — FR-7's Summary is a deterministic truncation, not a judgment call to grade), so it
is reported apart without being folded into, or diluting, the other four.

## Boundaries & Constraints

**Always:**
- `harness/run.ts` imports `proposeSuggestion` (`core/rule-engine.ts`), `parseDateWord`
  (`core/date-words.ts`), and `isDueThisWeek`/`isActiveHighPriority` (`core/selectors.ts`) directly
  — never through `app/suggestion-service.ts` and never a duplicated implementation (AD-3, AD-12).
- The reference date comes from a `Clock` (`src/ports/clock.ts`) the harness builds from the
  Fixture's `referenceDate`, called once via its `.today()` method — never `Date.now()` or a
  zero-argument `new Date()` anywhere in `harness/run.ts` (AD-2, NFR-10).
- The command runs with no API Key and no network, under `tsx`, from a clean `npm install` (NFR-7).
- Tags, Priority, due date and Smart List placement each get their own reported accuracy (count
  correct out of total); Summary gets a separate line that carries no accuracy fraction and is
  never averaged into, or subtracted from, the other four (FR-20, SM-1).
- Every entry that disagrees with the Fixture on a given field is named in that field's report
  section, by its `text` (FR-20 AC 3) — a failure is diagnosable, not just a number.
- Placement comparison treats the two arrays as ordered (`['due-this-week', 'high-priority']`),
  matching the order every Story 4.1 entry already uses; due-date comparison treats the Fixture's
  `"none"` as "no due date" (`null`), matching `parseDateWord`'s own return.

**Never:**
- Do not add a CI step or an exit-code gate tied to a committed floor — that is Story 4.4. This
  harness always exits `0` when it runs to completion; a thrown error is the only non-zero exit.
- Do not touch `fixture/tasks.json` or any `src/core/` module — this story reads both, changes
  neither.
- Do not invoke the Model Engine or `adapters/anthropic-engine.ts` — that is FR-21 (Epic 7).

</intent-contract>

## Code Map

- `harness/run.ts` -- new file (does not exist yet; `harness/` directory does not exist yet) --
  the whole of this story.
- `fixture/tasks.json` -- read-only input (Story 4.1). Shape: `{ referenceDate: string, entries:
  { text, tags, priority, dueDate, placement }[] }` — `dueDate` is `"none"` or `YYYY-MM-DD`;
  `placement` is a subset of `['due-this-week', 'high-priority']`.
- `src/core/rule-engine.ts:88-95` -- `proposeSuggestion(text, dueDateSpan)` -- returns `{ tags,
  priority, summary, engine }`.
- `src/core/date-words.ts:113-119` -- `parseDateWord(text, reference)` -- returns `{ date, word,
  span } | null`; `date` is the actual due date, `span` is what `proposeSuggestion` needs.
- `src/core/selectors.ts:138-151` (`isDueThisWeek`), `:200-202` (`isActiveHighPriority`) -- take a
  `Task`-shaped object and `today`; used to compute actual placement.
- `src/core/task.ts:61-82` -- `Task` interface -- the harness builds one throwaway probe object per
  entry (`id: 'harness'`, `dueDate`/`priority` from the computed suggestion, `completedAt: null`,
  `notes`/`summary`: `null`, `suggestion: null`) to hand to the two selectors above.
- `src/ports/clock.ts` -- `Clock` interface (`today(): LocalDate`) -- the harness implements one
  whose `.today()` returns the Fixture's `referenceDate`, read once.
- `src/core/localdate.ts:20` -- `LocalDate` type (a `YYYY-MM-DD` string) -- the Fixture's
  `referenceDate` and every comparison are this type.
- `package.json:12-19` (`scripts`) -- add `"harness": "tsx harness/run.ts"`, alongside the existing
  `tsx` devDependency already pinned at `4.23.15`.
- `tsconfig.json:27` (`include`) -- add `"harness"` so `npm run typecheck` covers it; no other
  config changes needed (`resolveJsonModule` is already `true`).
- `tests/unit/ci-checks.test.ts` -- existing style reference for spawning a Node/`tsx` child
  process and asserting on its stdout and exit code, for a new `tests/unit/harness.test.ts`.

## Tasks & Acceptance

**Execution:**
- `harness/run.ts` -- create -- reads `fixture/tasks.json`, builds a `Clock` from its
  `referenceDate`, runs `proposeSuggestion`/`parseDateWord`/the two selectors per entry, prints
  Tags/Priority/Due date/Smart List placement accuracy each as `"<label>: n/total (pp.p%)"` plus a
  `Failed:` sub-list of entry `text` values for any field with a mismatch (omitted when there are
  none), then a `Summary: not scored against the Fixture` line -- AC 1-6.
- `package.json` -- add the `"harness"` script -- AC 1.
- `tsconfig.json` -- add `"harness"` to `include` -- keeps the new file type-checked.
- `tests/unit/harness.test.ts` -- new -- spawns `npx tsx harness/run.ts` as a child process with no
  `ANTHROPIC_API_KEY` set, asserts exit code `0`, asserts the output contains all four accuracy
  lines and the Summary line, and asserts every one of them reports `13/13` with no `Failed:`
  section -- Story 4.1's Fixture was hand-verified correct, so a first-run mismatch here means a
  harness bug, not a Fixture bug. Also statically asserts (via `readFileSync` on `harness/run.ts`,
  the same style `ci-checks.test.ts` already uses) that the file imports from `../src/core/
  rule-engine`, `../src/core/date-words` and `../src/core/selectors`, and contains neither
  `Date.now()` nor a bare `new Date(` -- AC 4, AC 5, AC 6.

**Acceptance Criteria:**
- Given a clean `npm install`, when `npm run harness` runs, then it runs the Rule Engine over every
  Fixture entry under `tsx`, with no API Key and no network.
- Given the run, when it reports, then Tags, Priority, parsed due date and Smart List placement
  accuracy are each reported separately, and Summary is reported apart, folded into none of them.
- Given a failing entry, when the report is printed, then it names which entries failed, so a
  failure is diagnosable rather than only a score.
- Given the harness, when it computes dates and placement, then it injects the Fixture's fixed
  reference date through a `Clock`, never the system clock.
- Given the harness, when it runs the engine, then it imports `proposeSuggestion` and the selectors
  from `src/core/` directly, never a copy.
- Given `harness/run.ts`, when it is built, then it is the only new place engines are addressed by
  name, bypassing `SuggestionService` deliberately.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 4 findings — high 0, medium 2, low 0, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` No test ever forces the "disagreement" branch: `tests/unit/harness.test.ts` only asserted the all-correct `13/13` run, so a harness bug that always marks entries correct (or populates `failed` but never prints it) would pass unnoticed — AC 3's "names which entries failed" was unverified. Action: extracted `arraysEqual`/`matchesTags`/`matchesPriority`/`matchesDueDate`/`matchesPlacement`/`makeReport`/`record` as exported functions in `harness/run.ts` and added a direct unit test feeding a synthetic mismatch, asserting `report.correct === 0` and the exact failing text.
  - `[medium]` `[patch]` Tag-array order-sensitivity was only ever exercised with single-element arrays, since every Fixture entry carries at most one tag — a regression in `TAGS` table order would not have been caught. Action: same extraction as above, plus a direct unit test of `arraysEqual(['school','group'], ['group','school'])` → `false` and the matching-order case → `true`.
  - `[medium]` `[patch]` AC 6 / the intent-contract's "Never invoke the Model Engine" boundary was asserted only in prose — no static check ruled out importing `app/suggestion-service.ts` or `adapters/anthropic-engine.ts`, or calling `fetch(`. Action: added a static assertion in `tests/unit/harness.test.ts`, matched against an actual `from '...'` import specifier (not a plain substring, since the file's own doc comments legitimately name `app/suggestion-service.ts` to explain the bypass) plus a `fetch(` check.
  - `[medium]` `[patch]` Grouped with the above — "no network" was claimed but only indirectly implied by the import check, not pinned by its own assertion. Action: covered by the same static-assertion addition.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors, `harness/run.ts` included.
- `npx vitest run tests/unit/harness.test.ts` -- expected: passes, reporting `13/13` on all four
  fields with no `Failed:` sections.
- `npm run harness` -- expected: prints the four accuracy lines plus the Summary line; exits `0`.
- `npm run lint` -- expected: no new lint errors.
- `npm test` -- expected: full suite still passes.

## Auto Run Result

Status: done

**Summary:** Added `harness/run.ts` (run via `npm run harness` under `tsx`), which reads
`fixture/tasks.json`, builds a `Clock` from its `referenceDate`, runs `proposeSuggestion` and
`parseDateWord` from `core/rule-engine.ts`/`core/date-words.ts` directly, and the two Smart List
selectors from `core/selectors.ts`, over every entry — printing Tags/Priority/Due
date/Smart-List-placement accuracy separately plus a Summary line carrying no fraction. First run:
`13/13 (100.0%)` on all four fields, matching Story 4.1's hand-verified Fixture exactly.

**Files changed:**
- `harness/run.ts` -- new. The harness; comparison logic (`arraysEqual`, `matchesTags`,
  `matchesPriority`, `matchesDueDate`, `matchesPlacement`, `makeReport`, `record`) exported for
  direct unit testing.
- `tests/unit/harness.test.ts` -- new. Static checks (direct `core/` imports, no system-clock read,
  no Model Engine / `fetch` reachability) plus direct unit tests of the comparison logic (an
  order-sensitive multi-element case, a synthetic mismatch) plus a real child-process run asserting
  `13/13` and exit `0`.
- `package.json` -- added the `"harness"` script.
- `tsconfig.json` -- added `"harness"` to `include`.

**Review findings breakdown:**
- Patched (4, all medium, grouped into 2 root causes): (1) no test forced the per-entry
  "disagreement" branch, and tag-array order-sensitivity was only exercised with single-element
  arrays — fixed by exporting the comparison functions and adding two direct unit tests
  (a multi-element order-sensitive case, a synthetic mismatch). (2) AC 6's "never the Model Engine"
  boundary and the "no network" claim were asserted only in prose — fixed by adding a static
  assertion against the Model Engine adapter/suggestion-service import specifiers and `fetch(`.
- Rejected: none.

**Follow-up review recommendation:** true (mechanical: two-or-more `medium` findings were patched
in this first pass). Named unverified risk: the comparison-logic extraction (inlined ternaries
replaced with exported named functions) was verified by the full 13/13 harness run and the two new
direct unit tests, but this pass's review did not re-run an independent review specifically against
the patched diff — a second pass would re-check that the extraction introduced no subtle behavior
change beyond what the 13/13 run and the two synthetic tests happen to cover.

**Verification performed:** `npm run typecheck` (clean, harness included), `npm run harness`
(13/13 on all four fields, exit 0), `npm run lint` (clean), `npm test` (full suite, 426/426
passing, up from 420 before this story).

**Residual risks:** None blocking. The named follow-up risk above is the only open item; Story 4.4
will add the CI exit-code gate this story deliberately does not implement.
