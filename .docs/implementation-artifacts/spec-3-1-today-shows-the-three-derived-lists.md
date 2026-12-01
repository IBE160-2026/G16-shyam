---
title: 'Story 3.1: Today shows the three derived lists'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true
context: []
warnings: [oversized]
deferred:
  - summary: >-
      Date/weekday-literal e2e assertions silently rot as real calendar time passes, independent of
      any feature change.
    evidence: |-
      Three capture.spec.ts assertions (a `Friday`-literal sentence, a hardcoded `2026-11-20` due
      date, a `data-due` value) assumed the real system clock stayed before 2026-11-20; by
      2026-12-01 they had silently drifted and needed fixing as part of this story even though the
      bugs predate it. No open item names this as a recurring risk class, so another date/weekday
      literal elsewhere in the e2e suite could rot the same way unnoticed.
    location: >-
      tests/e2e/capture.spec.ts (fixed instances) and the e2e suite generally
    severity: medium
baseline_revision: '6343d93c915269110316e944a38337cc49b1c2de'
---

<intent-contract>

## Intent

**Problem:** Today currently renders one flat, unbanded list of every non-archived Task (Story
1.4/1.6). FR-12/FR-13 require three populated Smart Lists — Due this week, Need Attention, High
priority — each with its own 22 px band, so a user sees what matters without building a view.

**Approach:** Add three pure predicates to `core/selectors.ts` (`isDueThisWeek`, `isPastDue`,
`isHighPriority`), build a small `Band` component, and group Today's existing task list into the
three Smart Lists (each a predicate-filtered subset, rendered in its own banded `<ul>`) plus an
unbanded remainder section holding every non-archived Task that matches none of the three — this
remainder is what keeps FR-2 ("the default view ... includes [every non-archived Task]") true and
is the existing flat list, narrowed to residual membership rather than removed. The due pill
(`Record.tsx`) gains its two remaining UX-DR12 treatments (due-week yellow, attention olive) and
the year-only-when-outside-current-year rule (AC 11), using the same reference date.

## Boundaries & Constraints

**Always:**
- Membership for all three lists, and for the pill inks, is decided by predicates in
  `core/selectors.ts`, never inlined in a component (AD-9). Labels are plain strings in
  `src/ui/labels.ts`.
- `core` takes `today: LocalDate` as an argument everywhere; nothing in `core/`, `Today.tsx` or
  `Record.tsx` reads a clock or `Date` directly (AD-1, AD-2).
- "Current week" is Monday–Sunday inclusive, defined once via the existing `startOfWeek`/
  `endOfWeek` in `core/selectors.ts` — do not reimplement it.
- The canonical label is `Need Attention` (singular, exact casing). `Needs Attention` may not
  appear anywhere.
- A list with zero members renders a band with a count of `0`, never an empty-state message
  (UX-DR22). The only empty state in the product is first run (unchanged).
- `formatHeaderDate` (`core/localdate.ts`) is not modified and keeps producing no year — the
  mobile header shares it. The year rule is new logic in `Record.tsx`'s `DuePill`, using the
  already-exported `formatFullDate` and `localDateParts`.
- No raw hex colours outside `src/ui/theme.css`; reuse the existing `due-week`/`due-week-pale`/
  `attention`/`attention-pale` tokens (already declared) for both the bands and the due pill. High
  priority's band carries no special tint (DESIGN.md: "none for the rest").
- When a Task is simultaneously past-due-and-not-completed and inside the current week (e.g. due
  last Monday, today is Wednesday of the same week), it appears in **both** the Need Attention and
  Due this week bands (independent predicates, not a partition) — but the due pill can only carry
  one ink, and `attention` (Need Attention) takes precedence over `due-week` when both predicates
  are true, since it is the more urgent state. Document this precedence inline where the ink is
  chosen.

**Never:**
- Do not remove or rename the existing `[data-today="list"]` test hook or
  `labels.today.listLabel` aria-label — `capture.spec.ts` asserts it. Keep it on the remainder
  section.
- Do not touch `Today`/`Record`'s handling of the archived filter (`isArchived`, unchanged from
  Story 1.6) or add a time-triggered sweep — Archive status stays derived on render.
- Do not add Story 3.2's Lists destination, Story 3.3's legend, or Story 3.4's Archive destination
  — out of scope here.
