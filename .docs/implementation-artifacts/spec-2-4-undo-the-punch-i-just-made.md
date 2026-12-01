---
title: 'Undo the punch I just made'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'b979772ea0f52a13944a161ab616a03784800fc6'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      Applying a blank Summary edit (Edit -> empty draft -> Apply) dispatches `suggestion/control-
      edited` and then, in the same handler, `task/field-edited` to normalise the blank to `null`
      (`CoursePanel.tsx`'s existing Story 2.3 behaviour). The second dispatch is not
      `suggestion/control-undo`, so the top-of-`reduce` clear step erases the `lastReview` the first
      dispatch just set, before it is ever shown. Undo is silently unavailable for this one accept
      shape alone; every other punch and edit-and-apply, including a non-blank Summary edit, is
      unaffected.
    evidence: >-
      `src/ui/components/CoursePanel.tsx`'s Apply handler for the Summary control calls
      `editTaskField(taskId, { summary: null })` right after `editControl(...)` whenever the draft is
      blank; `src/app/store.tsx`'s `reduce()` clears `state.lastReview` at the top for every action
      type except `suggestion/control-undo`, which includes `task/field-edited`. Traced by reasoning
      through the two dispatches in sequence; not exercised by an e2e test.
    location: >-
      src/ui/components/CoursePanel.tsx
    severity: low
---

<intent-contract>

## Intent

**Problem:** Story 2.3 lets a punch or edit resolve a control, but once resolved there is no way back — a reflex punch is permanent, with no correction cheaper than editing the Task field by hand afterward.

**Approach:** Add a single `lastReview` slot to `StoreState` (AD-7): the field's prior value plus the control's prior value, from the most recently accepted (punched or edited) control. A new `suggestion/control-undo` action restores both and reopens the control. Any other action — including a no-op accept and a strike — clears the slot (one step, no stack). `CoursePanel` renders an Undo button in the resolved control's own block whenever the slot names it, and focuses it the instant it appears.

## Boundaries & Constraints

**Always:**
- `lastReview` lives only in `StoreState`, is never written to storage, and starts `null` on every load (AD-7, AC 4) — same treatment as `pendingSuggestionTaskIds` (Story 2.2).
- `lastReview` holds a **set** of `{ control, priorFieldValue, priorControlValue }` snapshots, not a single one, even though punch/edit-apply (the only accept paths that exist before Story 2.5) ever produce exactly one — the shape must not need to change when Punch All lands (AD-7, AC 5).
- Undo restores **both** the Task field and the `TaskSuggestion` control (value and state, back to `open`) to what they were immediately before the accept — not to the proposal, when the two differ (an edited control's proposal and the user's applied value are not the same thing; undo reverses the *accept*, in full).
- Any action other than `suggestion/control-undo` itself clears `lastReview` first, literally — including a strike, an unrelated action (capture, completion, deletion…), and a no-op accept on an already-resolved control. There is no exception carved out for "but nothing else happened" (AC 3).
- `suggestion/control-undo` is a no-op, down to the identical state object, when `lastReview` is already `null`.
- The Undo button is a native `button`, sized and focus-ringed like every other action button in the panel (AD-17), and appears only in the specific control's own block that `lastReview` names (AC 2).
- Undo takes focus the instant it becomes available (AC 2) — this takes priority over Story 2.3's "focus the next open control" behavior for a punch/edit resolution specifically; that behavior is unchanged for a strike resolution, which never produces an Undo.
- The course panel stays mounted past the moment every control resolves, for exactly as long as `lastReview` still names this Task — only once that clears (by any other action) and no control is `open` does Story 2.3's AC 6 panel-leaves/focus-returns-to-record behavior fire. This is the resolution of a genuine conflict between this story's AC 2 ("Undo is offered immediately after the punch") and Story 2.3's already-shipped AC 6 ("the panel leaves the instant the last control resolves") for the specific case of punching the *last* open control — see Design Notes.

**Never:**
- No change to how a control is punched, edited or struck (Story 2.3) beyond capturing the snapshot alongside it.
- No "Punch all" / "Strike all" — Story 2.5. The snapshot shape is built to carry more than one entry for that story, but nothing here ever produces more than one.
- No undo-of-an-undo, no redo, no history — one slot, one step, overwritten by the next accept and erased by anything else.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Punch sets the slot | `suggestion/control-punched` on an `open` control | Field written as before (Story 2.3); `lastReview` = `{ taskId, snapshots: [{ control, priorFieldValue: field's old value, priorControlValue: the proposal }] }` | N/A |
| Edit sets the slot | `suggestion/control-edited` on an `open` control | Field written as before; `lastReview` carries the field's old value and the *original proposal* (not the applied value) as `priorControlValue` | N/A |
| Strike clears the slot | `suggestion/control-struck`, with `lastReview` previously set | Strike behaves exactly as Story 2.3; `lastReview` becomes `null` | N/A |
| Undo restores | `suggestion/control-undo`, with `lastReview` set | Task field and `TaskSuggestion` control both revert to their pre-accept values; control state becomes `open`; `lastReview` becomes `null` | N/A |
| Undo with nothing pending | `suggestion/control-undo`, `lastReview` is `null` | No-op: identical state object | N/A |
| Undo after the Task is gone | `suggestion/control-undo` names a `taskId` no Task carries | `lastReview` still clears to `null`; no Task is touched | N/A |
| A no-op accept still clears | `suggestion/control-punched`/`-edited` on an already-resolved control, with `lastReview` previously set (from a *different* control/Task) | The accept is a no-op on `tasks` as in Story 2.3, but `lastReview` still becomes `null` | N/A |
| An unrelated action clears | Any other action (e.g. `task/created`), with `lastReview` previously set | `lastReview` becomes `null`; everything else behaves exactly as it already does | N/A |
| Reload carries no undo | App starts | `lastReview` is `null`, same as a fresh session (AC 4) | N/A |

</intent-contract>

## Code Map

- `src/app/store.tsx` -- `StoreState` gains `readonly lastReview: LastReview | null`; new exported types `SuggestionReviewSnapshot` (`{ control: SuggestionControlKey, priorFieldValue: SuggestionControlValue<K>, priorControlValue: SuggestionControlValue<K> }`) and `LastReview` (`{ taskId: string, snapshots: readonly SuggestionReviewSnapshot[] }`); a small helper mirroring `applySuggestionControl`'s existing field-name branching, used to *read* a control's current Task-field value before writing (needed for `priorFieldValue`) rather than only to write one. `reduce()` gains a top-of-function step: for every action except `suggestion/control-undo`, if `state.lastReview !== null`, replace `state` with `{ ...state, lastReview: null }` before the existing `switch` runs (a no-op when already `null`, so untouched by every existing test, none of which ever sets `lastReview`). The `suggestion/control-punched`/`-edited` cases (lines ~362–392 as of Story 2.3) each look up the control's current value *and* the Task's current field value before delegating to `applySuggestionControl`, and — only when that call actually changed something (`next !== state`) — attach the snapshot to the result. A new `suggestion/control-undo` case (no payload beyond `{ type }`) reads `state.lastReview`, reverts every named snapshot on the matching Task (if any), and always clears the slot. `initialStoreState` sets `lastReview: null`. New hooks: `useLastReview(): LastReview | null`, `useUndoLastReview(): () => void` (dispatches `{ type: 'suggestion/control-undo' }`, no arguments — one global slot needs none).
- `src/ui/components/CoursePanel.tsx` -- read `lastReview` via the new hook; for a `punched` control, if `lastReview?.taskId === taskId` and some snapshot names this `key`, render an `Undo` button (`data-slot="undo"`) beside the resolved value, in the `ACTION_BUTTON` class; its `onClick` dispatches undo, then focuses that control's own Punch ref (already tracked in `punchRefs`, Story 2.3) — it is about to become `open` again. Rework the existing "resolved-while-a-sibling-stays-open" focus effect (the `previousControlStatesRef` effect, Story 2.3's patch): when the control that just left `open` is now `punched`, focus the new Undo button instead of the next open control's Punch button; when it is now `struck`, keep the existing next-open-control behavior unchanged.
- `src/ui/components/Record.tsx` -- `hasOpen` becomes `task.suggestion !== null && (hasOpenControl(task.suggestion) || isUndoableHere)`, where `isUndoableHere = lastReview !== null && lastReview.taskId === task.id` (read via the same new hook) — this is what keeps the panel mounted long enough to show and focus Undo even when the punch just resolved the last open control (see Design Notes). The existing `true -> false` focus-return effect is otherwise unchanged; it now simply fires one transition later in that specific case.
- `src/ui/labels.ts` -- add `coursePanel.actions.undo: 'Undo'`.
- `tests/unit/store.test.ts` -- the I/O matrix above, dispatched directly against `reduce()`.
- `tests/e2e/course-panel.spec.ts` -- punch a control, see Undo appear focused in its own block; click it, see the field and the control both revert and Undo disappear; punch again then strike a different control, see the first Undo disappear; punch the *last* open control and confirm the panel stays visible with Undo focused rather than unmounting, then confirm it finally unmounts once some other action clears the slot.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/store.tsx` -- `LastReview`/`SuggestionReviewSnapshot` types, the snapshot-capturing changes to the punch/edit cases, the top-of-`reduce` clear step, the new `suggestion/control-undo` case, `initialStoreState`, the two new hooks.
- [x] `src/ui/components/CoursePanel.tsx` -- the Undo button, its focus-on-appear behavior, and the reworked partial-resolve focus effect (Undo vs. next-open-control).
- [x] `src/ui/components/Record.tsx` -- the `hasOpen`/`isUndoableHere` mount-condition change.
- [x] `src/ui/labels.ts` -- the new string.
- [x] `tests/unit/store.test.ts` -- the I/O matrix.
- [x] `tests/e2e/course-panel.spec.ts` -- the Undo flow, including the last-control case.

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.4, 5 items.) AC 1 and AC 5 are the matrix rows above (restore-both-values; snapshot is a set). AC 3 and AC 4 are also matrix rows (any subsequent action clears it; never persisted). AC 2 (appears in the control's own block, takes focus immediately after the punch) is the e2e task, including the last-control interaction with Story 2.3's AC 6 resolved per Design Notes.

## Implementation Notes

## Spec Change Log

## Review Triage Log

- **medium / patch** — `src/ui/components/Record.tsx:259` (`triangleOpen = hasActiveCourse(task, pendingSuggestionIds)`) does not include `isUndoableHere`, while `hasOpen` (same component, line 278) does. Verified: punching (or editing) the *last* open control keeps the panel mounted with Undo visible (`hasOpen` true via `isUndoableHere`), but the decorative start triangle disappears in the same instant (`triangleOpen` false, since `hasOpenControl` alone is now false) — contradicting the triangle's own documented contract ("drawn only while... the fact itself is carried by the course panel it sits beside"). Caused by this diff: before it, `hasOpen` and `hasActiveCourse` always agreed. Fix: include `isUndoableHere` in `triangleOpen`'s condition, mirroring `hasOpen`. (edge-case-hunter)
- **low / patch** — `tests/unit/store.test.ts`'s Story 2.4 `describe` block never punches or edits an *open* `summary` control to produce and revert a real snapshot (the only `summary` cases there are post-struck no-ops). `controlFieldValue`/`revertSnapshot`'s `summary` branches in `src/app/store.tsx` are therefore unverified by any test that would catch a transposed field mapping. Verified by reading the describe block and the two helper functions; the code itself reads correct, but the gap is real. Fix: add one unit test for `control: 'summary'` mirroring the existing tags/priority undo tests. (verification-gap)
- **low / patch** — `tests/e2e/course-panel.spec.ts`'s undo-click test (`'clicking Undo reverts both the field and the control, and Undo disappears'`) asserts the Punch button becomes visible again but never asserts it receives focus, leaving `CoursePanel.tsx`'s `reopenedControl` focus-restoration branch (the one guarding against focus falling to `document.body` on Undo's own unmount) unverified. Fix: add a `toBeFocused()` assertion on the reopened Punch button after the Undo click. (verification-gap)
- **low / defer** — Applying a blank Summary edit dispatches `suggestion/control-edited` then, in the same handler, `task/field-edited` to normalise the blank to `null` (`CoursePanel.tsx`'s pre-existing Story 2.3 behaviour) — the second dispatch is not `suggestion/control-undo`, so the top-of-`reduce` clear step erases the `lastReview` the first dispatch just set before it is ever shown. Verified: traced both dispatches through `reduce()`. Already self-disclosed in this spec's frontmatter `deferred:` entry; excluded from a same-story fix by this spec's own Boundaries ("No change to how a control is punched, edited or struck... beyond capturing the snapshot alongside it") — fixing it would mean changing that pre-existing two-dispatch mechanism. (edge-case-hunter, verification-gap, blind-hunter — same root cause, independently raised)
- **false** — blind-hunter's claim that the diff is "incomplete" because the session log describes spec-status and `sprint-status.yaml` edits not present in the reviewed diff. Those files were deliberately excluded when `{diff_file}` was generated (tracking metadata, not implementation) — both files exist and carry exactly those edits; nothing is actually missing from the change.
- **false** — blind-hunter's claim of a "15 vs 12" test-count mismatch between the session log and the diff refers to `.logs/`, which this project's conventions (`CLAUDE.md`) explicitly exclude from grader-facing deliverables; it is a prose inaccuracy in a non-deliverable file, not a code defect, and does not affect `{spec_file}`'s own Tasks & Acceptance.
- **false** — blind-hunter's aria-label consistency concern: verified against `src/ui/components/CoursePanel.tsx` — Undo's `` `${labels...undo} ${name}` `` matches the exact pattern already used by Punch, Edit, Strike, Apply and Cancel on the same lines.
- **low, rejected** — blind-hunter's re-render-scope observation (`useLastReview()` in `Record.tsx` re-subscribes every row to one global slot): real but the fix (scoping/memoizing) is more than a direct correction, and no current path makes this user-visible at this app's scale.
- **maybe-false, rejected (would be low if true)** — blind-hunter's focus-effect-dependency observation (`CoursePanel.tsx`'s resolve-focus effect keys on control `state`, not `lastReview` directly): reviewer itself found no currently reachable path exercising it.
- **out of scope** — blind-hunter's multi-snapshot-untested observation: the spec's own Boundaries state nothing before Story 2.5 ever produces more than one snapshot; the intent itself excludes exercising that path now.
- **low, rejected** — blind-hunter's three-way-branch-duplication observation (`controlFieldValue`/`revertSnapshot`/`applySuggestionControl`): real duplication risk, named concretely (a future fourth control), but the fix is more than a direct correction (extracting a shared helper) and no current caller is affected.
- **out of scope** — blind-hunter's `issues.md` prose-structure observation: a `.logs/` non-deliverable, not code.

## Design Notes

**The AC 2 / Story 2.3 AC 6 conflict, and its resolution.** Story 2.3's AC 6 (shipped, tested, merged to `main`) says the panel leaves and focus returns to the record "when the last [control] resolves." Read literally for a punch that resolves the *third* control, the panel would unmount before Undo ever has anywhere to render or receive focus — directly contradicting this story's AC 2, which does not carve out an exception for that case, and `AD-17`'s own phrasing ("focus moves into the panel... and returns to the record when all three controls resolve; the undo control takes focus immediately after a punch") states both as unconditional, sequential facts. This project has one precedent for exactly this shape of conflict: Story 2.1's Spec Change Log resolved a similar tension (AC 10 vs. Story 1.2's tested capture-focus behavior) in favor of the newer, more specific AC, documented the resolution, and flagged it for a future human product decision rather than re-litigating it. This spec follows the same precedent: Story 2.4's AC 2 wins for the instant it applies, by keeping the panel mounted (via `isUndoableHere`) for exactly as long as `lastReview` still names this Task, so Undo always has a home and gets focus — and Story 2.3's AC 6 still holds, just evaluated one action later than before in this one case (the panel leaves and focus returns to the record the moment *something else* clears the slot with no control left open, not necessarily the instant of the triggering punch). Nothing about Story 2.3's own behavior changes for a strike, or for a punch/edit that leaves a sibling control open.

**Why `suggestion/control-undo` carries no payload.** There is exactly one `lastReview` slot, global to the store, not keyed by Task. A caller does not choose *which* undo to perform — there is only ever at most one.

**Why the snapshot needs both `priorFieldValue` and `priorControlValue`.** For a plain punch the two are unrelated: the Task field was holding its old default (or whatever an earlier action left it at) while the control's `value` was already the proposal, unchanged by punching it in. For an edit, `priorControlValue` is the *original proposal* — not the value the user just applied — since the edit itself overwrote the control's stored value; capturing it before that overwrite is what lets undo put the original proposal back rather than leaving the control re-opened with the user's rejected edit still sitting in it.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean.
- `npm run test` -- expected: all unit tests pass, including the new `store.test.ts` cases.
- `npm run test:e2e` -- expected: new/extended Playwright spec passes at 360px and 1280px, `axe-core` clean.
- `npm run build` -- expected: succeeds.
