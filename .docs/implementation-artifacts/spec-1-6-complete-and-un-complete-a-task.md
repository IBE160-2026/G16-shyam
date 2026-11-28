---
title: 'Story 1.6 — Complete and un-complete a Task'
type: 'feature'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: ['{project-root}/.docs/implementation-artifacts/epic-1-context.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing in the app can finish a Task. The record's checkbox has been a drawn glyph
since Story 1.2 — deliberately dead, because a native control that does nothing lies about being
operable — so `completedAt` has readers (`isCompleted`, `isArchived`, Task detail's `COMPLETED`
row) and no writer. A list you cannot tick off is a list that only grows.

**Approach:** The drawn glyph becomes a real `input type="checkbox"` on the record, toggling through
two new named store actions that stamp or clear `completedAt`. No new surface, no new route, no
engine, no reordering.

## Decisions

**Completion is one act on one control: the record's checkbox.** AC 1 and AC 3 are both reachable
from it — ticking completes, unticking un-completes — and `m6`'s three Task-detail controls are
Epic 2's course controls, not these. Task detail's `COMPLETED` row therefore stays read-only and
simply starts showing a date it could never show before.

**The completion date rides in the action, never read inside the reducer.** `core/` reads no clock
(AD-1) and the store is not allowed one either; the provider already receives `today` from the
Clock port through `useToday`, so the hook stamps it and the reducer merges it. That is also what
keeps the reducer idempotent under `StrictMode` — two invocations of one action write identical
bytes, which a `Date.now()` inside the reducer would not.

**A completed Task keeps its place in the list, struck through.** AC 4 keeps it present for the
whole retention window, so Epic 1 renders a state no approved Today frame draws. `d6-archive.svg`
is the one frame that draws a completed record, and UX-DR2 has Archive reuse this component, so its
treatment is the treatment — **decided 2026-11-28**: a ticked box **and** the sentence in
`ink-secondary` with a line-through, both now rather than deferred to Epic 3. Order does not move:
newest-first is a capture order, not a modified order, exactly as in Story 1.5.

**Completion is not deletion and must not be reachable as it.** The checkbox writes one date field
and nothing else; Story 1.7 owns the only destructive act.

## Boundaries & Constraints

**Always:**
- Two new named actions on the store, one per act, each merging `completedAt` for one Task by id.
  The store stays the only writer (AD-6); no component writes storage.
- Completing stamps the reference date the rest of the app is computed against; un-completing
  writes `null`. Only `completedAt` moves — never a `completed` boolean, never an `archived` flag
  (AC 2, AD-7), and no other field of the Task changes.
- `completedAt` is a `LocalDate` — a day, no time of day (AC 6, AD-2).
- The checkbox is a native `input type="checkbox"`, reflecting `completedAt !== null`, focusable
  with a visible `outline` focus ring from the ink token, and its own box at least 24x24 CSS px
  (AD-17). The drawn 12x12 glyph geometry UX-DR6 specifies does not change.
- The checkbox sits above the row-sized `[data-slot="open"]` overlay and outside it — a control
  inside a link is invalid HTML and the overlay would otherwise swallow the tap.
- A completed record draws the tick **and** sets its sentence in `ink-secondary` with a
  line-through, as `d6-archive.svg` draws it. The strike is a second rendering of a state the
  checkbox already announces, never the only one (UX-DR20).
- Completing and un-completing happen in place: no navigation, no reload, no scroll (AC 1).
- Every display string comes from `src/ui/labels.ts` (AD-9), the checkbox's accessible name
  included.
- `src/ui/components/Record.tsx` is on `CAPTURE_PATH` (`tests/unit/store.test.ts:404`), as is
  `src/app/store.tsx`: no `async`, no `await`, no `Promise`, no timer may appear in either.
- `src/core/**` stays pure and unchanged: `isCompleted` and `isArchived` already exist and are
  already tested against fixed reference dates, which is AC 5 (`tests/unit/selectors.test.ts`).

**Never:**
- No writing `completedAt` through `task/field-edited` — `EditableField` excludes it deliberately
  and that exclusion stands.
- No delete, no archive sweep, no retention control: Story 1.7 and Epic 3 own them.
- No confirmation, no toast, no undo, no "saved" message. Completion is reversible by unticking it,
  which is the whole of the recovery (UX-DR21, UX-DR22).
- No Suggestion Engine, no network, no re-proposal on completion (FR-3, AD-15).
- No reordering, no banding, no removal from the list, and no first-run surface when the last
  uncompleted Task is ticked — Today filters on `isArchived` alone and that does not change.
- No new design token, no purple, and no colour carrying the completed state on its own (UX-DR20).
- No completion control on Task detail, and no change to `CompletedDate` or the `COMPLETED` row.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Tick a record | uncompleted Task | `completedAt` = the app's reference date; box ticked; no navigation | N/A |
| Untick a record | completed Task | `completedAt` = `null`; box unticked; Task ordinary again | N/A |
| Tick, then reload | any Task | the completion survives; the box is still ticked | N/A |
| Untick, then reload | completed Task | it is still un-completed | N/A |
| Tick | Task with every other field set | only `completedAt` differs in the document | N/A |
| Tick one of several | 3 records | the other two are untouched, byte for byte | N/A |
| Completed record | `completedAt` set | tick drawn; sentence struck through in `ink-secondary`; state announced | N/A |
| Completed record's place | 3 records, middle ticked | order unchanged, still newest-first | N/A |
| Completed, open detail | ticked record | `COMPLETED` shows that date in prose, not `Not completed` | N/A |
| Completed, still listed | ticked record | still in Today's list and still counted `ON FILE` (AC 4) | N/A |
| Tick the only Task | 1 record | the list keeps the record; first run does not return | N/A |
| Archived Task | seeded 31 days completed | absent from the list, as before — unchanged by this story | N/A |
| Keyboard only | Tab to the box, press Space | it toggles, the ring is visible, detail does not open | N/A |
| Tick | any | no network request of any kind | N/A |
| Today, both widths | 360 / 1280 px | `axe-core` clean, every target >= 24 px, no horizontal scroll | N/A |

## Acceptance Criteria

The six acceptance criteria, from `epics.md`:

1. **Given** a record **When** I tap its checkbox **Then** the Task completes in place without
   navigating (FR-5, UX-DR6).
2. **Given** a completed Task **When** it is stored **Then** only `completedAt` is persisted, as a
   `LocalDate` — never a `completed` boolean and never an `archived` flag (AD-7).
3. **Given** a completed Task **When** I un-complete it **Then** `completedAt` clears and the Task
   returns to its ordinary state (FR-5).
4. **Given** a completed Task **When** the default view renders **Then** it is still retrievable and
   present until it is archived (FR-2, FR-5).
5. **Given** `isCompleted` and `isArchived` **When** they are tested **Then** the tests inject a
   fixed reference date through the Clock port rather than reading the system clock (NFR-10, AD-2).
6. **Given** completion **When** it is recorded **Then** it carries a day and no time of day (AD-2,
   accepted consequence).

</frozen-after-approval>

## Code Map

**Reuse as-is — do not change:**
- `src/core/task.ts` — `Task.completedAt`, `validateTask` (rebuilds field by field, so a stray
  `completed` boolean cannot survive a round trip). No domain change in this story.
- `src/core/selectors.ts` — `isCompleted`, `isArchived`. Both exist, both are pure, both take
  `today` as an argument. Story 1.6 gives them their first behavioural writer and changes neither.
- `src/ui/task-detail/TaskDetail.tsx:382` and `CompletedDate` at `:554` — the `COMPLETED` row and
  its prose formatter already render a date. They start being reachable; they do not move.
- `src/app/use-today.ts` and `src/main.tsx` — `today` already flows from the Clock port into
  `StoreProvider` as a live prop. The completion hook reads it there; nothing new is wired.
- `tests/e2e/helpers.ts` — `seed`, `taskDocument`, `fixtureTask`, `completedDocument`,
  `storedItems`, `accessibilityViolations`, `expectTargetFloor`, `localDaysAgo` and
  `expectNoHorizontalScroll` all exist. No new helper should be needed.

**Changed by this story:**
- `src/app/store.tsx` — add the two actions to `Action`, their reducer cases, and the dispatching
  hook. `EditableField` (`:60`) already excludes `completedAt` with a comment naming this story;
  leave that exclusion and its comment intact. `createPersistingReducer` (`:150`) persists whenever
  `next.tasks !== state.tasks`, so persistence needs no change; return identical state for an id no
  Task carries, as `task/field-edited` does.
- `src/ui/components/Record.tsx` — `CheckboxGlyph` (`:56`) becomes a real control. The file's doc
  comment already states what this story must do and what it must not disturb (the overlay anchor,
  the 46 px pitch, the empty triangle slot) — update it rather than leaving it describing a dead
  glyph.
- `src/ui/labels.ts` — the checkbox's accessible name, in the existing `record` block.
- `tests/unit/store.test.ts` — reducer cases for both actions. **Two existing gates live here:**
  `CAPTURE_PATH` at `:404` (already lists both changed `src` files) and the `src/`-wide sweeps at
  `:258` and `:270` for a second storage writer.
- `tests/e2e/capture.spec.ts` — **two tests assert the checkbox is dead and must be re-pointed**:
  `:722` (`records.locator('input, button, [tabindex]')` expects 0) and `:796`
  (`renders exactly one real control, and no dead ones`). Both comments name Story 1.6 as the story
  that changes them. `:944` already calls `expectTargetFloor`, which sweeps `input` — so the new
  checkbox is measured by an existing gate the moment it exists.
- `tests/e2e/completion.spec.ts` — new: the matrix above, at both widths.

**Gates that fail loudly if disturbed:** `tests/unit/core-purity.test.ts`,
`tests/unit/theme-tokens.test.ts` and `scripts/check-hex.mjs` — the tick glyph must be drawn with
existing tokens, never a hex literal. `axe-core` runs un-tagged at both widths, so the checkbox
needs an accessible name; it does **not** enforce 24 px (`target-size` ships `enabled: false` in
axe-core 4.14 — Story 1.5's measured finding), which is why `expectTargetFloor` exists and must be
called on Today. Console silence is asserted on the built artifact, so the checkbox needs both
`checked` and `onChange` or React's controlled-input warning fails the gate.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/store.tsx` -- two named actions (complete, carrying the id and the reference date;
      un-complete, carrying the id), their reducer cases, and the dispatching hook that reads the
      provider's `today`; keep the file free of `async`/`Promise`/timers -- AC 1, AC 2, AC 3, AC 6,
      AD-6
- [x] `src/ui/labels.ts` -- the checkbox's accessible name, in the existing `record` idiom -- AD-9
- [x] `src/ui/components/Record.tsx` -- the glyph becomes a native checkbox at a >= 24 px target,
      above and outside the open overlay, reflecting and toggling `completedAt`; the completed
      sentence struck through in `ink-secondary`; the doc comment brought up to date -- AC 1, AC 3,
      AD-17
- [x] `tests/unit/store.test.ts` -- both actions: `completedAt` moves and nothing else does, on the
      one Task named; the date comes from the action; identical state for an unknown id; the write
      goes through the reducer -- AC 1, AC 2, AC 3, NFR-10
- [x] `tests/e2e/capture.spec.ts` -- re-point the two dead-checkbox assertions at the live control,
      keeping what they really guard (the pill is not a control; the overlay is not nested) -- AD-17
- [x] `tests/e2e/completion.spec.ts` -- every matrix row at both widths, including reload survival,
      keyboard toggling, the untouched neighbours, order, the `COMPLETED` row, no network,
      `expectTargetFloor` and `axe-core` clean -- AC 1, AC 2, AC 3, AC 4

**Acceptance Criteria:** the six above, verbatim from `epics.md`.

## Implementation Notes

**Three reducer cases became one merge.** `task/field-edited` already did exactly
what both completion actions needed — merge a patch into the Task *as it is now*,
by id, and return the identical state object for an id no Task carries. Rather
than write that loop a second and a third time, it is now a module-private
`mergeOneTask(state, id, patch)` in `src/app/store.tsx`, and the three cases are
one line each. The reasoning that was inside the old case moved to the helper's
doc comment, unchanged; the helper takes `Partial<Task>`, which admits `id`, and
the comment says why that looseness is contained (three call sites, none of which
can pass one — `FieldEdit` excludes it by construction and the completion actions
spell `completedAt` literally).

**Two actions, not one with a nullable date.** `task/completed` carries the id and
the reference date; `task/un-completed` carries the id alone, because there is no
date to write. Completing and un-completing are different acts, and a reducer log
that says which one happened is a log you can read.

**The checkbox is two elements.** `[data-slot="checkbox"]` is still the 12x12
drawn box UX-DR6 specifies, with the border and the `surface` fill it always had
— the Story 1.2 anatomy assertion in `capture.spec.ts` measures it and still
passes untouched. Inside it: the `aria-hidden` tick as an inline `<svg>` on
`d6`'s path (`currentColor` off `text-ink`, so the hex scanner has nothing to
find), and the `input` itself, `appearance-none`, 24x24, positioned
`left-[-7px] top-[-4px]` from the box's padding origin. That lands it at the
row's own top 24 px, spanning -6..18 px horizontally: 6 px into the 14 px page
gutter, which is empty, and stopping 4 px short of the sentence, which starts at
22 px. So it covers no word, reaches no neighbouring row, and leaves the open
overlay reachable everywhere else. The input is the **last** child so it paints
above the opaque box — otherwise the 12 px box would clip its focus ring.

