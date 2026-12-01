---
title: 'Punch, edit or strike one control'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'ada9a1315215bf8aa74207579e954a23950ebe91'
route: 'dispatch'
review_loop_iteration: 0
followup_review_recommended: true
context: []
warnings: []
deferred:
  - summary: >-
      The record's own tag patch (`Record.tsx`) always renders "NO TAG" regardless of a Task's
      actual tags, so punching/editing the Tags control changes storage but not what the record
      row shows.
    evidence: |-
      Verification Gap reviewer traced the Tags-punch path to its visible consumer and found
      `[data-slot="tag-patch"]` hardcoded to `labels.record.noTag`; `tests/e2e/course-panel.spec.ts`
      reads `localStorage` directly instead, with a comment already flagging the gap. Pre-existing
      since Story 1.5, not caused by this story.
    location: >-
      src/ui/components/Record.tsx
    severity: medium
  - summary: >-
      Controls in the course panel are not joined by the vertical purple leg and dashed leg
      DESIGN.md's Control spec names, alongside the numbered circle.
    evidence: |-
      DESIGN.md ("Control.", Visual Language section) names the connector legs as part of the
      Control component. Story 2.1 already recorded deferring this same element in its own Spec
      Change Log; this story's panel still has no connector markup. Continuation of an already
      accepted deferral, not a new gap.
    location: >-
      src/ui/components/CoursePanel.tsx
    severity: low
---

<intent-contract>

## Intent

**Problem:** A Suggestion's three controls (Tags, Priority, Summary) render as dead numbered circles (Story 2.1) — nothing lets the user act on one independently, so a Task carrying a Suggestion can never resolve and the course panel never leaves.

**Approach:** Add three reducer actions — punch, edit-and-apply, strike — each acting on exactly one control of one Task's `TaskSuggestion`. Punch and edit-and-apply write the Task field (proposed value, or the user's own) and set that control's state to `punched`; strike leaves the field untouched and sets `struck`. `CoursePanel` renders each control's current state (open: Punch/Edit/Strike buttons; punched: resolved value; struck: a struck mark) and, when editing, a standard control per field type. `Record` stops mounting the panel once every control has resolved, returning focus to the record.

## Boundaries & Constraints

**Always:**
- A control only moves from `open`; punching, editing or striking an already-`punched`/`struck` control is a no-op (defensive — no caller can currently reach this, but the reducer never assumes a caller checked).
- Punch writes only the acted-on control's Task field; the other two fields are untouched (AC 1).
- Edit's custom value is written in place of the proposed one for that field only; the control's stored `value` in `TaskSuggestion` is updated to the applied value, so the panel keeps showing what is actually in the Task (AC 2).
- Strike changes no Task field — only the control's state (AC 3).
- A struck control is never re-proposed: nothing re-derives or overwrites `TaskSuggestion` once set (AD-3, AD-15) — out of scope for this story regardless (no "Suggest again" exists yet).
- Punch, Edit and Strike are visually and structurally identical in size (24×24 px minimum), weight and row position; neither Punch nor Strike has a confirmation (SM-C1, AC 7).
- Every control is a native `button`/`input` with a visible focus ring (AD-17, AC 8).
- The course panel unmounts the instant the last control resolves, and focus returns to the record's own focusable element (the sentence overlay) on that transition (AC 6, UX-DR8).
- `src/core/` stays untouched by this story — all three actions live in `src/app/store.tsx` and are plain reducer cases (AD-1).