- Do not give `isHighPriority` a date argument; it is `task.priority === 'high'`, nothing else.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Due this week, Sunday edge | Task due the Sunday of the current week, not completed | Appears in Due this week | No error |
| Due this week, next Monday | Task due the following Monday | Does not appear in Due this week | No error |
| Need Attention | Task with a past due date, not completed | Appears in Need Attention | No error |
| Completed excluded | Completed Task with a past due date | Appears in neither due-window list | No error |
| No due date excluded | Task with `dueDate: null` | Appears in neither due-window list | No error |
| High priority live update | Task's priority is set to `high` via a punched/edited control | Appears in High priority immediately, no reload | No error |
| High priority removed on completion | A `high`-priority Task is completed | Removed from High priority immediately | No error |
| Overlap ink | Task due last Monday (this week), not completed, today is Wednesday | In both Due this week and Need Attention bands; pill ink is `attention` (olive), not `due-week` | No error |
| Pill year, in-year | Task due later this year | Pill shows no year (`FRI 20 NOV`) | No error |
| Pill year, outside this year | Task due next year or later | Pill shows the year (`FRI 20 NOV 2027`) | No error |
| Residual membership | Task with no due date and `medium`/`low` priority | Appears only in the unbanded remainder section, not in any Smart List | No error |
| Empty Smart List | No Task currently qualifies for e.g. High priority | Band renders with count `0`, no empty-state copy | No error |
| Offline cold open | App opens offline with existing Tasks in storage | All bands and the remainder render from storage; no error, spinner or empty state from the missing network | No error |

</intent-contract>

## Code Map

- `src/core/selectors.ts` -- add `isPastDue(task, today)`, `isDueThisWeek(task, today)`,
  `isHighPriority(task)` below the existing `isCompleted`/`isArchived` (lines 88–120); reuse
  `startOfWeek`/`endOfWeek` (lines 55–69) for the week bound, `dayDiff`/`task.dueDate` for past-due.
  Follow the file's existing doc-comment and null-safety style (unreadable date ⇒ `false`, mirroring
  `isArchived`'s `age === null` handling).
- `src/core/localdate.ts` -- read-only reuse: `formatHeaderDate` (line 232, unchanged),
  `formatFullDate` (line 260, unchanged), `localDateParts` (line 93, exported) for the year
  comparison in `Record.tsx`.
- `src/ports/clock.ts` -- read-only reuse: `Clock.today(): LocalDate` (line 14); no change.
- `src/ui/components/Band.tsx` -- **new file**. `Band({ label, count, tint }: BandProps)` where
  `tint: 'due-week' | 'attention' | 'none'`; renders the 22 px section header (condensed caps label
  left, live count right, 1.2 px `border-rule-strong` beneath) per DESIGN.md's `band` component spec
  (line 76, 212–214) and the colour tokens already in `src/ui/theme.css` (lines 75–78:
  `--color-due-week-pale`, `--color-attention-pale`). `tint: 'none'` renders no background tint.
- `src/ui/components/Record.tsx` -- `RecordProps` (line 234) gains `today: LocalDate`; `DuePill`
  (lines 170–196) gains a `today` param and, for the `data-due="date"` branch: (1) computes
  `data-due` as `'due-week' | 'attention' | 'date'` using the new selectors (attention takes
  precedence per the Boundaries note above) and applies `bg-due-week text-ink` /
  `bg-attention text-surface` / the existing outlined styling respectively; (2) picks
  `formatFullDate` over `formatHeaderDate` when `localDateParts(dueDate).year !== localDateParts(today).year`. `data-due="none"` branch is unchanged.
- `src/ui/today/Today.tsx` -- `Today`/`TodayWorkArea` (lines 50–121): thread `today` into each
  `Record` (line 116). Replace the single `<ul data-today="list">` with: three `Band` + `<ul>`
  sections (Due this week, Need Attention, High priority, in that order, each filtered from
  `listed` by the new selectors and keyed/rendered via the existing `Record`), followed by one more
  unbanded `<ul data-today="list" aria-label={labels.today.listLabel}>` holding every Task in
  `listed` that matches none of the three predicates — this preserves the FR-2 guarantee and the
  existing `capture.spec.ts` aria-label assertion (line 334) unchanged. Update the file's own doc
  comment (lines 14–21), which currently states "No bands ... are Epic 3," since this story is that
  epic's first.
- `src/ui/labels.ts` -- add new band-heading strings near `today` (after line 109), e.g.
  `labels.today.bands.dueThisWeek = 'Due this week'`, `.needAttention = 'Need Attention'`,
  `.highPriority = 'High priority'`. Plain strings only (AD-9); no logic.