**The sentence's strike is two classes and a `data-completed` hook**, swapped for
`text-ink`: `text-ink-secondary line-through`, as `d6-archive.svg` draws it. The
hook is what the e2e spec reads, so the assertion does not depend on a class
name.

**The e2e spec asserts self-consistency rather than a date.** The built artifact
reads the real clock, so the stored `completedAt` is read back out of storage and
then checked three ways: it matches `^\d{4}-\d{2}-\d{2}$` (AC 6), Today's
`REFERENCE DATE` line is `formatFullDate` of that same value, and Task detail's
`COMPLETED` row renders it in prose with `datetime` equal to it. No test computes
today (NFR-10). The reload rows capture their Task rather than seeding it, because
`seed`'s init script re-runs on navigation and would restore the seeded bytes.

**Keyboard focus is reached by pressing Tab, not by `focus()`.** `:focus-visible`
is what paints the ring, so the spec focuses the capture field and then presses
Tab until the box is the active element — which also proves it is in the tab
order. `Space` toggles; `Enter` does nothing and does not navigate, which is the
mechanical proof that the input is outside the row overlay rather than nested in
it.

**Two stale claims in prose were corrected rather than left standing:**
`labels.record.noDueDateSpoken`'s comment said "nothing in the record is
focusable", and `tests/unit/store.test.ts`'s first case said the store has "one
action, because this story can do one thing". Both now name the four actions and
the record's two controls.