**Never:**
- No Undo control or undo buffer (`lastReview`) — Story 2.4.
- No "Punch all" / "Strike all" controls — Story 2.5.
- No change to `proposeForTask`/`rule-engine.ts` or to how a Suggestion is first attached (Story 2.1/2.2 territory).
- Edit's Tags control is not a freeform text field: it offers exactly the four fixed Tags (`TAGS`) as toggles, matching the Rule Engine's own vocabulary — no arbitrary tag entry here (that already exists, unrelated, in Task detail's own Tags field).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Punch an open control | `suggestion/control-punched` for an `open` control | Task field set to the proposed value; that control's state becomes `punched`; other two controls/fields untouched | N/A |
| Edit and apply | `suggestion/control-edited` for an `open` control, with a value | Task field set to the given value; control's `value` and state (`punched`) updated to match | N/A |
| Strike an open control | `suggestion/control-struck` for an `open` control | Task field untouched; control's state becomes `struck` | N/A |
| Re-act on a resolved control | Any of the three actions targeting a `punched` or `struck` control | No-op: identical state object returned | N/A |
| Unknown Task id | Any of the three actions for an id no Task carries | No-op: identical state object returned | N/A |
| No Suggestion on the Task | Any of the three actions for a Task whose `suggestion` is `null` | No-op: identical state object returned | N/A |
| Last control resolves | Third control transitions out of `open` (by punch, edit or strike) | `hasOpenControl` becomes `false`; `CoursePanel` unmounts; focus moves to the record's sentence-overlay anchor | N/A |

</intent-contract>

## Code Map

- `src/app/store.tsx` -- add `type SuggestionControlKey = 'tags' | 'priority' | 'summary'`; add actions `suggestion/control-punched { id, control }`, `suggestion/control-edited { id, control, value }` (value typed per control: `readonly Tag[] | Priority | string`), `suggestion/control-struck { id, control }`; add a module-private `applySuggestionControl(state, id, control, patch: { fieldValue?, controlValue, controlState })` helper mirroring `mergeOneTask`'s no-op-for-missing-id/unchanged contract, reused by all three reducer cases; reducer cases call it with the right `fieldValue`/`controlValue`/`controlState` per action (strike passes no `fieldValue`). Field name per control: `tags`→`task.tags` (cast `readonly Tag[]` to `readonly string[]`), `priority`→`task.priority`, `summary`→`task.summary`.
- `src/core/suggestion.ts` -- reuse `TAGS`, `isTag`, `isPriority` (from `core/task.ts`) for validating an edited value before dispatch; no changes to this file.
- `src/ui/components/CoursePanel.tsx` -- rewrite the per-control `<li>` to branch on `control.state`: `open` renders Punch/Edit/Strike buttons (or, mid-edit, the control-specific editor + Apply/Cancel); `punched` renders a filled numeral + the control's current value; `struck` renders an outlined numeral with a diagonal strike mark + a "struck" annotation (reuse the Legend's visual vocabulary from `d2/d3` SVGs: filled circle = punched, outlined circle + diagonal line = struck). Local `useState` per panel for "which control (if any) is being edited" and its draft value — never touches the store until Apply.
- `src/ui/components/Record.tsx` -- `hasActiveCourse`/`hasOpenControl` stay (already correct); change the panel mount condition at the bottom from `task.suggestion !== null` to `task.suggestion !== null && hasOpenControl(task.suggestion)`, so the panel unmounts once resolved; add a `useRef` on the sentence-overlay `<a>` and a `useEffect` that focuses it when `hasOpenControl(task.suggestion)` (or `task.suggestion === null`) transitions from `true` to `false` for this Task (track the previous value in a ref, compare on each render).
- `src/ui/labels.ts` -- extend `coursePanel`: `actions: { punch: 'Punch', edit: 'Edit', strike: 'Strike', apply: 'Apply', cancel: 'Cancel' }`, `struck: 'Struck'` (or similar annotation word), `tags: { school: 'SCHOOL', group: 'GROUP', work: 'WORK', personal: 'PERSONAL' }` (Edit's tag toggles), reuse `coursePanel.controls` for names and `record.priority`/`record.noTag` wording style for displaying resolved values.
- `tests/unit/store.test.ts` -- the matrix above, dispatched directly against `reduce()`, following the existing no-op-for-missing-id pattern (e.g. `task/completed`'s test).
- `tests/e2e/capture.spec.ts` (or a new `tests/e2e/course-panel.spec.ts`) -- punch one control via the UI and assert only that Task field changed and the panel still shows two open controls; strike one and assert the field is untouched; resolve all three and assert the panel unmounts and focus lands on the record's sentence link; `axe-core` clean at 360px and 1280px with the panel in each state (open/punched/struck visible together, per AC 4).

## Tasks & Acceptance

**Execution:**
- [ ] `src/app/store.tsx` -- add the three actions, `applySuggestionControl`, and their reducer cases.
- [ ] `src/ui/components/CoursePanel.tsx` -- per-control state rendering (open/punched/struck) plus the inline editor for each control type (Tags: four toggle buttons; Priority: three segmented buttons; Summary: one text input), each with Apply/Cancel.
- [ ] `src/ui/components/Record.tsx` -- conditional panel unmount + focus-return effect.
- [ ] `src/ui/labels.ts` -- the new strings.
- [ ] `tests/unit/store.test.ts` -- the I/O matrix.
- [ ] `tests/e2e/` -- punch/strike/resolve-all flow, axe-core at both viewports.

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.3, 9 items.) AC 1–3 and AC 5 are the matrix rows above. AC 4 (all three states visible in combination) and AC 6 (panel leaves, focus returns) are the e2e task. AC 7 (Punch/Strike identical cost) and AC 8 (native focusable, 24×24 px, visible ring) are structural — built once into the shared button class, verified by the e2e task's markup/tab-order assertions. AC 9 (no field written outside punch/edit) holds by construction: only the three new reducer cases touch `tags`/`priority`/`summary`.

## Implementation Notes

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 17 findings — high 0, medium 5, low 8, false 4, maybe-false 0
- findings:
  - `[low]` `patch` Blind Hunter: CoursePanel.tsx's docstring claims punching/striking a *different* control while one is mid-edit is "impossible" — the code allows it (sibling controls keep their own buttons; only the one being edited swaps to its editor) — fix was to correct the comment to describe the actual, harmless behavior.
  - `[low]` `patch` Edge Case Hunter: same claim/behavior as the row above, same fix.
  - `[low]` `patch` Blind Hunter: Summary's Apply writes a blank/whitespace draft straight to `task.summary` with no normalization, unlike every other free-text field in this codebase (`TaskDetail.tsx`'s `commitSummary` writes `null` for blank) — fix was to mirror that rule.
  - `[low]` `reject` Blind Hunter: `EditingState.draft` is a flat union rather than a discriminated type like `SuggestionControlEdit` — real looseness, but no caller in this diff constructs a mismatched draft, and the fix (a discriminated union) is more than a direct correction for no demonstrated harm.
  - `[low]` `patch` Blind Hunter: the AC4 "all three states together" e2e test never runs `accessibilityViolations` while a control is actively mid-edit (Tags/Priority toggles or the Summary input visible) — fix was to add one axe-core check in that state.
  - `[low]` `reject` Blind Hunter: no Cancel test for the Tags or Priority editors, only Summary — `cancelEdit` is one handler shared by all three with no per-type branching, so the Summary test already exercises the only code path; not worth padding.
  - `[low]` `reject` Blind Hunter: `resolvedValueText` truncates with no `title`/fallback for a long value — matches the record's own sentence truncation elsewhere in this app (full value is one tap away via Task detail), not a new inconsistency.
  - `[medium]` `patch` Blind Hunter: when a single control resolves (punch/edit/strike) while the panel stays mounted because other controls remain open, the resolved control's buttons unmount and nothing moves focus — falls through to `document.body`, the same failure mode `capture.spec.ts` already guards against for initial mount — fix was to move focus to the next open control's first action button.
  - `[false]` `reject` Blind Hunter: flagged Edit+Apply writing Tags as `[]` (deselect all) as an untested ambiguity — disproven: the spec's own Boundaries and `epic-2-context.md` both state `[]` is a valid empty proposal/value, not a failure state: no fix needed.
  - `[false]` `reject` Blind Hunter: claimed no UI-level test proves Edit/Strike disappear once a control is punched — disproven: `course-panel.spec.ts`'s "is a no-op to re-act on an already-resolved control" test asserts `tagsControl.locator('button')` has count 0 after punching, which covers exactly this.
  - `[medium]` `patch` Edge Case Hunter: `ACTION_BUTTON` sets height but no width, so Punch/Edit/Strike/Apply/Cancel render at different widths driven by label length — verified by reading the class literal — violates AC 7/SM-C1's "identical in size" — fix was to add a shared width token.
  - `[medium]` `defer` Verification Gap (Other findings): the record's own tag-patch display (`Record.tsx`) is hardcoded to "NO TAG" regardless of a Task's actual tags — real, but pre-existing (since Story 1.5) and not caused by this story; this story's own e2e test already flags it in a comment. Deferred rather than fixed here.
  - `[medium]` `patch` Intent Alignment Auditor: `CoursePanel.tsx`'s `Numeral` doesn't match `DESIGN.md`'s locked Control spec (`components.control`, "Control." under Visual Language) — punched should be ink-filled with a white numeral digit and four corner pin-pricks; struck should use the secondary-ink stroke colour, not purple — verified directly against `DESIGN.md` lines 78 and 219–222 — fix was to correct `Numeral`'s colours and render the digit, and add the pin-pricks.
  - `[low]` `defer` Intent Alignment Auditor: `DESIGN.md`'s Control spec also names a vertical purple leg joining controls plus a dashed leg from the record to control 1 — absent here, but Story 2.1 already recorded deferring this same connector-leg element (its own Spec Change Log); this story continues that accepted deferral rather than reopening it.
  - `[medium]` `patch` Intent Alignment Auditor: same ACTION_BUTTON width gap as the Edge Case Hunter row above (AC 7 not directly asserted by any test), same fix — grouped.
  - `[false]` `reject` Intent Alignment Auditor: AC 9's whole-codebase "no other code path" claim can't be proven by this diff's own tests alone — disproven as a gap: satisfied by construction, since the three new reducer cases are the only code touching `tags`/`priority`/`summary` from a Suggestion, and no other code path in the diff contradicts it.
  - `[false]` `reject` Intent Alignment Auditor: AC 5 ("stays visibly pending") isn't re-tested by any new test in this diff — disproven as a gap: unaffected by this diff (the triangle's `hasActiveCourse` check is untouched), and still covered by Story 2.1's existing, still-passing triangle tests.

