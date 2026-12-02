---
title: 'Story 8.2: Choose how long completed Tasks stay'
type: 'feature'
created: '2026-12-02'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['oversized']
deferred: []
baseline_revision: '60452cf679f238cd7030fe5dc6aebdf3d959ecac'
---

<intent-contract>

## Intent

**Problem:** The retention window that decides when a completed Task moves to Archive is a fixed 30-day constant (`DEFAULT_RETENTION_DAYS`); there is no way for a user to change it, even though `core/selectors.ts`'s `isArchived` already takes the window as a plain argument rather than importing the constant, and the constant's own doc comment names this exact story as the planned consumer.

**Approach:** Add a `retentionDays` setting to the existing `todo.settings.v1` document (same port/adapter pattern as Cloud Suggestions), a Settings control to change it, and thread the configured value into the three surfaces that currently pass the fixed constant to `isArchived` — no change to `isArchived` itself, no migration, no sweep, because archive status is derived fresh on every render.

## Boundaries & Constraints

**Always:**
- `isArchived(task, today, retentionDays)` in `core/selectors.ts` is unchanged — it already takes `retentionDays` as an argument (AD-1, AD-7). This story only changes what value callers pass.
- Both `SettingsStorage` writers (`writeCloudSuggestions`, the new `writeRetentionDays`) must read the current document, merge the one field they own, and write the whole document back — never replace the document from only the field being written. `createSettingsStorage`'s `writeCloudSuggestions` today writes `{ cloudSuggestions: enabled }` from scratch with no merge; adding a second field without fixing this would make toggling Cloud Suggestions silently erase a configured retention window, and vice versa.
- An absent, unreadable, or invalid stored value reads as `DEFAULT_RETENTION_DAYS` (30) — the one named defaults factory, same as every other optional settings field (AD-6, AC 3).
- A value written through `writeRetentionDays` is a positive integer; anything else (zero, negative, non-integer, `NaN`) is rejected and the store keeps its prior value — same "reject rather than store garbage" stance `useApiKey`'s `saveKey` already takes for a blank key.