## Spec Change Log

## Review Triage Log

**Focused self-review, 2026-11-28 (no subagent).** The full diff read against the spec, plus four
claims probed rather than assumed. Two findings, both fixed in this story; one routed out.

- **Fixed — stale reducer comment.** `reduce`'s `default` branch said the union "has one member"
  and would have "five". It has four. The comment is the thing that explains why an unreachable
  branch exists, so it now states the invariant (every member has a case) rather than a count.
- **Fixed — `deferred-work.md` entry targeting 1.6.** "The 46 px record row carries two actions but
  has no defined split into two pointer targets of at least 24 px" is the finding this story
  existed to settle. Marked `RESOLVED 2026-11-28` with a `resolution:` line, following the
  precedent set twice on 2026-11-26: no document change was needed, because AD-17 and UX-DR6 are
  satisfiable together once the target is layered over the glyph instead of sized to it.
- **Routed out — the checkbox's accessible name.** It is `Completed` on every record, so a screen
  reader user tabbing the list does not hear which Task the box belongs to; the sentence names the
  link beside it, not the box. Borrowing the sentence with `aria-labelledby`, as the overlay does,
  would contradict this spec's frozen Always list ("Every display string comes from
  `src/ui/labels.ts` (AD-9), the checkbox's accessible name included"), so it needs
  `bmad-correct-course` rather than a patch here. Recorded in `.logs/shyam-chandra-k-c/issues.md`.