## Design Notes

**Why not the wide `d2`–`d4`/`m3`–`m5` "REVIEW" table.** Those mockups draw a full-width course table with per-row Accept/Edit/Reject and a separate value/terrain comparison block. Story 2.1 already chose, and recorded, a different shape — the compact 160px `proposed-wash` panel beside/below the record, with the purple leg-connector lines deferred. This story extends that same shipped component rather than rebuilding the wide table: punched/struck/open visual language (filled circle, outlined circle + diagonal strike, outlined purple circle) is carried over from the mockups' Legend, which is shape-agnostic, while the row layout stays the narrow panel's.

**Why Edit's Tags control is four toggles, not free text.** The Rule Engine's whole Tag vocabulary is the four fixed values (FR-7); Task detail already has a freeform, comma-separated Tags field for after-the-fact editing. Editing *this* control is about choosing among what the engine could have proposed, so a fixed four-toggle set is both simpler to build and keeps the two Tags editors from doing the same job two different ways.

**Why an edited control's stored `value` updates.** `TaskSuggestion` is the review record (AD-7) the panel renders from. If "edit and apply" only wrote the Task field and left `suggestion.X.value` as the stale proposal, the panel would show the wrong value for a punched-by-edit control on every subsequent render (and after a reload, since it is persisted with the Task). Updating it keeps "what the panel shows" and "what is in the Task" the same fact.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean.
- `npm run test` -- expected: all unit tests pass, including the new `store.test.ts` cases.
- `npm run test:e2e` -- expected: new/extended Playwright spec passes at 360px and 1280px, `axe-core` clean.
- `npm run build` -- expected: succeeds.

