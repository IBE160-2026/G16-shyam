---
title: 'Story 8.1: Ask for a fresh proposal'
type: 'feature'
created: '2026-12-02'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true
context: []
warnings: ['oversized']
deferred: []
baseline_revision: '2f4399aaaeadf439833bc3ba955da3b672673d8c'
---

<intent-contract>

## Intent

**Problem:** A Task gets one Suggestion, from engine proposal at capture time, and never again — there is no way to ask the Suggestion Engine to try again after rejecting part of it or editing the task text, even though the engine and the per-control review flow (FR-10) both already support a second pass.

**Approach:** Add an explicit, user-triggered "Suggest again" action that re-runs the same gate/fallback sequence `createTaskFromText` already uses, merges the result into the Task's existing `TaskSuggestion` without touching `punched` controls or re-proposing a control ever struck for this Task, and exposes the trigger on the Task detail surface, enabled only when the task text changed since the last Suggestion or a control was struck.

## Boundaries & Constraints

**Always:**
- Reuse `mayAttemptModelEngine` / `resolveModelSuggestion` (`src/app/suggestion-service.ts`) unchanged — same gate, same fallback-on-failure, same `pendingSuggestionTaskIds` in-flight tracking.
- A `punched` control's value and state survive a refresh untouched (AC 6) — the fresh engine value for that control key is dropped, not merged.
- A control key ever struck for a Task stays struck on every subsequent refresh (AC 4) — persisted on the Task, not just the current `TaskSuggestion`, since a later refresh replaces `TaskSuggestion` wholesale.
- New Task fields are optional, default to `[]`/`null`, and read that way from documents written before they existed (AD-6) — no schema version bump.
- Editing task text keeps triggering zero engine calls by itself (AC 3) — "Suggest again" is the only path that calls the engine for an existing Task.

**Never:**
- Do not move `CoursePanel` (the FR-10 review UI) off `src/ui/components/Record.tsx`. The refreshed Suggestion is reviewed wherever `CoursePanel` already renders for that Task; `TaskDetail.tsx` only needs the trigger button, not a second copy of the review UI.
- Do not add per-tag struck tracking — the three reviewable controls are `tags`/`priority`/`summary` as whole units (`SuggestionControlKey`), and that is the only granularity `TaskSuggestion` has.
- Do not let a refresh request ever fire while one is already pending for that Task (AC 5).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Struck control stays struck | Task previously struck `summary`; user requests refresh | New `TaskSuggestion.summary` carries the fresh value but `state: 'struck'` immediately, never `'open'` | No error expected |
| Punched control survives | Task has `priority` punched; user requests refresh | `TaskSuggestion.priority` unchanged after refresh (same value, still `'punched'`) | No error expected |
| Disabled while in flight | A refresh is already pending for the Task | "Suggest again" is disabled; a second call is a no-op | No error expected |
| Model Engine fails | Gate allows Model Engine, call fails | Falls back to the Rule Engine result exactly as `createTaskFromText` does today, via `resolveModelSuggestion` | Silent fallback, no thrown error |
| Not yet eligible | No control ever struck and text unchanged since last Suggestion | "Suggest again" is disabled | No error expected |

</intent-contract>

## Code Map