**Never:**
- Do not add `retentionDays` to the task document or to `app/store.tsx`'s reducer — it is a setting, not a Task field, and `cloudSuggestions`/`apiKey` are already deliberately sibling hooks outside the reducer for the same reason (two documents that must not touch each other's storage).
- Do not change `DEFAULT_RETENTION_DAYS`'s value or remove it — it stays the one named default the settings adapter falls back to.
- Do not touch `core/constants.ts`'s `isArchived` signature or any of its existing tests' expectations for the fixed-window behavior (AD-10: cutting this story must leave Epic 3's fixed window working unchanged).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First read, nothing stored | `todo.settings.v1` absent | `readRetentionDays()` returns 30 (AC 3) | No error expected |
| Change persists | User sets the window to 7 | Stored under `todo.settings.v1`; a fresh `readRetentionDays()` returns 7 (AC 1) | No error expected |
| Re-evaluation, no sweep | Window changed from 30 to 7 while a Task completed 10 days ago is open | That Task is now archived on the next render, with no write to the Task document (AC 2) | No error expected |
| Settings doc round-trip | Cloud Suggestions toggled after `retentionDays` was set to 7 | `retentionDays` stays 7 after the toggle's write (the read-merge-write boundary above) | No error expected |
| Invalid input | User submits `0`, a negative number, or non-numeric text | Rejected; the stored/displayed value is unchanged | No error surfaced to the user beyond the control rejecting the value |

</intent-contract>

## Code Map

- `src/ports/storage.ts` (`SettingsStorage`, L115-119) -- add `readRetentionDays(): number` / `writeRetentionDays(days: number): void`, mirroring the existing `readCloudSuggestions`/`writeCloudSuggestions` pair and its doc comments.
- `src/adapters/local-storage.ts`:
  - `SettingsDocument` (L361-363) -- add `retentionDays: number`.
  - `DEFAULT_SETTINGS` (L366) -- add `retentionDays: DEFAULT_RETENTION_DAYS` (import from `core/constants.ts`), satisfying AC 3.
  - `isSettingsDocument` (L369-375) -- also require `retentionDays` to be a finite, positive integer.
  - `createSettingsStorage` (L392-430) -- add `readRetentionDays`/`writeRetentionDays`. **Both this writer and the existing `writeCloudSuggestions` (L417-428) must change to `{ ...read(), cloudSuggestions: enabled }` / `{ ...read(), retentionDays: days }` instead of constructing the document from only their own field** (Boundaries) — the one change to existing behavior this story makes. `writeRetentionDays` rejects (no-op) a non-integer or non-positive `days`.
- `src/core/constants.ts` (`DEFAULT_RETENTION_DAYS`, L45) -- read, not modified; now also the settings adapter's default.
- `src/app/use-retention-days.ts` (new) -- `useRetentionDays(storage: SettingsStorage): { days: number; setDays: (days: number) => void }`, the same shape and `useState`-from-port pattern as `src/app/use-cloud-suggestions.ts`'s `useCloudSuggestions`.
- `src/main.tsx`:
  - L115 area -- construct `const retentionDays = useRetentionDays(settingsStorage);` beside `cloudSuggestions`.
  - `RoutedSurface` (L162-174) -- add `retentionDays: UseRetentionDays` to its props, passed down from `App()` the same way `cloudSuggestions` is.
  - `<Today today={today} />` (L195) -- add `retentionDays={retentionDays.days}`.
  - `<Lists today={today} tasks={tasks} listId={null} />` (L214) and the `listId={effectiveRoute.id}` variant (L222) -- same addition.
  - `<Archive today={today} tasks={tasks} />` (L227) -- same addition.
  - `<Settings ... />` (L200-209) -- add `retentionDays={retentionDays.days}` and `onChangeRetentionDays={retentionDays.setDays}`.
- `src/ui/today/Today.tsx` (`TodayProps` and L67) -- add `retentionDays: number` to props; replace the `DEFAULT_RETENTION_DAYS` import/argument with it.
- `src/ui/lists/Lists.tsx` (`ListsProps` and L120) -- same.
- `src/ui/archive/Archive.tsx` (`ArchiveProps` and L37) -- same.
- `src/ui/settings/Settings.tsx` (`SettingsProps`, L30-56; the Cloud Suggestions toggle, L195-222, is the nearest template) -- add `retentionDays: number` and `onChangeRetentionDays: (days: number) => void` to props; add a bounded numeric control (`type="number"`, `min={1}`, integer step) near the Cloud Suggestions toggle, labelled per `labels.ts`'s existing section convention. This is the one new UI affordance the codebase has no precedent for (no numeric/select control exists in Settings today) — a plain native number input, submitted the same way the key field commits (on blur or an explicit control, not on every keystroke, to avoid writing on every partial digit).
- `src/ui/labels.ts` -- add the new control's heading/label strings in the Settings section.
- `tests/unit/local-storage.test.ts` -- extend the settings-document tests (round-trip, invalid-value defaults to 30, and the read-merge-write regression for both writers).
- `tests/unit/selectors.test.ts` -- no change needed (`isArchived` itself is untouched); confirms the matrix's "re-evaluation, no sweep" row at the predicate level if not already covered for a non-default window.
- `tests/e2e/settings.spec.ts` -- new control's render/disabled/invalid-input behavior.
- `tests/e2e/archive.spec.ts`, `tests/e2e/completion.spec.ts`, `tests/e2e/today-lists.spec.ts` or equivalent -- one test setting a non-default window via Settings (or seeded storage) and confirming Today/Lists/Archive re-partition a near-boundary completed Task accordingly.

## Tasks & Acceptance

**Execution:**
- `src/ports/storage.ts`, `src/adapters/local-storage.ts` -- add the `retentionDays` setting end to end, fixing both writers to read-merge-write.
- `src/app/use-retention-days.ts` -- new hook, same shape as `useCloudSuggestions`.
- `src/main.tsx` -- wire the hook through to `Today`, `Lists`, `Archive`, `Settings`.
- `src/ui/today/Today.tsx`, `src/ui/lists/Lists.tsx`, `src/ui/archive/Archive.tsx` -- accept `retentionDays` as a prop instead of importing the fixed constant.
- `src/ui/settings/Settings.tsx`, `src/ui/labels.ts` -- the new control.
- `tests/unit/local-storage.test.ts`, `tests/e2e/settings.spec.ts`, and one cross-surface e2e test -- cover the I/O matrix and all four ACs.

**Acceptance Criteria:**
- Given Settings, when the retention window is changed to a valid positive integer, then the new value is stored in `todo.settings.v1`.
- Given a changed window, when any view (Today, Lists, Archive) renders, then every completed Task's archived/not-archived status reflects the new value immediately, with no write to any Task.
- Given no value has ever been set, when the window is read, then it reads as 30 days, from the one named defaults factory.
- Given this story is cut, when the product ships without it, then `DEFAULT_RETENTION_DAYS` and the three unmodified call sites' behavior are unaffected.
- Given Cloud Suggestions is toggled after the retention window was changed, when the settings document is next read, then the configured retention window is still there (the read-merge-write fix, without which this story would silently break Story 6.2's own setting or vice versa).

## Spec Change Log

## Review Triage Log

### 2026-12-02 — Review pass
- verdicts: 11 findings — high 0, medium 3, low 6, false 2, maybe-false 0 (3 of these grouped into 1 entry by shared root cause)
- findings:
  - `[medium]` `[patch]` Blind Hunter: `isSettingsDocument` now requires both `cloudSuggestions` and a valid `retentionDays`, so a pre-Story-8.2 document shaped `{"cloudSuggestions":true}` is treated as entirely invalid and silently resets a real user's Cloud Suggestions preference to `false` — verified directly against `local-storage.ts`'s `read()`, and the diff's own new test (`'{"cloudSuggestions":true}'` expected to read `false`) asserts the regression as intended behavior. Grouped with the next two rows.
  - `[medium]` `[patch]` Edge Case Hunter: same defect, filed independently with a proposed guard (`retentionDays === undefined || isValidRetentionDays(...)`) — grouped with the row above.
  - `[medium]` `[patch]` Verification Gap: same defect, filed independently with the exact same evidence (the diff's own test asserting the regression) — grouped with the row above. Fixed by making `retentionDays` optional in `isSettingsDocument` (defaults to `DEFAULT_RETENTION_DAYS` when absent, same as any other AD-6 optional field), so a pre-existing document with only `cloudSuggestions` stays readable.
  - `[low]` `[patch]` Blind Hunter: the positive-integer validation rule is duplicated between `isValidRetentionDays` (adapter) and an inline check in `Settings.tsx` — verified; fixed by exporting the one predicate and importing it in both places.
  - `[low]` `[patch]` Blind Hunter: `readCloudSuggestions`'s and `readRetentionDays`'s doc comments now disagree on whether "invalid" is one of the fallback reasons, even though both are governed by the same whole-document check — verified; fixed by wording both the same way.
  - `[low]` `[patch]` Blind Hunter: the new Settings heading `words.headings.retention` displays as `'ARCHIVE'`, confusing next to the actual Archive route, and the key name doesn't match the displayed text — verified; fixed by renaming the heading text to something that names the control rather than reusing "Archive."
  - `[low]` `[patch]` Blind Hunter: `sprint-status.yaml` still reads `8-2-...: backlog` though the story is fully built and tested — this is process bookkeeping handled at Finalize below, the same way Story 8.1's was, rather than a code patch.
  - `[low]` `[patch]` Blind Hunter: the retention control is deliberately left ungated (unlike the Cloud Suggestions toggle, gated on `hasApiKey`), with nothing in the code explaining why — verified as a real clarity gap; fixed with a short comment explaining retention has no API-key dependency.
  - `[low]` `[reject]` Edge Case Hunter: a non-canonical but equal-valued commit (e.g. `'030'`) can leave the field showing the typed text since an unchanged prop never re-fires the normalizing effect — real but cosmetic; a native `type="number"` input already normalizes most such input at the DOM level, and the fix (forcing a re-sync even on an unchanged value) is more than a direct correction for a defect unlikely to be met in everyday use.
  - `[false]` Blind Hunter: claims the new `w-[72px]` is an inconsistent "magic value" against a token-driven design system — refuted: `CoursePanel.tsx` and `EngineChip.tsx` already use the identical bracket-literal-width convention (`min-w-[52px]`, `w-[160px]`, `w-[14px]`, `w-[10px]`) throughout this codebase.
  - `[false]` Blind Hunter: claims the matrix's "re-evaluation, no sweep" row has no confirmed unit-level coverage for a non-default window — refuted: `tests/unit/selectors.test.ts:212-216` already asserts `isArchived` against `retentionDays` values of 7, 6, and 0, pre-existing from Epic 3.
  - `[reject]` `[out of scope]` Blind Hunter: no README update describes the new setting — the user's own invocation says not to expand scope, and no AC in epics.md Story 8.2 calls for a README change.

## Design Notes

The hard architectural work for this story was already done in Epic 3/6: `isArchived` takes `retentionDays` as a plain argument rather than importing the constant, and the constant's own doc comment names Epic 8 as the planned place this gets exposed. The one real design decision this story adds is the Settings control's shape — epics.md does not specify a UI, and no numeric-input precedent exists in `Settings.tsx` (only a `type="password"` field with local-only draft state). A bounded native number input, committed on blur like other free-text fields on this surface, keeps the same interaction idiom without introducing a new committing pattern.

The other real risk this story surfaces is incidental: `writeCloudSuggestions` currently constructs the whole `todo.settings.v1` document from only its own field. Adding a second field without first fixing that would make one setting silently clobber the other on every write — not something epics.md calls out, but a direct consequence of adding a second field to a single-field writer, so it is in Boundaries rather than left to be rediscovered at review.

## Verification

**Commands:**
- `npm run test -- local-storage.test.ts` -- expected: settings round-trip, invalid-value defaults, and read-merge-write regression tests pass.
- `npm run test` -- expected: full unit suite passes, no regression to the existing Cloud Suggestions settings tests.
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean; `src/core/` still free of browser/Node globals.
- `npm run build && npx playwright test` -- expected: full e2e suite passes, including the new Settings control test and the cross-surface retention-window test.

## Auto Run Result

**Summary:** Added a user-configurable retention window (`todo.settings.v1.retentionDays`) alongside Cloud Suggestions, threaded into Today/Lists/Archive in place of the fixed `DEFAULT_RETENTION_DAYS` constant, with a new Settings control. `isArchived` itself is unchanged.

**Files changed:**
- `src/ports/storage.ts` -- `SettingsStorage` gained `readRetentionDays`/`writeRetentionDays`; exported `isValidRetentionDays` as the one validation predicate.
- `src/adapters/local-storage.ts` -- `SettingsDocument`/`DEFAULT_SETTINGS` gained `retentionDays`; both writers are read-merge-write; `isSettingsDocument` accepts an absent `retentionDays` (pre-Story-8.2 documents) while still rejecting a present-but-invalid one.
- `src/app/use-retention-days.ts` (new) -- `useRetentionDays`, same shape as `useCloudSuggestions`.
- `src/main.tsx` -- threads the hook to `Today`, `Lists` (both routes), `Archive`, `Settings`.
- `src/ui/today/Today.tsx`, `src/ui/lists/Lists.tsx`, `src/ui/archive/Archive.tsx` -- take `retentionDays` as a prop instead of importing the fixed constant.
- `src/ui/settings/Settings.tsx`, `src/ui/labels.ts` -- new bounded number input, commit-on-blur, labelled "RETENTION."
- `tests/unit/local-storage.test.ts`, `tests/unit/store.test.ts`, `tests/unit/suggestion-service.test.ts`, `tests/e2e/settings.spec.ts`, `tests/e2e/archive.spec.ts` -- new coverage plus fake-port updates for the widened `SettingsStorage`.
- `.logs/shyam-chandra-k-c/943-2026-12-02-11-51-19-story-8-2-implementasjon.md` -- session log.

**Review findings breakdown:**
- Patched (6 entries, 8 member findings): the `isSettingsDocument` backward-compatibility regression — a pre-existing Cloud Suggestions preference would have been silently reset (medium, 3 independent reports, same root cause); duplicated validation rule now shared via one exported predicate (low); mismatched port doc comments (low); the Settings heading reusing the word "Archive" (low); `sprint-status.yaml` left at `backlog` (low, closed below); the retention control's ungated design left unexplained (low).
- Deferred: none.
- Rejected: a cosmetic non-canonical-string display edge case on blur (unlikely in everyday use; fix adds complexity); a claim that the new `w-[72px]` breaks design-system consistency (refuted — this bracket-literal-width convention already exists in `CoursePanel.tsx`/`EngineChip.tsx`); a claim that the "re-evaluation, no sweep" matrix row has no unit-level coverage for a non-default window (refuted — `tests/unit/selectors.test.ts:212-216` already covers it); a README update for the new setting (out of scope — not called for by any AC, and the invocation said not to expand scope).

**Follow-up review recommendation:** `false` — only one medium-severity defect was patched (reported three times, same root cause, counted once), below the two-medium threshold for recommending another pass.

**Verification performed:** `npm run typecheck`, `npm run lint`, `npm run test` (559/559 unit tests), `npm run build` + `npx playwright test` (443/443 e2e tests across both viewports — one `model-engine.spec.ts` failure on the first run was confirmed flaky/unrelated by an isolated re-run, passing 4/4), `npx tsx harness/run.ts` (Rule Engine 13/13 on all four metrics, unaffected) — all run independently after the patch round.

**Residual risks:** None blocking.