## Auto Run Result

Status: done
Blocking condition: none

**Summary of implemented change:** Three new reducer actions (`suggestion/control-punched`, `suggestion/control-edited`, `suggestion/control-struck`) let a user punch, edit-and-apply, or strike each of a Suggestion's three controls independently; `CoursePanel` renders each control's current state (open: Punch/Edit/Strike; punched: resolved value; struck: a struck mark) plus an inline editor per control type; `Record` unmounts the panel once every control resolves and returns focus to the record.

**Files changed:**
- `src/app/store.tsx` -- the three actions, `applySuggestionControl` (shared no-op/write logic), three hooks.
- `src/ui/components/CoursePanel.tsx` -- full rewrite: per-control state rendering, inline editors (Tags toggles, Priority segmented buttons, Summary text input), Apply/Cancel, shared-width action buttons, DESIGN.md-correct `Numeral` (ink fill + white digit + pin-pricks when punched; secondary-ink stroke when struck), blank-summary normalization, focus-to-next-open-control on partial resolution.
- `src/ui/components/Record.tsx` -- conditional panel unmount + focus-return-to-record effect.
- `src/ui/labels.ts` -- new `coursePanel.actions`, `coursePanel.struck`, `coursePanel.tags` strings.
- `tests/unit/store.test.ts` -- the I/O matrix (punch/edit/strike, no-ops, cross-control isolation, persistence, all-resolved).
- `tests/e2e/course-panel.spec.ts` (new) -- punch/edit/cancel/strike/resolve-all/focus-return flows, axe-core at both viewports including mid-edit.
- `tests/e2e/capture.spec.ts` -- two Story 2.1-era focus/naming assertions updated for the new Punch-button-based markup.