- **Verified, no change.** AC 5 holds untouched — `tests/unit/selectors.test.ts` drives both
  predicates off a literal `TODAY` and a `RETENTION` constant, never a system clock. The 24 px
  target was measured inside its row at both widths. An unparseable seeded `completedAt` still
  reads as completed, not archived, and renders raw, which is pre-existing and unwidened.

## Design Notes

**Why a native checkbox now, when Story 1.2 argued for a drawn glyph.** The argument was never
against the control — it was against an *inoperable* one. `Record.tsx`'s comment says so directly,
and says this story raises it above the overlay. Nothing in that comment has to be reversed, only
completed.

**How 12 px of drawing gets a 24 px target.** AD-17 measures the control's own box and denies the
spacing exception to stacked rows, so the `input` itself must be at least 24x24 — but UX-DR6 draws a
12 px box inside a 46 px pitch. So the drawn 12 px box stays in flow and the `input` is positioned
over it, sized 24x24 and anchored inside the row rather than centred on the glyph: centring would
hang 6 px into the record above and let one row's checkbox cover its neighbour's open overlay. With
`appearance-none` the input draws nothing itself; the visible box and its tick are an `aria-hidden`
sibling driven by the input's checked state, which is how the tick stays a token-coloured mark
rather than a hex-literal background image.