- `src/core/task.ts` (L61-82 `Task`, L120-132 `createTask`, L226-259 `validateTask`) -- add optional field `strickenControls: readonly SuggestionControlKey[]` (default `[]`) and `textAtLastSuggestion: string | null` (default `null`); extend `validateTask`'s read/validate pair the same additive way `suggestion` was added (AD-6). `SuggestionControlKey` currently lives in `src/app/store.tsx` L129 — move it (or re-export it) to `src/core/suggestion.ts` since `core/task.ts` must not import from `src/app/`.
- `src/core/suggestion.ts` (after `mayUseModelEngine` L60) -- add pure `mergeFreshSuggestion(existing: TaskSuggestion | null, fresh: Suggestion, strickenControls: readonly SuggestionControlKey[]): TaskSuggestion`: per control key, `punched` existing control is kept verbatim; else a key in `strickenControls` gets the fresh value with `state: 'struck'`; else fresh value with `state: 'open'`. Add pure `maySuggestAgain(task: Task): boolean`: `true` if `task.suggestion === null`, or any control's `state === 'struck'`, or `task.textAtLastSuggestion !== null && task.text !== task.textAtLastSuggestion`.
- `src/app/suggestion-service.ts` (L46-61 `proposeForTask`/`mayAttemptModelEngine`, L99-109 `resolveModelSuggestion`) -- reuse as-is; no changes.
- `src/app/store.tsx`:
  - L935-988 `createTaskFromText` -- model for new `requestFreshSuggestion(id: string): void` callback: read the Task fresh from `state.tasks`, bail (no-op) if missing, already pending, or `!maySuggestAgain(task)`; dispatch `suggestion/refresh-requested` (sets pending + `textAtLastSuggestion`), then same gate → fallback-dispatch-or-async-call shape as L943-983, dispatching `suggestion/refreshed` instead of `suggestion/arrived` on resolution.
  - L405-417 `attachArrivedSuggestion` -- do not reuse (it no-ops when `task.suggestion !== null`, which is always true here); add sibling `mergeFreshSuggestionIntoTask(state, id, suggestion)` calling `mergeFreshSuggestion` and writing the result, clearing the pending flag the same way.
  - L749-759 `'suggestion/control-struck'` case -- also append `control` to `task.strickenControls` if absent (no-op if already present), so the struck set survives the next refresh.
  - L264-277 action union -- add `'suggestion/refresh-requested'` and `'suggestion/refreshed'` members, mirroring `'suggestion/requested'`/`'suggestion/arrived'`.
  - Near L1215+ hook exports -- add `useRequestFreshSuggestion(): (id: string) => void` and `useMaySuggestAgain` is not a hook (pure, call `maySuggestAgain(task)` directly where the `Task` is already in hand).
- `src/ui/task-detail/TaskDetail.tsx` -- add a "Suggest again" button near the existing field controls, calling `useRequestFreshSuggestion()`; disabled when `usePendingSuggestionIds().has(task.id)` or `!maySuggestAgain(task)`.
- `tests/unit/suggestion.test.ts` -- unit-test `mergeFreshSuggestion` and `maySuggestAgain` (pure, core-level).
- `tests/unit/store.test.ts` -- reducer tests for `suggestion/refresh-requested`/`suggestion/refreshed`, including the punched-survives and struck-stays-struck cases from the I/O matrix.
- `tests/e2e/task-detail.spec.ts` -- e2e: strike a control, request a refresh, confirm it reappears struck not open; edit text, confirm the button becomes enabled.

## Tasks & Acceptance

**Execution:**
- `src/core/suggestion.ts` -- move `SuggestionControlKey` here from `store.tsx` and add `mergeFreshSuggestion`/`maySuggestAgain` -- shared pure logic both the reducer and the UI need, and `core/` may not import from `app/`.
- `src/core/task.ts` -- add `strickenControls` and `textAtLastSuggestion` fields, extend `createTask`, extend `validateTask`'s read/validate pair -- additive persistence per AD-6.
- `src/app/store.tsx` -- add `requestFreshSuggestion`, the two new actions/reducer cases, extend the struck reducer case, export the new hook -- the orchestration layer AD-3 sanctions for addressing engines by name.
- `src/ui/task-detail/TaskDetail.tsx` -- add the "Suggest again" button and its enabled/disabled wiring.
- `tests/unit/suggestion.test.ts`, `tests/unit/store.test.ts`, `tests/e2e/task-detail.spec.ts` -- cover the I/O matrix above and all seven ACs.

**Acceptance Criteria:**
- Given a Task with an existing Suggestion, when "Suggest again" is pressed, then a new engine call runs through the same gate/fallback as task creation and the result is reviewable via the existing FR-10 controls.
- Given a control was struck (in whole or part) or the task text changed since the last Suggestion, when the Task is open, then "Suggest again" is enabled; otherwise it is disabled.
- Given the task text is edited, when the edit is applied, then no Suggestion is produced automatically.
- Given a control key was ever struck for this Task, when a fresh Suggestion arrives, then that control's state is `struck` immediately, never `open`.
- Given a refresh is already pending for a Task, when "Suggest again" is pressed again, then nothing happens.
- Given a control is currently `punched`, when a fresh Suggestion arrives, then that control's value and state are unchanged.
- Given the Model Engine is gated on or fails, when "Suggest again" runs, then it falls back exactly as initial capture does, with no visible error.

## Spec Change Log

## Review Triage Log