**Review findings breakdown:** 17 findings across 4 reviewers (Blind Hunter, Edge Case Hunter, Verification Gap, Intent Alignment Auditor). 6 patched (grouped from the raw findings): button-width parity (AC 7/SM-C1), `Numeral`'s colours/digit/pin-pricks to match `DESIGN.md`'s locked Control spec, blank-summary normalization, a corrected docstring claim, focus-to-next-open-control on partial resolution, and an added mid-edit axe-core check. 2 deferred (frontmatter `deferred:`): the pre-existing record tag-patch display bug (not caused by this story), and the still-missing connector legs (continuation of Story 2.1's own recorded deferral). 9 rejected: 4 as `false` (disproven against the actual code/tests), 5 as `low` with no action warranted (dev-only type looseness with no demonstrated harm; redundant Cancel-path tests for an already-shared code path; truncation-without-title matching existing product convention).

**Follow-up review recommendation: true.** Two of the three `medium`-severity patches — focus-to-next-open-control on partial resolution, and `Numeral`'s DESIGN.md-correct colours/pin-pricks — landed with no dedicated automated assertion (no test checks which element receives focus after a single control resolves while others stay open; no test checks `Numeral`'s actual rendered colours or the presence of the four pin-prick dots). Both were verified by reading the patched code, not by a test that would fail on regression.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean, including `check-hex.mjs`), `npm run test` (352/352 passed), `npm run build` (succeeds), full `npx playwright test` (283/283 passed across `mobile-360`, `desktop-1280`, `dev-server`) -- all re-run by the orchestrating session after the patch, against a freshly rebuilt `dist/`, not merely accepted from the subagents' self-reports.

**Residual risks:** the two unverified-by-test medium patches named above; the two deferred items (pre-existing tag-patch display bug; missing connector legs) remain open in `deferred:` for a future story or correct-course to pick up.
