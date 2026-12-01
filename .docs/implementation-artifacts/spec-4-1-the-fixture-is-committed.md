---
title: 'Story 4.1: The Fixture is committed'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
baseline_revision: '23cd9a136a05ea4cee582f7ccc7f6388cfd088d5'
---

<intent-contract>

## Intent

**Problem:** The Rule Engine (Epic 2) and Smart List selectors (Epic 3) have never been measured
against a hand-written set of expectations — only unit-tested in isolation. Epic 4 needs a single
committed file of example Tasks with expectations a human can verify, so later stories (4.2–4.4,
and Epic 7) have something fixed to measure accuracy against.

**Approach:** Commit `fixture/tasks.json`: a fixed reference date (`2026-11-16`, a Monday) and
10–15 hand-written entries, each a Task `text` plus its expected Tags, Priority, parsed due date,
and Smart List placement — every expectation derived by hand from FR-7's keyword tables,
`core/date-words.ts`'s vocabulary, and `core/selectors.ts`'s predicates. Add a unit test that
asserts the file's shape, size, and required coverage so the Fixture cannot silently shrink or lose
a required case later.

## Boundaries & Constraints

**Always:**
- The Fixture lives at `fixture/tasks.json`, outside `tests/` and `src/` (AD-12, spine's directory
  map) — the harness (Story 4.2) and later Epic 7 import this same file, never a copy.
- Every entry's four expected values (`tags`, `priority`, `dueDate`, `placement`) are present and
  populated; `dueDate` is the literal string `"none"` when no due date is expected — never a blank
  or omitted field.
- `dueDate` values (when not `"none"`) and `referenceDate` are plain `YYYY-MM-DD` strings (AD-2);
  no entry or test reads `Date.now()` or a zero-argument `new Date()` (AD-1).
- `placement` is an array containing zero or more of `'due-this-week'`, `'high-priority'` — the
  exact Smart List ids `Today.tsx`/`Lists.tsx` already use. `'need-attention'` never appears in any
  entry's `placement`, because no `dueDate` in this Fixture resolves to a date before
  `referenceDate` (AC 8) — that predicate stays proven by Story 3.1's own selector unit tests.
- Every expected value is verifiable by hand from `core/rule-engine.ts`'s `TAG_KEYWORDS`,
  `HIGH_KEYWORDS`, `LOW_KEYWORDS` tables and `core/date-words.ts`'s closed vocabulary — no entry's
  text contains a word that would change its own expectation in a way not obvious from those
  tables.

**Never:**
- Do not implement `harness/run.ts` or any accuracy-reporting command — that is Story 4.2. This
  story only commits the data file and a test that the data file is well-formed and covers what
  epics.md requires.
- Do not change `core/rule-engine.ts`, `core/date-words.ts`, or `core/selectors.ts` — the Fixture is
  written against their existing, already-shipped behavior, not the other way around.

</intent-contract>

## Code Map

- `fixture/tasks.json` -- new file (does not exist yet) -- the Fixture itself: `{ referenceDate, entries }`.
- `src/core/rule-engine.ts:18-27` -- `TAG_KEYWORDS`, `HIGH_KEYWORDS`, `LOW_KEYWORDS` -- the exact
  tables every entry's `tags`/`priority` expectation must be hand-derived from. Read-only
  reference; not modified.
- `src/core/date-words.ts:34-57` -- `DATE_WORDS`, `WEEKDAYS` -- the closed vocabulary
  (`today`, `tomorrow`, `monday`..`friday`, `next week`); `resolve()` (lines 83-97) shows how each
  word maps to a date against `referenceDate`.
- `src/core/selectors.ts:55-69` (`startOfWeek`/`endOfWeek`), `:138-151` (`isDueThisWeek`),
  `:200-202` (`isActiveHighPriority`) -- the predicates `placement` must agree with, given
  `referenceDate` as `today`.
- `src/core/suggestion.ts:17-21` -- `Tag`, `TAGS` -- the four valid tag strings.
- `src/core/task.ts:35` -- `Priority` -- the three valid priority strings.
- `tests/unit/rule-engine.test.ts`, `tests/unit/selectors.test.ts` -- existing style reference for
  a new `tests/unit/fixture.test.ts`.
- `tsconfig.json:27` -- `resolveJsonModule: true` already set; `tests` is already an `include` root,
  so `fixture/tasks.json` can be imported directly from a test with no config change.

## Tasks & Acceptance

**Execution:**
- `fixture/tasks.json` -- create with `referenceDate: "2026-11-16"` and 13 entries covering: one
  each for `today`, `tomorrow`, every weekday `Monday`-`Friday`, and `next week` (8 entries); one
  with no date word and no keyword match at all; one with an unrecognized phrase (`"end of
  month"`); one with an abbreviated weekday (`"fri"`); one naming `Saturday`; one with two
  recognized date words where the first wins -- satisfies epics.md Story 4.1 AC 1-8.
