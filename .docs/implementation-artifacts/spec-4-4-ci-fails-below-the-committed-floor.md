---
title: 'Story 4.4: CI fails below the committed floor'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
baseline_revision: '9634413371e98d32e78151d0410244e6379aad0b'
---

<intent-contract>

## Intent

**Problem:** Story 4.2's harness reports accuracy but never fails. The floor PRD §7/OQ-6 calls for
is still a note a human could ignore, not a gate — nothing stops a regression from shipping
unnoticed, and CI never runs the harness at all.

**Approach:** Commit the first run's per-field numbers (all `100%`, from Story 4.2's 13/13 run) as
the baseline and the floor in one place, `harness/run.ts` itself, as a small table of `{ field,
floor, justification }` — "committed" by being version-controlled, with one sentence of
justification per number, per AC 1. Add a pure `meetsFloor` check the harness runs after each
field's report, printing a breach line and setting a non-zero exit code when any field drops below
its floor. Add a CI step running `npm run harness` with no API Key and no network, after the
existing unit-test step.

## Boundaries & Constraints

**Always:**
- The floor table lives in `harness/run.ts`, one entry per field (`Tags`, `Priority`, `Due date`,
  `Smart List placement`), each carrying a numeric floor and a one-sentence justification string
  that is not phrased as a target drawn from research — the baseline *is* the justification (AC 1,
  AC 6).
- `Summary` keeps the line it already has (`not scored against the Fixture`) and is never given a
  floor or folded into the gate (AC 6, carried from Story 4.2).
- The harness prints every existing line unchanged when every field meets its floor (today: all
  four at `100%`), so Story 4.2's existing assertions (`13/13 (100.0%)` for every field, no
  `Failed:` section) keep passing unmodified.
- When any field's percentage is below its floor, the harness additionally prints a breach line
  for that field and the process exits non-zero (AC 2) — a thrown error remains the only other
  non-zero path, unchanged from Story 4.2.
- The floor comparison itself (`meetsFloor`) is a small, pure, exported function, directly unit
  tested with synthetic inputs — forcing the real Fixture below its floor would mean touching
  `fixture/tasks.json` or `src/core/`, which this story may not do.
- CI runs `npm run harness` as its own step, after the existing unit-test step and before the
  build step, with no secret referenced and no network beyond what `npm ci` already does (AC 3,
  AC 4) — consistent with every other step in `.github/workflows/ci.yml`.

**Never:**
- Do not touch `fixture/tasks.json`, `tests/unit/fixture.test.ts`,
  `tests/unit/fixture-placement.test.ts`, or any `src/core/` module. AC 5's anti-drift guard (the
  Fixture may not drop below 10 entries or lose its five named hard cases) is **already** enforced
  by Story 4.1's `tests/unit/fixture.test.ts`, which runs on every `npm test` and in CI's existing
  unit-test step — this story adds no new assertion for it, only confirms the existing one still
  covers exactly those five cases.
- Do not rename or renumber the existing five CI steps; add the harness step as a new one.
- Do not add a separate markdown "results" document for the floor — `harness/run.ts` is where AC 1
  says it is committed, and the spine's capability map names only `harness/run.ts`,
  `fixture/tasks.json` and CI for SM-1, never a fourth location.

</intent-contract>

## Code Map

- `harness/run.ts:70-174` -- existing report/print machinery (`FieldReport`, `makeReport`,
  `record`, `printReport`, the four report objects, the final `console.log` loop) -- extended, not
  replaced: add the floor table, `meetsFloor`, and the exit-code gate after the existing print
  calls.
- `.github/workflows/ci.yml:64-65` (`Check 3 — unit tests`) and the Epic-4 forward-reference
  comment at lines 98-100 -- insert the new `npm run harness` step after `Check 3`, before
  `Build`; remove/resolve the forward-reference comment since this story is what it was pointing
  at; update the top comment's "These five are what `main` is held to" to six.
- `tests/unit/fixture.test.ts` -- read-only reference (Story 4.1) -- confirms the five anti-drift
  cases AC 5 names are already asserted there; no change needed.
- `tests/unit/harness.test.ts` -- existing assertions this story must not break (the `13/13
  (100.0%)` lines and the absence of `Failed:` on the real Fixture) -- new assertions for the
  floor/gate logic are added here, in the same style as the existing "comparison logic, directly"
  block.

## Tasks & Acceptance

**Execution:**
- `harness/run.ts` -- add a `FLOORS` table (one entry per field: `Tags`/`Priority`/`Due
  date`/`Smart List placement`, each `floor: 100`, with a one-sentence justification tied to the
  first run's actual `13/13` result and to each field's deterministic nature, not to a researched
  target) and an exported `meetsFloor(percent: number, floor: number): boolean`; after printing
  each field's report, compare its percentage against its floor, print a breach line when it is
  not met, and set `process.exitCode = 1` if any field breached -- AC 1, AC 2, AC 6.
- `.github/workflows/ci.yml` -- add `Check 3b — Rule Engine accuracy floor (FR-20, SM-1)` running
  `npm run harness`, directly after `Check 3 — unit tests`; update the top comment's step count and
  remove the now-resolved Epic-4 forward reference -- AC 3, AC 4.
