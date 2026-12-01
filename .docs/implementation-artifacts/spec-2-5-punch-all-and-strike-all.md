---
title: 'Punch all and Strike all'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '16651f85f61474d16167bd6be5d6905eb7ea8281'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - 'C:/Users/sabis/Documents/IBE160/To-Do-List/.docs/implementation-artifacts/epic-2-context.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 2.3 gives each of the three controls its own Punch/Edit/Strike, and Story 2.4 gives one step of undo — but when a Suggestion is simply right (or simply wrong) in full, the user still pays three taps.

**Approach:** Add two buttons, "Punch all" and "Strike all", rendered as plain outline controls below the three controls, visible whenever at least one control is `open`. Each is a composite: it loops the Task's currently-`open` controls and, for each, performs the exact same per-control transition `suggestion/control-punched` / `suggestion/control-struck` already perform (same helper functions, same no-op contract on a control that is not `open`) — collected into one dispatched action so the result lands in one state update and, for Punch all, one combined `lastReview` with every control's snapshot rather than only the last one's.

## Boundaries & Constraints

**Always:**
- "Punch all" / "Strike all" act only on controls currently `open` on the Task they are rendered beside — a control already `punched` or `struck` is left exactly as it is, identical to what pressing its own Punch/Strike would do (the existing no-op contract in `applySuggestionControl`).
- Punch all's per-control effect is byte-for-byte what `suggestion/control-punched` already does for that control (read the current proposal, write it to the Task field, mark the control `punched`, capture a snapshot) — reused via the same `applySuggestionControl`/`controlFieldValue` functions, called once per open control, not re-implemented (AC 1, AC 6, AD-15).
- Strike all's per-control effect is byte-for-byte what `suggestion/control-struck` already does — reused the same way, with no snapshot captured, matching that strike is not undoable today (AC 2, AC 6).
- Punch all produces one `lastReview` holding every control it actually punched (one snapshot per control that was `open`), so a single undo reverts all of them in one step (AC 3). If Punch all punches zero controls (none were `open`), `lastReview` is unchanged from whatever the top-of-`reduce` clear step already left it at (`null`), matching every other no-op accept.
- Both buttons use the same `ACTION_BUTTON` outline class every other action in the course panel uses, in the same row, same size, same weight — Strike all exactly as reachable as Punch all (AC 4, SM-C1, UX-DR19).
- The UI strings are exactly "Punch all" and "Strike all" (AC 5); a visually-hidden caption beside them states they are shortcuts that do nothing the three controls above cannot.
- Both buttons are rendered only while at least one control is `open` — identical to the condition the panel's own `hasOpen`/triangle logic already tests, so neither button is ever offered with nothing left to act on.

**Never:**
- No new per-control write logic — "Punch all"/"Strike all" must not introduce any Task-field-write or control-state-write path beyond what `applySuggestionControl` already provides (AC 6, AD-15, constraints checklist 1).
- No confirmation on either button (SM-C1) — same cost as a single Punch/Strike.
- No change to Story 2.3's or Story 2.4's existing per-control behavior, focus handling, or the single-control undo path.
- Strike all does not touch `lastReview` beyond the top-of-`reduce` clear every action already performs — no new undo-of-many-strikes mechanism (out of scope; AC 2/AC 6 do not ask for it).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Punch all, three open | `suggestion/all-punched` on a Task with all three controls `open` | All three fields written to their proposed values, all three controls `punched`, `lastReview` = one entry with three snapshots | N/A |
| Punch all, one already resolved | `suggestion/all-punched` with one control already `punched`/`struck`, two `open` | The already-resolved control is untouched; the two open ones punch exactly as above; `lastReview` carries only those two snapshots | N/A |
| Punch all, none open | `suggestion/all-punched` with all three controls already resolved | No-op: identical `tasks` array; `lastReview` stays `null` (already cleared at top of `reduce`) | N/A |
| Strike all, three open | `suggestion/all-struck` on a Task with all three controls `open` | All three controls become `struck`; no Task field changes; `lastReview` stays `null` | N/A |
| Strike all, none open | `suggestion/all-struck` with all three controls already resolved | No-op: identical `tasks` array | N/A |
| Undo after Punch all | `suggestion/control-undo` right after `suggestion/all-punched` | All three fields and controls revert to their pre-punch values in the one existing undo step; `lastReview` clears | N/A |
| Unknown Task id | `suggestion/all-punched` or `suggestion/all-struck` naming an id no Task carries | No-op: identical state object | N/A |