- `tests/unit/fixture.test.ts` -- new file -- asserts: the file exists and parses; entry count is
  between 10 and 15; `referenceDate` is exactly `"2026-11-16"`; every entry has all four expected
  fields populated with only valid Tag/Priority/placement values; the required date-form and
  hard-case coverage (today, tomorrow, each weekday, next week, no-date-word, unrecognized phrase,
  abbreviated weekday, Saturday, two-date-word) is each present at least once; no entry's
  `placement` contains `'need-attention'`; the `"Submit assignment in IBE160 Friday"` entry exists
  with `dueDate: "2026-11-20"` and a separate entry naming `Monday` exists with
  `dueDate: "2026-11-16"` -- a standing regression guard against the Fixture shrinking or losing a
  required case (SM-C2 anti-drift).

**Acceptance Criteria:**
- Given the Fixture, when it is read, then it holds between 10 and 15 entries at `fixture/tasks.json`.
- Given each entry, when it is read, then it carries populated `tags`, `priority`, `dueDate` and
  `placement`, with `dueDate` as `"none"` a valid value rather than blank.
- Given the file, when it is read, then `referenceDate` is `"2026-11-16"`.
- Given expected values, when written, then `tags` uses only `school`/`group`/`work`/`personal`/`[]`
  and `priority` uses only `high`/`medium`/`low`.
- Given date coverage, when entries are counted, then there is one per recognized form (`today`,
  `tomorrow`, each weekday, `next week`) plus one with no date word, one with an unrecognized
  phrase, one with an abbreviated weekday, and one naming `Saturday` -- the last four expecting
  `dueDate: "none"`.
- Given `"Submit assignment in IBE160 Friday"`, when its expectations are checked, then
  `dueDate` is `"2026-11-20"`, and a separate entry naming `Monday` has `dueDate: "2026-11-16"`.
- Given the entries, when chosen, then at least one has no keyword match at all (`tags: []`,
  `priority: "medium"`), at least one has two recognized date words with the first winning, and
  entries range from easy to ambiguous.
- Given `placement` values, when checked, then no entry's `placement` contains `'need-attention'`.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 3 findings — high 0, medium 1, low 0, false 2, maybe-false 0
- findings:
  - `[medium]` `[patch]` "First wins" test only checks that an entry has two recognized date words, never that `dueDate` actually equals the first word's resolution — a flipped `dueDate` to the second word's date would pass unchanged. Action: strengthened the test in `tests/unit/fixture.test.ts` to compute the first recognized word (by text position) via an independent offset table and assert `dueDate` matches it; the patch introduced two `noUncheckedIndexedAccess` typecheck errors (destructured ISO-date parts, a `Record` lookup), fixed by adding explicit `undefined` guards.
  - `[false]` `[reject]` 11 of 13 entries' field values are never cross-checked against `core/`'s real engine/selectors. Refutation: the spec's `<intent-contract>` Boundaries explicitly state "Never... implement `harness/run.ts` or any accuracy-reporting command" and that this story is shape/coverage only — Story 4.2 owns that verification; not a defect of this story.
  - `[false]` `[reject]` Intent-alignment note: two defensible readings of "derived by hand" exist, but the diff implements the one the spec's own Boundaries make explicit, with no divergence. Refutation: reviewer itself found no actual divergence, only a naming of where reading (b)'s stricter expectations would live if the spec had chosen it.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors (new test file type-checks cleanly).
- `npm test -- fixture.test.ts` -- expected: the new test passes against the committed Fixture.
- `npm run lint` -- expected: no new lint errors.

## Auto Run Result

Status: done

**Summary:** Committed `fixture/tasks.json` (13 hand-written entries, `referenceDate: "2026-11-16"`)
and a standing shape/coverage test, `tests/unit/fixture.test.ts` (11 assertions), satisfying epics.md
Story 4.1 AC 1-8.

**Files changed:**
- `fixture/tasks.json` -- new. The Fixture: 13 entries covering every recognized date form, the
  four no-due-date hard cases, and a two-date-word "first wins" case.
- `tests/unit/fixture.test.ts` -- new. Asserts file shape, entry count, `referenceDate`, per-entry
  field validity, required-case coverage, absence of `need-attention` placement, and the two named
  worked-example entries.

**Review findings breakdown:**
- Patched (1, medium): the "first wins" test asserted only that two date words were present, not
  that `dueDate` matched the first one's resolution — strengthened to check the resolved date.
- Rejected (2, false/out-of-scope): "11 of 13 entries' values are never cross-checked against
  `core/`" and the intent-alignment note finding no actual divergence — both explicitly excluded by
  the spec's own `<intent-contract>` Boundaries (this story is shape/coverage only; Story 4.2 owns
  accuracy verification against `core/`).

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm test` (full
suite, 420/420 passing, including the 11 fixture tests) -- re-run after the patch and after fixing
the `noUncheckedIndexedAccess` typecheck regression the patch introduced. Every one of the 13
fixture entries was independently hand-verified (by the implementer, then again by the reviewer)
against `core/rule-engine.ts`'s keyword tables, `core/date-words.ts`'s vocabulary, and
`core/selectors.ts`'s predicates.

**Follow-up review recommended:** false -- only one `medium` finding was patched, below the
two-or-more-medium threshold, and nothing `high` was patched.

**Residual risks:** None within this story's scope. Per-entry correctness against the live Rule
Engine and selectors is verified by hand here and will be exercised automatically once Story 4.2's
harness runs this same Fixture.
