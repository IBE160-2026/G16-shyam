---
title: 'Story 6.2: Turn on Cloud Suggestions, having been told what it means'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: '51934c43c59527c61e60bd7ab29cdb25bc73f182'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 6.1 lets a user store a key, but nothing yet lets them consent to sending task text to the Anthropic API, and nothing yet gates a future Model Engine call on that consent.

**Approach:** Add a fourth storage document, `todo.settings.v1` (holding the Cloud Suggestions flag only), a Settings toggle with its disclosure that appears only once a key is stored, and the single pure predicate `mayUseModelEngine(hasKey, cloudSuggestions)` in `core` that later stories (6.3/6.4) will call per request. This story wires the gate's two inputs and its UI; it does not call the Model Engine.

## Boundaries & Constraints

**Always:**
- Only `src/adapters/local-storage.ts` names the string `'todo.apikey.v1'` (unchanged, Story 6.1) and the new string `'todo.settings.v1'` (AD-6).
- Cloud Suggestions defaults to `false` on first run and on any unreadable/absent `todo.settings.v1` document — with or without a key present (AC 1).
- The toggle and its disclosure render only when `hasApiKey` is true; while no key is stored, nothing about Cloud Suggestions appears (AC 2).
- Saving a key never sets Cloud Suggestions to `true` — the two documents are written by entirely separate code paths (Story 6.1's `useApiKey`, this story's new hook), so this holds by construction, not by a check (AC 5, mirrors Story 6.1 AC 5's structural argument for `todo.apikey.v1` vs `todo.settings.v1`).
- Clearing and re-saving a key must not flip Cloud Suggestions back to `true` if the user had turned it off — `todo.settings.v1` is untouched by any key operation (AC 5).
- `mayUseModelEngine(hasKey, cloudSuggestions)` lives in `src/core/suggestion.ts` (beside the other engine-related pure types/predicates) and is pure: no storage, no React, no I/O (AD-1, AD-3).
- The provider's name wherever it appears in the disclosure comes from one string constant in `src/ui/labels.ts` (AC 7).

**Never:**
- Never call the Anthropic API or construct a Model Engine adapter — that is Story 6.3.
- Never read `mayUseModelEngine` anywhere yet except its own unit test — there is no caller until Story 6.3/6.4 wires `SuggestionService` to it, the same incremental pattern `suggestion/requested` already follows in `app/store.tsx` (AD-7's own precedent: a reachable, tested piece with no production caller yet).
- Never let Cloud Suggestions' toggle write to `todo.apikey.v1` or the task document.
- Never add a failure-reason/`StorageFailure` surface for the settings document in this story — that is Story 6.5's concern for persistent engine failures, not for this flag.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First run, no key | Fresh `localStorage`, Settings renders | Cloud Suggestions control is absent entirely (no key yet) | No error expected |
| First run, key present (e.g. restored device) | A key already exists, `todo.settings.v1` absent | Toggle renders, off, with its disclosure | No error expected |
| Save a key | No key, user saves one | Toggle and disclosure appear beside the key field, off | No error expected |
| Turn Cloud Suggestions on | Toggle off, user activates it | `todo.settings.v1` holds `{ cloudSuggestions: true }`; toggle shows on; survives reload | No error expected |
| Turn Cloud Suggestions off | Toggle on, user deactivates it | `todo.settings.v1` holds `{ cloudSuggestions: false }`; toggle shows off | No error expected |
| Clear key after turning Cloud Suggestions on | Key stored, Cloud Suggestions on, user clears key | Key field returns; toggle/disclosure disappear (no key); `todo.settings.v1` still holds `{ cloudSuggestions: true }`, unread while no key | No error expected |
| Re-save a key after having turned Cloud Suggestions off | User had turned it off, clears and re-saves a key | Toggle reappears, still off — not re-enabled (AC 5) | No error expected |
| `mayUseModelEngine` truth table | `(hasKey, cloudSuggestions)` ∈ {T,F}×{T,F} | `true` only for `(true, true)`; `false` for the other three | No error expected — pure function |

</intent-contract>

## Code Map

- `src/core/suggestion.ts` -- add `export function mayUseModelEngine(hasKey: boolean, cloudSuggestions: boolean): boolean { return hasKey && cloudSuggestions; }` beside the existing `Engine`/`isEngine` exports — a pure predicate, no imports needed beyond what the file already has.
- `src/ports/storage.ts` -- add `SettingsStorage` port: `readCloudSuggestions(): boolean` (defaults `false` on absent/unreadable), `writeCloudSuggestions(enabled: boolean): void`. Mirrors `ApiKeyStorage`'s shape and its "no `StorageFailure` envelope" reasoning — a boolean with a hard default needs no read-failure channel.
- `src/adapters/local-storage.ts` -- add `SETTINGS_KEY = 'todo.settings.v1'` beside the other three key constants; add `createSettingsStorage(backing: WebStorage | null): SettingsStorage`, storing `{ cloudSuggestions: boolean }` as JSON, defaulting to `{ cloudSuggestions: false }` on `null` backing, a throw, absent key, or JSON that doesn't parse to that shape (never discards by throwing — just treats it as the default, since there is nothing here worth a backup-key preservation the way a task document has). Export `SETTINGS_KEY` via `STORAGE_KEYS.settings`.
- `src/app/use-cloud-suggestions.ts` -- new hook, same shape as `src/app/use-api-key.ts`: takes a `SettingsStorage`, holds `enabled: boolean` in `useState` initialized from `storage.readCloudSuggestions()`, exposes `toggle(): void` that writes the flipped value and updates state.
- `src/ui/settings/Settings.tsx` -- extend `SettingsProps` with `hasCloudSuggestions: boolean` and `onToggleCloudSuggestions: () => void`. When `hasApiKey` is true, render the toggle (`role="switch"`, `aria-checked`, pill-shaped via `rounded-toggle`, filled when on / outlined when off — `DESIGN.md`'s one functional exception to zero radius) plus the disclosure paragraph, beneath the existing key-stored wording. Nothing renders when `hasApiKey` is false (Boundaries).
- `src/ui/labels.ts` -- add to `settings`: `cloudSuggestions.label` ("Cloud Suggestions"), `cloudSuggestions.on`/`cloudSuggestions.off` (apparatus-type state words for the switch's accessible name, mirroring `record.completed`'s mark-plus-word split), and `cloudSuggestions.disclosure` (the sentence from `EXPERIENCE.md`: task text goes to the Anthropic API, the key is the user's own, the Rule Engine remains the fallback). Add one `providerName: 'Anthropic'` constant, read by the disclosure string, satisfying AC 7's "one string constant" (AD-11).
- `src/main.tsx` -- construct `settingsStorage = createSettingsStorage(backing)` (the same shared `backing` Story 6.1 introduced); call `useCloudSuggestions(settingsStorage)` once in `App()`; thread `hasCloudSuggestions`/`onToggleCloudSuggestions` into `Settings` alongside the existing `apiKey` props.
- `tests/unit/suggestion.test.ts` (existing file covering `core/suggestion.ts`, or create if none exists — verify during implementation) -- the full truth table for `mayUseModelEngine`.
- `tests/unit/local-storage.test.ts` -- add `createSettingsStorage` cases: default false, round-trip true/false, reload-survival, absent/corrupt-JSON defaults to false, `null`-backing no-op, never throws.
- `tests/unit/store.test.ts` -- extend the "only this file names the key" scan to also cover `STORAGE_KEYS.settings`.
- `tests/e2e/settings.spec.ts` -- new cases: toggle absent with no key; toggle appears off after saving a key; turning it on persists across reload; turning it off persists; clearing the key hides the toggle without resetting `todo.settings.v1` (verify via a second save-key + reload showing it still off/on as last set); re-saving after a clear does not re-enable it.

## Tasks & Acceptance

**Execution:**
- `src/core/suggestion.ts` -- `mayUseModelEngine` -- the one pure gate AD-3 requires, ready for Story 6.3/6.4 to call.
- `src/ports/storage.ts` -- `SettingsStorage` port -- typed contract for the fourth document.
- `src/adapters/local-storage.ts` -- `SETTINGS_KEY`, `createSettingsStorage` -- the only file naming the string (AD-6).
- `src/app/use-cloud-suggestions.ts` -- hook -- mirrors `use-api-key.ts`'s separation from the task reducer.
- `src/ui/labels.ts` -- disclosure wording, provider name constant -- AD-9, AD-11.
- `src/ui/settings/Settings.tsx` -- toggle + disclosure, gated on `hasApiKey` -- AC 1, AC 2.
- `src/main.tsx` -- wire the new storage/hook through to `Settings`.
- Unit tests for the predicate and the adapter; e2e tests for the toggle's visibility and persistence rules -- proves every matrix row.

**Acceptance Criteria:**
- Given first run, with or without a key present, when Settings renders, then Cloud Suggestions is off (FR-18).
- Given I save an API Key, when the save completes, then the Cloud Suggestions control appears beside the key field, still off, with its disclosure (FR-18, UJ-4).
- Given the disclosure, when it is read before enabling, then it states that task text will be sent to the Anthropic API, that the key is the user's own, and that the Rule Engine remains the fallback (FR-18).
- Given I turn Cloud Suggestions off, when the action completes, then `todo.settings.v1` reflects it immediately (no network request exists yet to stop in this story, but the state change this gates is observable and correct) (FR-18).
- Given I had turned it off, when I clear and re-save a key, then it is not re-enabled (FR-18).
- Given the gate, when it is evaluated, then it is the single pure predicate `mayUseModelEngine(hasKey, cloudSuggestions)` in `core` (AD-3).
- Given the provider's name, when it appears in the disclosure, then it comes from the single string constant in `src/ui/labels.ts` (AD-11).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 2 findings — high 0, medium 1, low 0, false 0, maybe-false 0 (1 noted as benign, not separately graded)
- findings:
  - `[medium]` `[patch]` Verified by direct experiment (reviewer temporarily no-op'd `writeCloudSuggestions`, rebuilt, re-ran): the "clear key then re-save" and "re-save after turning off" e2e tests (`tests/e2e/settings.spec.ts`) passed even with persistence broken, because `useCloudSuggestions` lives at `App()` scope and never unmounts across a key clear/save — the tests were only observing stale React state, not a storage round-trip. Fix: insert `page.reload()` before the re-save step in both tests, forcing a fresh read from `todo.settings.v1`. Applied; re-ran `npm run build` + `npx playwright test tests/e2e/settings.spec.ts` — 32/32 pass with the stronger assertion in place.
  - `[low]` `[reject]` Same root cause noted that the production code itself (`use-api-key.ts`/`use-cloud-suggestions.ts`) is already correct — the two hooks never cross-write — so there was no live bug, only a test that would not have caught a future regression. No separate fix needed beyond the patch above.

## Design Notes

**Why the toggle is gated on `hasApiKey` in `Settings.tsx` rather than `mayUseModelEngine`.** `mayUseModelEngine` answers "is the Model Engine allowed to run," a question Story 6.3/6.4 asks per request. Whether the *toggle itself* should render is a different question — AC 2 says it appears once a key exists, regardless of its own current value — so gating the UI on the same predicate that will gate network calls would conflate "may I show this control" with "may I call the API," which happen to agree today only because `cloudSuggestions` defaults to `false`.

**Why `todo.settings.v1` has no `StorageFailure` channel yet.** Unlike the task document, there is nothing to preserve or warn about: an absent or corrupt settings document has exactly one correct reading — Cloud Suggestions is off — and that is already the safe default FR-18 requires. A future story that adds more fields to this document can revisit this if a real failure mode appears.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm run test` -- expected: all pass, including the new predicate/adapter cases.
- `npm run build` -- expected: succeeds.
- `npx playwright test tests/e2e/settings.spec.ts` -- expected: all pass at both bound widths, including axe-core (the toggle must carry a correct `role`/`aria-checked`/accessible name).

**Manual checks (if no CLI):**
- Save a key, confirm the toggle and disclosure appear off; turn it on, reload, confirm it stays on; clear the key, confirm the toggle disappears; re-save a key, confirm it reappears off if it had been turned off before clearing, or on if it had been left on.

## Auto Run Result

**Summary:** Added the fourth storage document (`todo.settings.v1`, Cloud Suggestions flag only), the pure `mayUseModelEngine` gate in `core`, and a Settings toggle + disclosure that appears only once a key is stored. No Model Engine caller yet — that is Story 6.3/6.4.

**Files changed:**
- `src/core/suggestion.ts` — `mayUseModelEngine(hasKey, cloudSuggestions)`, pure, no caller yet.
- `src/ports/storage.ts` — `SettingsStorage` port.
- `src/adapters/local-storage.ts` — `SETTINGS_KEY`, `createSettingsStorage` (defaults false on every absent/malformed/throwing case).
- `src/app/use-cloud-suggestions.ts` (new) — hook, same shape as `use-api-key.ts`.
- `src/ui/labels.ts` — `PROVIDER_NAME` constant, disclosure and toggle wording.
- `src/ui/settings/Settings.tsx` — toggle (`role="switch"`, pill via `rounded-toggle`) + disclosure, gated on `hasApiKey`.
- `src/main.tsx` — wires `useCloudSuggestions` through to `Settings`.
- Tests: `tests/unit/suggestion.test.ts` (new, full truth table), extended `local-storage.test.ts`, `store.test.ts`, `tests/e2e/settings.spec.ts`.

**Review findings breakdown:**
- Patched (1, medium): two e2e tests for the "clear key / re-save" matrix rows were only observing stale in-memory React state, not an actual `todo.settings.v1` round-trip (confirmed by the reviewer temporarily breaking persistence and watching the tests still pass) — fixed by adding `page.reload()` before the re-save step in both; re-verified 32/32 e2e pass with the stronger assertion.
- Rejected (1, low): the same root cause's note that production code was never actually buggy — no separate action needed.
- Deferred: none.

**Follow-up review recommendation:** `false` — one `medium` patched, not two or more, and no `high`.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (471/471 pass), `npm run build` + bundle-key scan (clean), `npx playwright test tests/e2e/settings.spec.ts` (32/32 pass at both widths, incl. axe-core), full Playwright regression (401/401 pass per implementation subagent's report, re-confirmed for the settings file directly).

**Residual risks:** None identified.
