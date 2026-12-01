---
title: 'Story 6.5: Settings explains a persistent failure, and only Settings'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: 'fe340903ea89665599a82af13515e908d1cf537f'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 6.4 already persists which of the three named reasons a Model Engine attempt failed for (`modelEngineFailure`), but nothing reads it — the user has no way to learn why the Model Engine stopped working.

**Approach:** Render `modelEngineFailure`'s state in Settings' existing ENGINE section, as two additional plain-fact sentences shown only when it is non-`null` — "the Model Engine is not being used" plus the reason — worded distinctly per reason and never framing the Rule Engine as degraded. Nothing else in the app renders it.

## Boundaries & Constraints

**Always:**
- Settings' existing, unconditional `ruleEngineServing` sentence already satisfies AC 1's third fact ("the Rule Engine is serving Suggestions normally") — add only the two new facts, never duplicate that sentence.
- The `org_forbids_browser` wording states that the organization does not allow it and stops there — no suggestion that anything the user does will help, because nothing will (the key is valid).
- The three reasons are worded apart from one another — no shared sentence stem that would make them read as the same message with a word swapped.
- The status clears itself the moment `modelEngineFailure` returns to `null` (already true structurally since Story 6.4 clears it on a successful call) — Settings simply stops rendering the two sentences; there is nothing to dismiss.
- Every word here is plain and non-alarming, matching the voice `storageFailureMessage`/`engineStatus` already use — a fact, never an error, never red, never "degraded."

**Never:**
- Never render this anywhere but Settings — no popup, banner, toast or badge in capture or review.
- Never add a dismiss control — there is nothing to dismiss; the status is a live read of current state.
- Never touch `modelEngineFailure`'s own state logic — that is Story 6.4's, already done.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No persistent failure | `modelEngineFailure === null` | Settings renders exactly as it does today — no new sentences | No error expected |
| `invalid_key` | `modelEngineFailure === 'invalid_key'` | Settings states the Model Engine is not being used and that the saved key was rejected | No error expected |
| `quota_exhausted` | `modelEngineFailure === 'quota_exhausted'` | States the key has run out of credit | No error expected |
| `org_forbids_browser` | `modelEngineFailure === 'org_forbids_browser'` | States the organization does not allow it, with no suggestion of a fix | No error expected |
| Cause resolves | A later successful call clears `modelEngineFailure` to `null` | The two sentences disappear on the next Settings render — nothing to click | No error expected |

</intent-contract>

## Code Map