**The tick, as `d6` draws it:** a 12x12 `surface` box with one `ink-secondary` hairline, and the
tick in `ink` at a square cap — path `M2.6 6 l2.64 2.88 l5.28 -5.76` inside that box.

**Why the e2e test must not compute today's date.** The built artifact reads the real clock, and a
test deriving the expected date would be reading a second clock (NFR-10). Assert self-consistency
instead: the date in Task detail's `COMPLETED` row is the same date Today's `REFERENCE DATE` line
shows, and the stored `completedAt` is a well-formed `LocalDate`. `localDaysAgo` stays the tool for
*seeded* ages, where the retention boundary is what is under test.

## Verification

**Run 2026-11-28, all green:** `npm run typecheck` exit 0; `npm run lint` exit 0
(eslint and the hex scanner); `npm test` 299 tests in 14 files, 12 of them new;
`npm run build` clean; `npx playwright test` 217 passed, including the 32 new
`completion.spec.ts` cases at 360 px and 1280 px (`expectTargetFloor` clean with
the checkbox live, `axe-core` clean, no console output on the built artifact);
`node scripts/check-bundle-key.mjs dist` exit 0.

**Commands:**
- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0, eslint and the hex scanner
- `npm test` -- expected: the new store cases pass alongside the existing suites
- `npm run build && npm run test:e2e` -- expected: every matrix row passes at 360 px and 1280 px;
  `expectTargetFloor` clean on Today with the checkbox live; `axe-core` clean; no console output on
  the built artifact
- `node scripts/check-bundle-key.mjs dist` -- expected: exit 0

**Manual checks:**
- Tick a record: the box fills, the list does not move, nothing navigates.
- Reload: it is still ticked. Untick, reload: it is still unticked.
- Tab to the checkbox: the ring is visible; Space toggles; Enter does not open Task detail.
- Open the ticked Task: `COMPLETED` reads today's date in prose, not `Not completed`.