- `tests/unit/harness.test.ts` -- add: a static check that `FLOORS`/the justification strings
  exist and contain no phrase suggesting a researched target (e.g. no occurrence of "target" as a
  floor's own justification text); a direct unit test of `meetsFloor` with a synthetic passing and
  a synthetic failing percentage; and confirm the existing `13/13`/no-`Failed:` assertions still
  hold with no breach line present -- AC 1, AC 2, AC 6.

**Acceptance Criteria:**
- Given the first harness run, when it completes, then its per-field numbers are committed as the
  baseline in `harness/run.ts`, together with a written minimum per field and one sentence of
  justification per number.
- Given a later run, when any field drops below its committed minimum, then the harness command
  exits non-zero (proven here by a direct unit test of the pure `meetsFloor` function, since
  forcing the real Fixture below its floor is out of this story's scope).
- Given CI, when it runs on push, then it runs the FR-20 harness as a step and fails the build on
  that non-zero exit.
- Given CI, when it runs the harness, then it does so with no API Key and no network.
- Given the Fixture, when it is reviewed for drift protection, then it still may not drop below 10
  entries or lose any of its five named hard cases — already enforced by Story 4.1's
  `tests/unit/fixture.test.ts`, confirmed still true, no new assertion added.
- Given the floor, when it is recorded, then no number in it is described as a target drawn from
  research, and `Summary`'s line stays separate from the gate.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 4 findings — high 0, medium 1, low 2, false 0, maybe-false 0
- findings:
  - `[low]` `[patch]` `.github/workflows/ci.yml`'s two inline comments ("...keeps these checks at five" near Check 2; "...keeps the gate's five named checks at five" near Check 5) were left saying "five" after adding a sixth named check — only the top-of-file comment was updated. Action: both now say "six".
  - `[low]` `[patch]` The job's display `name: typecheck · lint · unit · e2e · bundle` (`ci.yml:33`) didn't mention the new accuracy-floor check. Action: now `typecheck · lint · unit · harness · e2e · bundle`.
  - `[medium]` `[patch]` `checkFloor` silently no-opped when its `field` argument didn't match any `FLOORS` entry (a typo or future rename would silently disable the gate for that field forever, with zero test coverage since `checkFloor` wasn't exported) — and because it was unexported, the breach-printing/exit-code path had no direct test at all, only the always-100% CLI run. Action: exported `checkFloor`; it now throws on an unmatched field instead of silently returning; added direct unit tests for (a) the throw on an unknown field and (b) a synthetic breach actually printing `Breach:` and setting `process.exitCode = 1` (restored afterward so it doesn't leak into the rest of the suite).
  - `[low]` `[patch]` Grouped with the above — the breach path (`Breach:` line, `process.exitCode`) was previously unexercised by any test; closed by the same patch's new direct tests.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npx vitest run tests/unit/harness.test.ts` -- expected: all passing, including the new floor
  assertions, with the existing `13/13 (100.0%)` lines and no `Failed:`/breach output.
- `npm run harness` -- expected: unchanged output (all four fields at `100%`, meeting their
  floors), exit code `0`.
- `npm run lint` -- expected: no new lint errors.
- `npm test` -- expected: full suite still passes.
- Manual read of `.github/workflows/ci.yml` -- confirm the new step runs after unit tests, before
  build, references no secret, and the top comment's step count is accurate.

## Auto Run Result

Status: done

**Summary:** Committed Story 4.2's first-run numbers (`100%` on all four fields) as the floor in
`harness/run.ts`'s `FLOORS` table, with a justification per field tied to that actual result and
each field's deterministic nature. Added the pure, exported `meetsFloor`/`checkFloor`, which prints
a `Breach:` line and sets `process.exitCode = 1` when a field drops below its floor, and throws on
an unmatched field name rather than silently no-opping. Added a `Check 3b` CI step running
`npm run harness` after the unit-test step.

**Files changed:**
- `harness/run.ts` -- added `FLOORS`, `meetsFloor`, `checkFloor` (exported, throws on unmatched
  field); wired after each field's existing `printReport` call.
- `.github/workflows/ci.yml` -- added `Check 3b — Rule Engine accuracy floor (FR-20, SM-1)`;
  updated the top comment and both inline "five checks" comments to six; updated the job's
  display name to include `harness`.
- `tests/unit/harness.test.ts` -- added static `FLOORS` assertions, direct `meetsFloor` tests, and
  direct `checkFloor` tests (throw on unmatched field; a synthetic breach prints `Breach:` and sets
  `process.exitCode`, restored afterward).

**Review findings breakdown:**
- Patched (4; 1 medium, 3 low): `checkFloor`'s silent no-op on an unmatched field (now throws, and
  is now directly testable); the breach path having no test at all (closed by the same patch); and
  two stale "five checks" artifacts in `ci.yml` (two inline comments, the job display name) left
  behind when the top comment alone was updated to six.
- Rejected: none.

**Follow-up review recommendation:** false -- only one `medium` finding was patched, below the
two-or-more-medium threshold, and nothing `high` was patched.

**Verification performed:** `npm run typecheck` (clean), `npm run harness` (unchanged output, all
four fields at 100%, exit 0), `npm run lint` (clean), `npm test` (full suite, 446/446 passing, up
from 444 before the patch), manual read of `.github/workflows/ci.yml` confirming the new step's
placement and that "five"/"six" wording is now consistent throughout the file.

**Residual risks:** None blocking. Epic 4 is now complete (Stories 4.1-4.4): the Fixture is
committed, the harness reports and gates accuracy, Smart List placement is asserted per entry, and
CI fails the build below the committed floor.