</intent-contract>

## Code Map

- `src/app/store.tsx` -- add two `Action` members: `{ type: 'suggestion/all-punched'; id: string }` and `{ type: 'suggestion/all-struck'; id: string }`. Add a private helper `applyToAllOpenControls(state, id, mode: 'punched' | 'struck')` near `applySuggestionControl` (~line 388) that: finds the Task; for each key in the existing three-control order (`tags`, `priority`, `summary` — mirror `CoursePanel.tsx`'s `CONTROLS` order, which is also `TaskSuggestion`'s own field order), reads `task.suggestion[key]`, skips it if `state !== 'open'` (the existing no-op contract), otherwise for `mode === 'punched'` captures `controlFieldValue` first and calls `applySuggestionControl(state, id, key, { fieldValue: current.value, controlValue: current.value, controlState: 'punched' })`, folding the returned state forward and pushing a `SuggestionReviewSnapshot` onto an accumulator; for `mode === 'struck'` calls `applySuggestionControl(state, id, key, { controlValue: current.value, controlState: 'struck' })` with no snapshot. After the loop, for `mode === 'punched'`, if the accumulator is non-empty, attach `lastReview: { taskId: id, snapshots: accumulator }` to the returned state (mirroring the single-control case at line ~516); for `mode === 'struck'`, return the folded state unchanged (no `lastReview` write, matching `suggestion/control-struck`'s existing case). Add two `reduce()` cases, each one line: `return applyToAllOpenControls(state, action.id, 'punched' | 'struck')`. Add `punchAllSuggestionControls`/`strikeAllSuggestionControls` callbacks (mirroring `punchSuggestionControl`/`strikeSuggestionControl`, ~line 754) dispatching the two new actions, exposed on `StoreValue` and via two new exported hooks `usePunchAllSuggestionControls()` / `useStrikeAllSuggestionControls()` (mirroring `usePunchSuggestionControl`, ~line 902).
- `src/ui/components/CoursePanel.tsx` -- import the two new hooks; compute `anyOpen = CONTROLS.some(({ key }) => suggestion[key].state === 'open')`; render a row below the `<ol>` (still inside the `data-slot="course-panel"` div), only when `anyOpen`, with two buttons sharing `ACTION_BUTTON` (`data-slot="punch-all"` / `data-slot="strike-all"`), labelled `labels.coursePanel.actions.punchAll` / `.strikeAll`, `onClick` dispatching `punchAllControls(taskId)` / `strikeAllControls(taskId)`. Add one `aria-describedby`-linked, visually-hidden `<p>` (reuse the `sr-only`-style pattern already used for `noDueDateSpoken`-type copy, or Tailwind's visually-hidden utility if already in use elsewhere in this file/codebase — check `Record.tsx`/`FirstRun.tsx` for the existing visually-hidden class before adding a new one) carrying the AC 5 microcopy, referenced by both buttons.
- `src/ui/labels.ts` -- add to `coursePanel.actions`: `punchAll: 'Punch all'`, `strikeAll: 'Strike all'`; add `coursePanel.allShortcutsHint` (or similarly named key) with the microcopy, e.g. `'A shortcut for the three controls above — it does nothing they cannot.'`.
- `tests/unit/store.test.ts` -- the I/O matrix rows above, dispatched directly against `reduce()`.
- `tests/e2e/course-panel.spec.ts` -- tap Punch all with three controls open, see all three resolve and the fields match; undo in one step, see all three revert; tap Strike all with three open, see all three struck with no field change; confirm both buttons are absent once every control is resolved; `axe-core` clean at 360 px and 1280 px (existing suite pattern).

## Tasks & Acceptance

**Execution:**
- `src/app/store.tsx` -- add the two actions, the shared `applyToAllOpenControls` helper, the two reducer cases, the two callbacks and hooks -- composes Punch all/Strike all from the existing per-control write path with no new field-write logic (AC 1, AC 2, AC 6).
- `src/ui/components/CoursePanel.tsx` -- render the two buttons and the hidden hint, gated on `anyOpen` -- AC 4, AC 5.
- `src/ui/labels.ts` -- the three new strings -- AD-9 (no literal copy in a component).
- `tests/unit/store.test.ts` -- the I/O matrix.
- `tests/e2e/course-panel.spec.ts` -- the Punch all / Strike all flows, including the one-step undo and button-absence-when-resolved case.

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.5, 6 items.)
1. Given three open controls, when I tap Punch all, then all three parts are applied in one action, identical to punching each in turn (FR-10, AD-15) — I/O matrix "Punch all, three open" + e2e.
2. Given three open controls, when I tap Strike all, then all three are dismissed, no field changes, and all three are recorded as struck (FR-10) — I/O matrix "Strike all, three open" + e2e.
3. Given I have tapped Punch all, when I undo, then all three fields return to their prior values in one step (FR-10, AD-7) — I/O matrix "Undo after Punch all" + e2e.
4. Given the two shortcuts, when they are rendered, then they are plain outline controls below the rule, never primary, and Strike all is exactly as reachable as Punch all (§13 item 19, SM-C1, UX-DR19) — `CoursePanel.tsx` shared `ACTION_BUTTON` class, same row.
5. Given the shortcuts, when they are labelled, then the UI strings are Punch all and Strike all, with microcopy naming them as shortcuts that do nothing the three controls cannot (UX-DR18, UX-DR19) -- `labels.ts` + hidden hint.
6. Given the shortcuts, when they are implemented, then they are composites of the per-control actions and add no code path those lack (AD-15, constraints checklist 1) -- `applyToAllOpenControls` reuses `applySuggestionControl`/`controlFieldValue` exclusively.

## Spec Change Log

## Review Triage Log

- **clean** — one focused reviewer pass against the full diff and spec constraints (AC 6/AD-15 reuse, combined `lastReview` ordering vs. `reduce()`'s top-of-function clear, no-op reference identity, control order, accessibility/label boundaries, interaction with unmodified Story 2.3/2.4 focus handling). No defects found; nothing deferred.

## Design Notes

**Why Punch all needs a new reducer case rather than three sequential dispatches.** `reduce()` clears `lastReview` at the top of every action except `suggestion/control-undo` (Story 2.4). Three separate `suggestion/control-punched` dispatches would each wipe the previous one's snapshot, leaving only the last control's value undoable — violating AC 3's "all three fields return... in one step." A single action that loops the open controls and builds one combined `lastReview` is the only way to satisfy both AC 1 (identical per-control effect) and AC 3 (one-step undo of all of them) at once. This is still "a composite of the per-control actions" in the sense AC 6 and AD-15 care about: it calls the identical `applySuggestionControl`/`controlFieldValue` functions Story 2.3/2.4 already wrote, once per control, and introduces no new way to write a Task field or a control's state.

**Why Strike all needs no new `lastReview` handling.** A single strike never sets `lastReview` today (Story 2.3's `suggestion/control-struck` case does not touch it) — striking is not undoable, only punching and editing are. Strike all inherits that unchanged: it is a no-op on `lastReview` beyond the clear every action already performs.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean.
- `npm run test` -- expected: all unit tests pass, including the new `store.test.ts` cases.
- `npm run test:e2e` -- expected: new/extended Playwright spec passes at 360px and 1280px, `axe-core` clean.
- `npm run build` -- expected: succeeds.