### 2026-12-02 — Review pass
- verdicts: 14 findings — high 0, medium 7, low 5, false 1, maybe-false 0 (5 of these findings grouped into 2 entries by shared root cause)
- findings:
  - `[low]` `[patch]` Blind Hunter: new comments cite "FR-11" (Disclose which engine ran) instead of "FR-22", Story 8.1's actual requirement per epics.md — verified against prd.md's FR-11 section; fixed by correcting the citation in each comment this story introduced.
  - `[medium]` `[patch]` Blind Hunter: the async Model Engine success branch of `requestFreshSuggestion` has no test anywhere — verified no test calls `requestFreshSuggestion` directly, only its two reducer actions via raw `reduce()`. Grouped with the next two rows: same root cause (the orchestration function itself is untested).
  - `[medium]` `[patch]` Blind Hunter: AC 5's pending-guard inside `requestFreshSuggestion` is only exercised via the UI's `disabled` attribute, not at the store level — verified, same root cause as above.
  - `[medium]` `[patch]` Blind Hunter: AC 7's gate-open success/failure paths for "Suggest again" are untested — verified, same root cause as above; fixed together by adding direct tests of `requestFreshSuggestion` covering the pending no-op, gate-closed fallback, gate-open success, and gate-open failure cases.
  - `[low]` `[reject]` Blind Hunter: the session log's "Åpne punkter: Ingen" reads as inaccurate given the gaps above — rejected: `.logs/` is not a deliverable (CLAUDE.md), and the residual risk is recorded in this story's own Auto Run Result below instead.
  - `[medium]` `[patch]` Blind Hunter: the "Strike all" struck-tracking claim has no regression test — verified, same root cause as the Verification Gap row below; grouped with it.
  - `[low]` `[reject]` Blind Hunter: terminology drift (`strickenControls` vs. `struck`) — real but cosmetic; the spec already settled on this name and a rename now would touch roughly eight already-verified files for no functional gain.
  - `[low]` `[reject]` Blind Hunter: the spec's Code Map names then retracts `useMaySuggestAgain` in one sentence — the fix would edit this build's spec; no code defect resulted, since the implementation correctly never created that hook.
  - `[low]` `[reject]` Blind Hunter: no visual distinction between "disabled, pending" and "disabled, not yet eligible" — not required by any AC; the fix would add new UI state, more than a direct correction, for a defect unlikely to confuse users in everyday use.
  - `[false]` Blind Hunter: claims `stateWith` duplicates an existing shared `StoreState` builder — refuted: `store.test.ts`'s own convention is inline `StoreState` literals throughout (verified by grep); there is no prior shared helper for this to duplicate.
  - `[medium]` `[patch]` Edge Case Hunter: `requestFreshSuggestion`'s fallback calls `proposeForTask(task, null)` unconditionally, while `captureTask` re-derives the due-date span via `parseDateWord` first — verified against `suggestion-service.ts`/`rule-engine.ts`: a refreshed summary for a Task whose text contains a date word keeps the date phrase capture would have stripped, contradicting AC 7's "exactly as initial capture does." Fixed by re-deriving the span the same way `captureTask` does.
  - `[medium]` `[patch]` Edge Case Hunter: the same defect, filed a second time as a claim check against AC 7's wording — grouped with the row above.
  - `[low]` `[reject]` Edge Case Hunter: a double-click on "Suggest again" within one render tick could in theory fire two concurrent engine calls before the `disabled` attribute updates — plausible in principle but no evidence it is reachable by an ordinary double-click; the fix (a synchronous lock) is more than a direct correction for a defect unlikely to be met in everyday use.
  - `[medium]` `[patch]` Verification Gap: `applySuggestionControl`'s struck-set tracking is shared by single-strike and "Strike all," but no test observes `strickenControls` after `'suggestion/all-struck'` — verified against the existing "Strike all, three open" test, which never reads that field. Fixed by extending that test with the same assertion single-strike already has.

## Design Notes

`TaskSuggestion`'s three controls (`tags`/`priority`/`summary`) are the only granularity available — there is no per-tag struck state today, so "struck set" in the epics.md intent means "which of these three control keys has ever been struck for this Task," persisted on the Task itself (`strickenControls`) because `TaskSuggestion` is replaced wholesale on every refresh and would otherwise forget. `textAtLastSuggestion` is a snapshot, not a derived value, because nothing else records Suggestion history (AD-7 governs *completion*, not this) — comparing it to live `task.text` is the cheapest correct way to know "edited since," and it is overwritten (not accumulated) on every request, including refreshes.

