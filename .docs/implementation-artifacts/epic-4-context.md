# Epic 4 Context: Prove the engine

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

This epic replaces any claim that the Rule Engine "works" with an actual measurement. A single
command runs the Rule Engine over a committed, hand-written set of example Tasks (the Fixture) and
reports per-field accuracy — Tags, Priority, parsed due date, Smart List placement, with Summary
reported apart and never folded into the other scores — naming which entries failed rather than
only producing a score. The first run establishes the baseline and a written per-field floor; CI
then fails the build if a later run drops below that floor. This is also where Smart List
placement (previously only built, in Epic 3) gets asserted against fixed expected values instead
of just unit-tested in isolation.

## Stories

- Story 4.1: The Fixture is committed
- Story 4.2: One command reports Rule Engine accuracy
- Story 4.3: Smart List placement is asserted against the Fixture
- Story 4.4: CI fails below the committed floor

No retrospective story is listed for this epic.

## Requirements & Constraints

- The Fixture is a committed file of 10–15 example Tasks at `fixture/tasks.json`, outside test
  code, at a path the README names. Each entry carries all four expected values: Tags, Priority,
  parsed due date (with "none" as a valid, explicit expectation rather than a blank), and Smart
  List placement.
- The Fixture records a fixed reference date, Monday 2026-11-16, from which the current week runs
  2026-11-16 to 2026-11-22; `today` = 2026-11-16, `tomorrow` = 2026-11-17, `next week` = 2026-11-23.
  Every date-dependent computation in this epic (parsing, placement, the harness) uses this
  injected date, never the system clock.
- Expected values must be derivable by hand from the Rule Engine's fixed tag tables and the
  date-word vocabulary: Tags restricted to the four known tags plus `[]`, Priority restricted to
  `high`/`medium`/`low`.
- Required entry coverage: one per recognized date form (`today`, `tomorrow`, each weekday name,
  `next week`), one with no date word, one with an unrecognized phrase ("end of month"), one with
  an abbreviated weekday ("fri"), one naming "Saturday" — the last four all expecting no due date.
  "Submit assignment in IBE160 Friday" is the ordinary next-occurrence case (due 2026-11-20); a
  separate entry naming "Monday" covers resolving to the reference date itself (due 2026-11-16).
  At least one entry has no keyword match at all (expecting `[]` + `medium`); at least one has two
  recognized date words where the first wins. Entries range from easy to ambiguous.
- No Fixture entry expects "Need Attention" placement, because no date word resolves to a past
  date — that predicate is proven only by selector unit tests elsewhere, not by this Fixture.
- The harness (`npm run harness`, run via `tsx`) runs the Rule Engine over every Fixture entry with
  no API key and no network, from a clean `npm install`. It reports Tags, Priority, due date, and
  placement accuracy separately, keeps Summary's score apart and out of the others, and names which
  entries failed.
- The Fixture may never shrink below 10 entries or lose any of its named hard cases (no-match,
  reference-date weekday, two-date-word, abbreviated weekday, Saturday) — this is the anti-drift
  guard protecting the accuracy baseline from being gamed.
- The first harness run's per-field numbers become a committed baseline with a written minimum per
  field and one sentence of justification each; no such number may be described as a target drawn
  from research. A later run falling below any committed minimum makes the harness command exit
  non-zero, and CI runs that harness step on every push under the same no-key/no-network
  conditions, failing the build on that non-zero exit.
- Success metrics directly owned here: per-field correctness floor with committed numbers (the
  baseline is unknown until the first run), and the Fixture-size/hard-case anti-drift guard. Neither
  may be optimized by inflating Fixture size or difficulty for its own sake.

## Technical Decisions

- The harness imports the Rule Engine and the selectors directly from `src/core/` — never a
  duplicated copy — and is the one place in the codebase allowed to address engines by name
  (bypassing the normal suggestion-service routing deliberately, so each engine can be measured on
  its own).
- Date and time only enter through the Clock port; the harness injects the Fixture's fixed
  reference date through that same port rather than reading the system clock.
- The Fixture is a committed deliverable artifact, not test fixtures buried in test code, and its
  path must be named in the README (owned by Epic 5, but the path itself is fixed here).
- `core/tokenize.ts` (the shared whole-word, case-insensitive matcher owned by Epic 1) is what the
  Fixture's expected values and its documentation are checked against — this epic consumes it, it
  does not reimplement it.
- CI (the workflow owned by Epic 1) is extended here with the harness step and the SM-1 floor gate;
  it must still run with no API key and no network.

## Cross-Story Dependencies

- Story 4.1 (the Fixture) is a declared prerequisite of Stories 4.2, 4.3, 4.4, and later of Epic 7's
  Stories 7.1 and 7.2 — its scope is fixed by the requirements above, not left to the implementer.
- Story 4.1 itself depends on Epic 2's Rule Engine (its rules are what the expected values are
  written against) and on Epic 3's Smart List work (the placements it names).
- Story 4.2 (the harness command) additionally depends on Epic 2's Rule Engine story.
- Story 4.3 (placement assertions) additionally depends on Epic 3's selector story; it explicitly
  defers "Need Attention" and the archive retention window to those selectors' own unit tests
  rather than asserting them from the Fixture.
- Story 4.4 (the CI gate) depends on Story 4.2 producing the harness's exit-code behavior.
- This epic as a whole requires Epic 2 (the Rule Engine it measures) and Epic 3 (the selectors
  whose placement it asserts); no later epic is required for it to function. Epic 5's README later
  names the Fixture's path and harness command, and Epic 7 reuses this same Fixture and harness to
  measure the Model Engine.
