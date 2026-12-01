---
title: 'Story 6.1: Save and clear my own API Key'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: '49dd06e9d81895d44b2129df5a05f7e8c161e49c'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Epic 6 needs a place to hold the user's own Anthropic API Key, separate from the task document, so later stories can gate the Model Engine on its presence without ever exposing the value.

**Approach:** Add a third storage key, `todo.apikey.v1`, owned by `local-storage.ts` alone (AD-6), plus a small focused hook that reads/writes/clears it and feeds Settings a presence flag — never the key itself — so Settings can offer save and clear with no value ever rendered, logged, or read from a build-time variable.

## Boundaries & Constraints

**Always:**
- Only `src/adapters/local-storage.ts` names the string `'todo.apikey.v1'` (AD-6, mirrors `TASKS_KEY`/`BACKUP_KEY`/`PROBE_KEY`).
- The key is read and written only through `localStorage` at runtime; never from `import.meta.env`, `process.env`, or any build-time constant (AD-8).
- Saving or clearing the key never writes `todo.settings.v1` and never touches `TaskStorage`'s `tasks` write path — the two documents stay structurally independent (AC 5).
- Clearing the key leaves the app issuing no further network requests (there are none yet in this story, but the state change must be the one later stories gate on).

**Never:**
- Never render, log, or `console.log` the key value anywhere, including in error paths.
- Never add a Cloud Suggestions toggle or `todo.settings.v1` — that is Story 6.2.
- Never add real network calls to Anthropic — that is Story 6.3.
- Never add a failure-reason surface for the key write itself (no `StorageFailure` plumbing for this key) — out of scope for this story; `TaskStorage`'s existing failure handling is untouched.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Save a key | Settings, empty key field, user types a key and saves | `todo.apikey.v1` holds the key; Settings shows "a key is stored" and offers Clear | No error expected |
| Save an empty/whitespace key | User saves with the field blank | Treated as no-op: nothing is written, Settings still shows "no key" | No error expected |
| Reload after save | Key was saved, page reloads | Settings still shows "a key is stored" (survives reload) | No error expected |
| Clear a stored key | A key is stored, user clears it | `todo.apikey.v1` removed; Settings returns to "no key configured", Rule-Engine-only wording | No error expected |
| No `localStorage` available | Private/blocked browser, `browserStorage()` returns `null` | Save/clear are no-ops in memory for the session; Settings reflects in-memory presence for that session only | No error surfaced (consistent with `TaskStorage`'s `null`-backing treatment) |
| Built bundle scanned for a key pattern | `npm run build` then CI's bundle grep | No API-key-shaped string literal found (AC 6) | N/A — static check |

</intent-contract>

## Code Map

- `src/ports/storage.ts` -- add a second, independent port interface `ApiKeyStorage` (`readKey(): string | null`, `writeKey(key: string): void`, `clearKey(): void`) beside the existing `TaskStorage`. Same file as `TaskStorage` since both are storage ports; no new file needed.
- `src/adapters/local-storage.ts` -- add `API_KEY_KEY = 'todo.apikey.v1'` beside `TASKS_KEY`/`BACKUP_KEY`/`PROBE_KEY`; add `createApiKeyStorage(backing: WebStorage | null): ApiKeyStorage`, implemented over the same `WebStorage` abstraction `createTaskStorage` already uses. Extend the `WebStorage` interface with `removeItem(key: string): void` (the ambient `localStorage` cast inside `browserStorage()` already includes it for the probe cleanup, so this is a widening of an already-satisfied contract, not a behavior change). Export `API_KEY_KEY` alongside `STORAGE_KEYS`.
- `src/app/use-api-key.ts` -- new hook, same shape as `src/app/use-install-prompt.ts`: takes an `ApiKeyStorage`, holds `hasKey: boolean` in `useState` initialized from `storage.readKey() !== null`, exposes `saveKey(key: string): void` (no-ops on blank/whitespace, else calls `storage.writeKey` and sets `hasKey` true) and `clearKey(): void` (calls `storage.clearKey`, sets `hasKey` false). Never stores the key value itself in state — only the boolean.
- `src/ui/settings/Settings.tsx` -- extend `SettingsProps` with `hasApiKey: boolean`, `onSaveApiKey: (key: string) => void`, `onClearApiKey: () => void`. Add a key field to the existing `ENGINE` section: when `hasApiKey` is false, a `type="password"` input plus a Save button wired to `onSaveApiKey`; when true, replace `noKeyConfigured`'s wording with a "key is stored" sentence plus a Clear button wired to `onClearApiKey`. Keep the existing `engineStatus` facts ( `ruleEngineServing` ) unconditional, per Boundaries.
- `src/ui/labels.ts` -- extend `settings.engineStatus` with the "key is stored" wording and `settings` with the two new control labels (Save / Clear for the key field), following the existing plain, non-alarming voice (AD-9).
- `src/main.tsx` -- construct one shared `backing = browserStorage()`, pass it to both `createTaskStorage(backing)` (unchanged) and the new `createApiKeyStorage(backing)`; call `useApiKey(apiKeyStorage)` once in `App()`, pass `hasApiKey`/`saveKey`/`clearKey` down to the `Settings` render in `RoutedSurface` (threaded through as new props, same pattern `install` already uses).
- `tests/unit/local-storage.test.ts` -- existing file; add cases for `createApiKeyStorage` (save, clear, reload-survival via a fake `WebStorage`, `null`-backing no-op).
- `tests/unit/use-api-key.test.ts` -- new, mirrors any existing hook test pattern (or a light render-hook test) covering blank-save no-op and state flips.
- `tests/unit/settings.test.tsx` (or existing Settings test file, if one exists under this name — verify during implementation) -- add cases for the two rendered states (no key / key stored) and that the key value is never present in the rendered DOM.

## Tasks & Acceptance

**Execution:**
- `src/ports/storage.ts` -- add `ApiKeyStorage` interface -- gives the adapter and the hook a typed contract (AD-6).
- `src/adapters/local-storage.ts` -- add `API_KEY_KEY`, `createApiKeyStorage`, widen `WebStorage` with `removeItem` -- the only file allowed to name the key string (AD-6, AD-8).
- `src/app/use-api-key.ts` -- new hook -- holds the presence flag so Settings never re-reads storage directly (mirrors `use-install-prompt.ts`).
- `src/ui/labels.ts` -- new wording -- keeps every user-visible string in one file (AD-9).
- `src/ui/settings/Settings.tsx` -- key field, Save/Clear controls -- the only surface that ever shows engine/key state (AC 2).
- `src/main.tsx` -- wire the shared backing store and the hook through to `Settings` -- composition root stays the only place an adapter is constructed (AD-1).
- Unit tests for the adapter, the hook, and Settings' two rendered states -- proves AC 1-5 without a browser.
- `npm run build` + a grep of `dist/` for an API-key-shaped literal -- proves AC 6 (reuse CI's existing bundle-grep approach if `package.json`/CI already defines one; otherwise run the equivalent grep manually as this story's own verification, since wiring it into CI is AD-19's existing mechanism from Epic 1, not a new script this story owns).

**Acceptance Criteria:**
- Given Settings, when I enter an API Key and save, then it is stored on the device under `todo.apikey.v1` and survives a reload (FR-17, AD-6, AD-8).
- Given a stored key, when Settings renders, then it shows that a key is stored without revealing it, and offers to clear it (FR-17).
- Given I clear the key, when the action completes, then the app returns to Rule-Engine-only operation and issues no further network requests (FR-17).
- Given the key, when it is handled anywhere, then it is never read from a build-time variable, never present in the bundle, and never logged (AD-8).
- Given the key is saved or cleared, when the reducer/hook writes, then it writes only `todo.apikey.v1` and never `todo.settings.v1` (AD-3, AD-6).
- Given the built bundle, when CI (or an equivalent manual grep run as part of this story's verification) greps it for an API-key pattern, then nothing is found (AD-8, AD-19).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 3 findings — high 0, medium 0, low 1, false 0, maybe-false 0 (2 rejected on policy, not verdict-graded as false/low)
- findings:
  - `[reject]` `[reject]` Spec's Tasks & Acceptance line claims unit tests "prove AC 1-5 without a browser," but AC 1-3's rendered-state coverage actually lives in `tests/e2e/settings.spec.ts` (Playwright), not a vitest unit test — rejected: the fix is to edit this spec's own claim, which policy excludes from patching; the underlying ACs are genuinely covered (by e2e, the project's established pattern for anything needing a real DOM, per `use-api-key.ts`'s own documented rationale), so there is no functional gap.
  - `[reject]` `[reject]` Spec's Verification section cites `npm run test:unit`, which does not exist (`package.json` only has `test`) — rejected: the fix is to edit this spec's own command text, which policy excludes; verification was actually run with the correct `npm run test` and passed (457/457).
  - `[low]` `[patch]` `src/ui/settings/Settings.tsx` password-type key input has no `autocomplete` attribute, so a browser's own password manager may offer to save the typed key — a direct one-line attribute addition, no guards or new surface, so it is a trivial patch.

## Design Notes

**Why a separate hook instead of routing through `app/store.tsx`'s reducer.** The task reducer's whole contract is "the only writer to `TaskStorage`" and its write trigger compares `tasks` by reference (AD-6/AD-7). Threading the key through it would mean either a second storage port reached from inside the reducer (breaking "nothing here is async/the reducer only ever writes tasks") or a `tasks`-shaped no-op action that exists only to avoid touching `tasks`. A sibling hook, constructed the same way `useInstallPrompt` already is, keeps the two concerns apart by construction: it is physically impossible for saving a key to also serialize `tasks`, which is what AC 5 actually asks for.

**Why `readKey`/`writeKey`/`clearKey` and not a `hasKey` boolean on the port.** The port mirrors `TaskStorage`'s read/write shape so Epic 6.3's adapter (which needs the literal value to call Anthropic) can reuse it without a second port. The hook is what turns the value into a boolean for Settings — the port stays symmetric and the UI-facing abstraction stays separate.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors (includes Story 1.1 AC 5's `core/` purity check, untouched by this story since nothing here lands in `core/`).
- `npm run test:unit` -- expected: all pass, including new adapter/hook/Settings cases.
- `npm run build` -- expected: succeeds; then grep `dist/**/*.js` for a plausible Anthropic key pattern (e.g. `sk-ant-`) and for the literal string `'todo.apikey.v1'` value being empty of any sample key -- expected: no match beyond the key name string itself.

**Manual checks (if no CLI):**
- Open Settings in a running dev build, save a key, reload, confirm the "stored" wording persists and the typed value is never visible once saved.

## Auto Run Result

**Summary:** Added a third, independent storage key (`todo.apikey.v1`) for the user's own Anthropic API Key, with a Settings UI to save and clear it. Nothing in this story touches the task document or adds network calls.

**Files changed:**
- `src/ports/storage.ts` — new `ApiKeyStorage` port (read/write/clear), separate from `TaskStorage`.
- `src/adapters/local-storage.ts` — `API_KEY_KEY`, `createApiKeyStorage`, widened `WebStorage` with `removeItem`; the only file naming the key string.
- `src/app/use-api-key.ts` (new) — hook holding only a `hasKey` boolean; never stores the key value in React state.
- `src/ui/labels.ts` — "key is stored" wording and the key field's Save/Clear labels.
- `src/ui/settings/Settings.tsx` — key field (password input, `autoComplete="off"`) and Save/Clear controls in the existing ENGINE section.
- `src/main.tsx` — one shared `browserStorage()` instance feeds both adapters; `useApiKey` wired into `Settings`.
- `tests/unit/local-storage.test.ts`, `tests/unit/store.test.ts`, `tests/unit/use-api-key.test.ts` (new), `tests/e2e/settings.spec.ts` — coverage for every matrix row.

**Review findings breakdown:**
- Rejected (2): spec's own Tasks & Acceptance line overstated unit-test coverage for AC 1-3 (actually proven via e2e, this project's established pattern for DOM-dependent behavior) — fix would edit the spec, excluded by policy; the underlying ACs are genuinely covered. Spec's Verification section cited a non-existent `npm run test:unit` script — fix would edit the spec, excluded by policy; verification was actually run with the correct `npm run test` (457/457 passed).
- Patched (1, low): key input had no `autocomplete` attribute, risking a browser password-manager prompt — added `autoComplete="off"`; re-verified typecheck, lint, all 457 unit tests, and all 16 settings e2e tests (both widths) still pass.
- Deferred: none.

**Follow-up review recommendation:** `false` — only one `low` entry was patched; no `high` or multiple `medium` entries.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (457/457 pass, including new adapter/hook cases), `npm run build` + `node scripts/check-bundle-key.mjs dist` (no key pattern found), `npx playwright test tests/e2e/settings.spec.ts` (16/16 pass at both bound widths, including axe-core). Every I/O matrix row has a passing covering test.

**Residual risks:** None identified beyond the two rejected spec-wording inaccuracies, which are documentation-only and do not affect shipped behavior.