## Verification

**Commands:**
- `npm run test:unit -- suggestion.test.ts store.test.ts` -- expected: new merge/eligibility and reducer cases pass, no existing suggestion tests regress.
- `npm run test:e2e -- task-detail.spec.ts` -- expected: refresh flow and button enablement pass end-to-end.
- `npm run lint` -- expected: `src/core/` stays free of browser/Node globals (AD-1); no lint failures.
- `npm run build` -- expected: clean TypeScript build.

## Auto Run Result

**Summary:** Added an explicit, user-triggered "Suggest again" action on Task detail that re-runs the Suggestion Engine for an existing Task, through the same gate/fallback sequence capture uses, and merges the result into the Task's existing Suggestion without overwriting a punched control or re-opening a control ever struck for that Task.

**Files changed:**
- `src/core/suggestion.ts` -- moved `SuggestionControlKey` here (from `app/store.tsx`), added `isSuggestionControlKey`, `mergeFreshSuggestion`, `maySuggestAgain`.
- `src/core/task.ts` -- added `strickenControls`/`textAtLastSuggestion` Task fields, extended `createTask`/`validateTask`.
- `src/app/store.tsx` -- new actions `suggestion/refresh-requested`/`suggestion/refreshed`, their reducer cases, `applySuggestionControl` extended to record struck keys, `requestFreshSuggestionEffect` (the testable orchestration function) and its `requestFreshSuggestion` hook wrapper.
- `src/ui/task-detail/TaskDetail.tsx`, `src/ui/labels.ts` -- the `SUGGEST AGAIN` button and its label.
- `harness/run.ts` -- two `Task` literals extended with the two new fields (compile fix only).
- `tests/unit/suggestion.test.ts`, `tests/unit/store.test.ts`, `tests/unit/task.test.ts`, `tests/unit/local-storage.test.ts`, `tests/unit/fixture-placement.test.ts`, `tests/e2e/capture.spec.ts`, `tests/e2e/deletion.spec.ts`, `tests/e2e/helpers.ts`, `tests/e2e/task-detail.spec.ts` -- new coverage plus updates for the two new Task fields and two new buttons.
- `.logs/shyam-chandra-k-c/944-2026-12-02-10-04-49-story-8-1-implementasjon.md` -- session log (sesjonslogg skill).

**Review findings breakdown:**
- Patched (4 entries, 7 member findings): FR-11→FR-22 comment mislabeling (low); `requestFreshSuggestion`'s orchestration itself untested — AC 5/AC 7 only exercised via reducer actions in isolation (medium, 3 members); the date-word span dropped on refresh, diverging from `captureTask` and contradicting AC 7 (medium, 2 members); the Strike-all path's `strickenControls` tracking had no regression test (medium, 2 members).
- Deferred: none.
- Rejected: session log's "no open issues" line read as inaccurate given the gaps above (log is not a deliverable, per CLAUDE.md); `strickenControls`/`struck` terminology drift (cosmetic, rename too costly for the gain); the spec's own Code Map briefly naming then retracting `useMaySuggestAgain` (fix would edit this build's spec, no code defect resulted); no visual distinction between "disabled, pending" and "disabled, not yet eligible" (not required by any AC, adds UI state); a theoretical double-click race on the pending guard (no evidence it's reachable by an ordinary click); a claimed duplicate `stateWith` test helper (refuted — no prior shared helper exists in this file to duplicate).

**Follow-up review recommendation:** `true` — three medium-severity patches landed in this pass (orchestration test gap, date-word span bug, Strike-all coverage gap). Unverified risk: the patched code itself was re-verified only by the full test/lint/typecheck/build/e2e gate, not by a fresh independent review pass of the second diff.

**Verification performed:** `npm run typecheck`, `npm run lint`, `npm run test` (549/549 unit tests), `npm run build` + `npx playwright test` (425/425 e2e tests, both viewports), `npx tsx harness/run.ts` (Rule Engine 13/13 on all four metrics, unchanged) — all green, run independently after the patch round, not just reported by the implementation subagent.

**Residual risks:** None blocking. The follow-up-review flag above is the only open item.