- `src/ui/labels.ts` -- add to `settings`: `modelEngineStatus.notUsed` ("The Model Engine is not being used."), and `modelEngineStatus.reasons` with one sentence per `PersistentFailureReason` member, worded apart (e.g. `invalidKey`: "The saved key was rejected."; `quotaExhausted`: "This key has run out of credit."; `orgForbidsBrowser`: "This organization does not allow calls from a browser."). Plain fact sentences, no second clause suggesting a fix on `orgForbidsBrowser`.
- `src/ui/settings/Settings.tsx` -- extend `SettingsProps` with `modelEngineFailure: PersistentFailureReason | null`; in the existing `ENGINE` `Section`, render the two new sentences immediately after the key-stored/no-key-configured line and before `ruleEngineServing`, only when `modelEngineFailure !== null` — a plain conditional, no new `Section`, no dismiss control.
- `src/main.tsx` -- read `useModelEngineFailure()` once in `App()` (same shape as `apiKey`/`install`); pass it to `Settings` as the new prop.
- `tests/unit/settings.test.ts` (existing — verify current contents during implementation; this story's own wording lives in `labels.ts`, so a dedicated unit test here would only re-assert string literals already covered by `labels.ts` itself) -- no new unit test required beyond confirming the existing file's scope; the three-reasons/no-fix-suggestion/clears-itself behavior is a DOM concern, covered by the e2e spec below.
- `tests/e2e/settings.spec.ts` -- new cases: no persistent failure renders neither sentence; each of the three reasons renders its own distinct wording (and `org_forbids_browser`'s sentence contains no suggestion of a fix — assert the exact string, not a substring, so a later edit can't silently add one); nothing persistent-failure-shaped renders anywhere outside the Settings route (spot-check Today after triggering a failure, confirming no popup/banner/toast/badge). Driving `modelEngineFailure` into a non-`null` state needs a real captured Task against an intercepted Anthropic response that triggers each classification — reuse `tests/e2e/model-engine.spec.ts`'s `page.route` interception pattern rather than inventing a second one.

## Tasks & Acceptance

**Execution:**
- `src/ui/labels.ts` -- the four new strings -- AD-9, plain non-alarming voice.
- `src/ui/settings/Settings.tsx` -- conditional rendering -- AC 1-4, AC 6.
- `src/main.tsx` -- wire `useModelEngineFailure()` through.
- `tests/e2e/settings.spec.ts` -- the four new e2e cases, driven by a real intercepted response per reason.

**Acceptance Criteria:**
- Given a persistent failure has occurred, when I open Settings, then it states that the Model Engine is not being used, the reason, and that the Rule Engine is serving Suggestions normally (FR-11).
- Given the reason is an organization that forbids browser calls, when it is worded, then it is worded distinctly from a rejected key — the copy says the organization does not allow it and stops there (FR-11, UX-DR18).
- Given a rejected key, and separately an exhausted quota, when each is worded, then the three reasons are worded apart from one another (FR-11, UX-DR18).
- Given any persistent failure, when it is surfaced, then it appears only in Settings (FR-11, NFR-6).
- Given the cause is resolved, when the next Suggestion succeeds, then the status clears itself, with nothing for the user to dismiss (FR-11).
- Given the status, when it is worded, then it is plain and non-alarming and never frames the Rule Engine as degraded (UX-DR18).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 1 finding — high 0, medium 0, low 1, false 0, maybe-false 0
- findings:
  - `[low]` `[patch]` The spec's own "Cause resolves" matrix row had no dedicated e2e test — only a never-failed baseline proved the sentences' absence, not a failed-then-recovered session. Everything else checked out clean on direct inspection (conditional gating, the three reasons' wording, no fix-suggestion in `org_forbids_browser`, Today/Settings isolation, no changes to `store.tsx`/`anthropic-engine.ts`, and the `App()`→`RoutedSurface` hook-placement fix was independently confirmed correct). Patched by adding one e2e test that fails a first capture (401, invalid key), opens Settings and confirms the status, then succeeds a second capture and confirms the status is gone with nothing clicked. Re-verified: 44/44 settings e2e tests pass at both widths; typecheck/lint/512 unit tests/build/bundle-scan all clean; full suite 415/417 (the same two pre-existing parallel-load flakes already documented in Story 6.4's review — `offline-install.spec.ts` and one timed `model-engine.spec.ts` case — neither touched by this diff, both pass in isolation).

## Design Notes

**Why no new `Section`.** The `ENGINE` section already exists and already states facts about the Model Engine's key/consent state; a persistent-failure status is the same kind of fact about the same engine, not a different topic that deserves its own heading.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm run test` -- expected: all pass.
- `npm run build` -- expected: succeeds; bundle-key scan clean.
- `npx playwright test tests/e2e/settings.spec.ts` -- expected: all pass at both bound widths, including the four new cases and axe-core.
- `npx playwright test` (full suite) -- expected: unchanged tests still pass.

**Manual checks (if no CLI):**
- None beyond the above.

## Auto Run Result

**Summary:** Settings now renders two plain-fact sentences — "the Model Engine is not being used" plus one of three distinctly-worded reasons — whenever `modelEngineFailure` (Story 6.4) is non-`null`, and nothing else in the app renders it.

**Files changed:** `src/ui/labels.ts` (four new strings), `src/ui/settings/Settings.tsx` (`modelEngineStatusMessages`, conditional render), `src/main.tsx` (wiring, moved to `RoutedSurface` for a correct React context order), `tests/e2e/settings.spec.ts` (six new cases).

**Review findings breakdown:**
- Patched (1, low): the spec's own "cause resolves" matrix row lacked a dedicated e2e test; added one that fails then recovers a real capture and confirms the status both appears and later disappears with nothing dismissed.
- Rejected: none. Deferred: none.

**Follow-up review recommendation:** `false` — only one `low` patched.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (512/512), `npm run build` + bundle-key scan (clean), `npx playwright test tests/e2e/settings.spec.ts` (44/44 at both widths), full `npx playwright test` (415/417 — the same two pre-existing parallel-load flakes already documented in Story 6.4's own review, unrelated to this diff, both pass in isolation).

**Residual risks:** None beyond what was already accepted in Story 6.4 (the `apiMessage` heuristic's untested-against-real-wording limitation, inherited here unchanged).