- `tests/unit/selectors.test.ts` -- add `describe` blocks for the three new predicates, following
  the file's existing literal-reference-date convention (`TODAY`, `completedOn` helpers around
  lines 28–129); cover the Sunday/next-Monday week boundary (AC 1), the past-due-and-not-completed
  rule (AC 3), the completed/no-due-date exclusions (AC 4), and `isHighPriority`'s three priority
  values.
- `tests/e2e/today-lists.spec.ts` -- **new file**. Covers AC 1, 3, 4, 5, 6, 7, 9, 10, 11 at the
  browser level (bands are not unit-testable — `Today.tsx`/`Record.tsx` have no DOM test
  environment, same limitation as `use-today.ts` and `ErrorBoundary`, Vitest runs `environment:
  'node'`). Reuse the task-creation helpers already used by `tests/e2e/capture.spec.ts`/
  `completion.spec.ts`.
- `tests/e2e/capture.spec.ts` -- read-only check during implementation: confirm line 290's
  `'FRI 20 NOV'` pill assertion and line 334's aria-label assertion still pass unchanged (in-year
  date, unbanded-or-banded record still inside *a* list in Today's DOM either way for line 290; line
  334 targets the remainder `<ul>` specifically, which keeps the same hook).

## Tasks & Acceptance

**Execution:**
- `src/core/selectors.ts` -- add `isPastDue`, `isDueThisWeek`, `isHighPriority` -- FR-12/FR-13's
  membership rules, each a pure function of `Task` (and `today` where dated).
- `tests/unit/selectors.test.ts` -- unit-test the three new predicates against literal reference
  dates -- NFR-10, proves the past-due/this-week rules outside the Fixture.
- `src/ui/components/Band.tsx` -- new 22 px band component -- UX-DR5's shared visual, reused by all
  three lists.
- `src/ui/labels.ts` -- add the three band-heading strings -- AD-9, keeps "Need Attention" to one
  spelling.
- `src/ui/components/Record.tsx` -- thread `today`, extend `DuePill` with the two remaining window
  inks and the year rule -- completes UX-DR12's four pill states and implements AC 11.
- `src/ui/today/Today.tsx` -- group `listed` into the three bands plus the unbanded remainder,
  passing `today` to every `Record` -- AC 1, 3, 4, 5, 6, 7, 9, 10; preserves FR-2 and the existing
  `data-today="list"` hook.
- `tests/e2e/today-lists.spec.ts` -- new e2e coverage for band membership, counts, zero-state,
  offline cold open, the overlap-ink precedence case, and the pill year rule.

**Acceptance Criteria:** (verbatim from `epics.md`, Story 3.1 — all 11 apply; see that file for the
authoritative text.)
- AC 1–2: Due this week membership and the Monday–Sunday week definition, shared with FR-23.
- AC 3–4: Need Attention membership; completed and no-due-date Tasks excluded from both due-window
  lists.
- AC 5: High priority membership, updating immediately on set/complete.
- AC 6–7: band rendering (colour, label, count, rule) and the zero-count-not-empty-state rule.
- AC 8: the three predicates are unit-tested against an injected reference date.
- AC 9: "Need Attention" is the only spelling.
- AC 10: offline cold open renders every list from storage with no network-attributable error state.
- AC 11: the due pill carries the year only outside the current year, across all four pill states,
  without changing `formatHeaderDate`.

## Design Notes

**Why an unbanded remainder section, when EXPERIENCE.md's prose says "Capture field, then the
three derived lists populated":** FR-2 (locked PRD) requires the default view to include every
non-archived Task, and no Story 3.1 AC says the flat list is removed — only that the three Smart
Lists are added and populated. Removing the flat list would make a `medium`-priority Task with no
due date (the common case, and what most of the existing ~300 e2e tests create) invisible on Today
until Story 3.2's "All tasks" view ships, which also breaks FR-2 in the interim. Keeping the
existing list as the residual/remainder — narrowed to Tasks matching none of the three predicates,
not duplicated — satisfies FR-2, keeps every existing `[data-record]`/`[data-today="list"]`
assertion passing, and treats the three bands as additive groupings rather than a replacement, the
same "additive, nothing to undo" shape already used for the due pill's two existing states
(`Record.tsx`'s own doc comment, lines 156–164).

**Overlap-ink precedence (attention over due-week):** no planning document states this tie-break
explicitly; `attention` = "past due and not completed" and `due-week` = "inside the current week"
are independent predicates and can both be true for the same Task (e.g. due last Monday, today
Wednesday of the same week). Band membership stays independent (the Task shows in both bands,
consistent with how a Task can carry multiple Tags and appear in multiple Tag lists in Story 3.2),
but the pill is one visual and needs one ink. `attention` wins as the more urgent state; this is a
narrow implementation default, not a requirement reading, and is called out here for visibility.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 13 findings — high 0, medium 3, low 7, false 3, maybe-false 0
- findings:
  - `[low]` `patch` `.docs/implementation-artifacts/sprint-status.yaml` still reads `backlog` for `3-1-...` — fixed directly (not through the implementation subagent): set to `done` once this spec reaches `done`.
  - `[false]` `reject` No `issues.md` entry tracks an outstanding code review for this story — refuted: this triage log IS that review, running in this same pass; nothing is left outstanding once it concludes.
  - `[low]` `patch` The spec's `warnings: [oversized]` flag isn't surfaced in the session log — fixed directly: mentioned in this session's own log entry.
  - `[medium]` `patch` Each new `SmartList`'s `<ul>` (`src/ui/today/Today.tsx`) carries no `aria-label`, unlike the remainder `<ul data-today="list">` which keeps one — real accessibility inconsistency on a product that holds a strict WCAG 2.2 AA floor elsewhere. Action: added `aria-label={label}` to each `SmartList`'s `<ul>`.
  - `[low]` `reject` `Band.tsx` has no heading/landmark role for screen-reader navigation-by-heading — not demonstrated broken by any axe-core run, no DESIGN.md/epics.md requirement names it, and the fix (new semantic structure) is more than a direct correction. Not worth it now that finding above gives the list itself a name.
  - `[low]` `reject` `waitForActiveWorker` in `tests/e2e/today-lists.spec.ts` duplicates `offline-install.spec.ts`'s helper instead of a shared export — deliberate per the implementer's own comment, test-only, and the fix (cross-file helper refactor) is more than a direct correction.
  - `[false]` `reject` Session log's "uncommitted on `story/3-1-...`" claim read as inconsistent with the conversation's initial git snapshot (clean `main`, no such branch) — refuted: that branch was created later in this same session, after the snapshot was taken; the log accurately describes current reality.
  - `[medium]` `defer` Three pre-existing `capture.spec.ts` assertions (Friday-literal sentence, a hardcoded due date, a `data-due` value) silently depended on the real system clock staying before 2026-11-20, and rotted independently of this story; no `issues.md` entry names "date/weekday-literal e2e tests rot as real time passes" as its own recurring-risk class. Real and pre-existing — not caused by Story 3.1, which only happened to touch nearby lines. Deferred to frontmatter.
  - `[low]` `reject` No English README/changelog documentation of Today's new banded layout — out of scope: `epics.md` assigns all README authorship to Epic 5 (Stories 5.1–5.3), and this project's established convention (see `.logs/.../issues.md`) defers README content work there, not to the story that changes the feature.
  - `[false]` `reject` `isDueThisWeek`/`isPastDue` take an unvalidated `LocalDate` string and silently return `false` for an unreadable `today` — refuted: this exactly mirrors the pre-existing `isArchived` predicate (Story 1.6, unchanged here), the codebase's established AD-1/AD-2 "total function, never throws" convention, not a new or inconsistent pattern.
  - `[medium]` `patch` `Record.tsx`'s `sentenceId` (`sentence-${encodeURIComponent(task.id)}`) has no per-rendering-context discriminator, so a Task that is both past-due-and-not-completed and inside the current week — the overlap case this story's own AC/test introduces — renders as two `<Record>` instances sharing one `id`/`aria-labelledby` target, an invalid duplicate DOM id that breaks `aria-labelledby` resolution for one of the two. Verified by reading `Record.tsx:264-272` against the overlap test's own assertion that two `[data-record]`s exist for one `task.id`. Action: `sentenceId` now incorporates the rendering list's identity so the two instances no longer collide.
  - `[low]` `patch` `deferred-work.md`'s two entries describing the due pill's missing window inks and year rule as open (lines ~49-50, ~82-83) are now resolved by this story but not marked so — fixed directly: both annotated `RESOLVED 2026-12-01 — Story 3.1`.
  - `[low]` `reject` The spec's own Code Map describes the `capture.spec.ts` change as a "read-only check ... unchanged," but the diff modifies three of its assertions — real, but its only fix is editing this build's spec, which is rejected by rule.

## Auto Run Result

**Summary:** Today now groups its non-archived Tasks into three Smart List bands (Due this week,
Need Attention, High priority) plus an unbanded remainder for every Task matching none of them —
the remainder is additive and keeps FR-2's "default view includes every non-archived Task"
guarantee intact. The due pill gained its two remaining UX-DR12 treatments (`due-week` yellow,
`attention` olive, with `attention` taking precedence on overlap) and the year-only-when-outside-
current-year rule (AC 11).

**Files changed:**
- `src/core/selectors.ts` — added `isPastDue`, `isDueThisWeek`, `isHighPriority`.
- `src/ui/components/Band.tsx` — new 22 px Smart List band component.
- `src/ui/components/Record.tsx` — `DuePill` gained the two remaining window inks, the year rule,
  and (post-review) a `listContext` prop folded into `sentenceId` for DOM-id uniqueness.
- `src/ui/today/Today.tsx` — groups `listed` into three `SmartList` sections plus the remainder;
  (post-review) each `SmartList`'s `<ul>` carries its own `aria-label`.
- `src/ui/labels.ts` — added `labels.today.bands.{dueThisWeek,needAttention,highPriority}`.
- `tests/unit/selectors.test.ts` — unit coverage for the three new predicates.
- `tests/e2e/today-lists.spec.ts` (new) — tests covering AC 1, 3, 4, 5, 6, 7, 9, 10, 11 and the
  overlap/aria-label fixes from review.
- `tests/e2e/capture.spec.ts` — fixed three assertions made stale by the real clock passing
  2026-11-20, independent of this story's own change.
- `.docs/implementation-artifacts/deferred-work.md` — marked two now-closed entries resolved.
- `.docs/implementation-artifacts/sprint-status.yaml` — `3-1-...` and `epic-3` updated.

**Review findings breakdown** (13 findings, 4 review layers — see Review Triage Log above):
- Patched (4): SmartList `<ul>` missing `aria-label` (medium); `Record.tsx`'s `sentenceId` collision
  in the overlap case (medium); `sprint-status.yaml` left stale (low, fixed directly); the oversized-
  spec warning not surfaced in the session log (low, fixed directly in the session log).
- Patched, doc-only (1): `deferred-work.md`'s two now-closed entries marked resolved (low).
- Deferred (1): pre-existing date/weekday-literal e2e fragility as a recurring-risk class (medium,
  not caused by this story) — recorded in frontmatter `deferred`.
- Rejected (7): no outstanding-code-review issue (false); `Band.tsx` lacking heading/landmark
  semantics (low); duplicated `waitForActiveWorker` helper (low); session-log/git-snapshot
  "inconsistency" (false); no English README documentation of the layout change (low, out of
  scope — Epic 5 owns README); unvalidated `LocalDate`/silent-false on an unreadable `today`
  (false — matches the pre-existing `isArchived` convention); the spec's own Code Map inaccurately
  calling the `capture.spec.ts` touch "read-only" (low, rejected by rule).

**Follow-up review recommendation:** `true`. Two `medium`-severity findings were patched this pass
(the `SmartList` `aria-label` gap and the `sentenceId` DOM-id collision) — the rule's "two or more
medium entries patched" threshold on a first pass. Named unverified risk: the patch fixes were
verified by the full suite (335/335 e2e, 392/392 unit) but a second pass specifically targeting the
newly-added `listContext`/`aria-label` plumbing would add confidence beyond this run's own tests.

**Verification performed:** `npm run typecheck`, `npm run lint`, `npm run test` (392/392), `npm run
build`, `npx playwright test` (335/335, both viewport projects) — run independently after the patch
pass, not only trusted from the implementation subagent's report.

**Residual risks:** none assessed as blocking. The deferred date-literal e2e fragility is the one
open item carried forward; the follow-up review recommendation above is the other.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean (includes the hex-colour scanner; new Band/pill styling must use
  existing Tailwind utilities from `theme.css` tokens only).
- `npm run test` -- expected: all unit tests pass, including the new `selectors.test.ts` cases.
- `npx playwright test` -- expected: all e2e tests pass, including the new `today-lists.spec.ts`
  and the unchanged `capture.spec.ts` assertions at lines 290 and 334.
- `npm run build` -- expected: clean production build.
