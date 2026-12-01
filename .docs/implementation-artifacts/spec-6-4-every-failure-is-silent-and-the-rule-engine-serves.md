---
title: 'Story 6.4: Every failure is silent, and the Rule Engine serves'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: '1fafaae6d1e93a834a0820e81b3531690ef385dd'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 6.3 only ever produces one failure shape — `{ ok: false, kind: 'transient' }` — for every kind of error, and nothing times out a slow request or tells Settings why the Model Engine stopped working.

**Approach:** Add the AD-5 hard timeout (one named constant, passed as the SDK's per-request `timeout` option so a slow call aborts and the Rule Engine's already-computed Suggestion resolves the call), and classify real adapter failures into the three named persistent reasons versus everything else staying transient — using the installed SDK's own typed error classes and its one stable `errorCode`/class signal per reason, persisting the result in a new, session-only, in-memory store field that Story 6.5 will surface in Settings.

## Boundaries & Constraints

**Always:**
- `MODEL_ENGINE_TIMEOUT_MS` is one named constant in `core/constants.ts`, value `10_000`, carrying a comment that this figure is provisional because PRD OQ-1 is unmeasured — the same wording convention `DEFAULT_RETENTION_DAYS`/`SUMMARY_MAX_LENGTH` already use for "why this number."
- Nothing in this story, its tests, or its comments describes the timeout value or the provider as measured, verified or confirmed (§13 item 21, constraints checklist 4).
- A request that exceeds the timeout aborts, and the Rule Engine's already-computed fallback Suggestion is what resolves — this already happens structurally (the adapter's own `catch` already returns a result the caller already treats as "use the fallback"); this story only has to make the abort actually fire at the named constant's duration, via the SDK's own per-request timeout option.
- Classification uses the SDK's own typed error classes (`instanceof Anthropic.PaymentRequiredError`, `instanceof Anthropic.AuthenticationError`) and its stable `errorCode` field wherever one exists — never a bare string match on `.message`/`.apiMessage`, **except** for distinguishing "an organization forbids browser calls" from "an invalid key," both of which arrive as a plain `AuthenticationError` (401) with no dedicated `errorCode` in the installed SDK version — the one case with no stable alternative, documented as such at the point it happens.
- Every classification still goes through the same `try`/`catch` and still never rejects/throws past the adapter boundary (AD-4, unchanged from Story 6.3).
- Transient failures touch no persisted-failure state at all — "nothing is recorded" (AC 2) means a transient failure leaves whatever persistent-failure state already existed exactly as it was, not reset to `null`.
- A persistent failure sets the new `modelEngineFailure` state to the specific reason; a **success** clears it to `null` (the cause resolving is what clears it — Story 6.5's own AC, plumbed here since the state lives in this story).
- `modelEngineFailure` is in-memory only (mirrors `readFailure`/`writeFailure`'s own "latched for the session" treatment) — never written to `localStorage`, never part of `todo.settings.v1`.
- No user-facing surface changes in this story — no popup, banner, toast or badge, and Settings itself is not touched (that is Story 6.5's own AC; this story only has to make the reason available to read).

**Never:**
- Never add the Settings wording or rendering for a persistent failure — Story 6.5.
- Never add the mocked-HTTP test suite covering every enumerated failure mode — Story 6.6 (this story's own tests cover the classification function and the timeout directly, which is necessary groundwork, not a duplicate of 6.6's broader sweep).
- Never retry a request — one call per capture still holds (AD-14, unchanged).
- Never let a response that arrives after the abort write, attribute, or log anything — there is exactly one `await` per call and the SDK's own abort makes that promise reject, so there is nothing left to arrive once it has (same single-promise structure Story 6.3 already established; this story does not change that shape).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No key, or Cloud Suggestions off | Capture a Task | The Model Engine is not attempted and no network request is made (unchanged from Story 6.2/6.3 — verify existing coverage, don't rebuild) | No error expected |
| A request exceeds `MODEL_ENGINE_TIMEOUT_MS` | The intercepted/faked call never responds within the window | The call aborts; the Rule Engine's Suggestion resolves; `modelEngineFailure` is untouched (a timeout is transient) | Caught as `kind: 'transient'` |
| `AuthenticationError`, generic (no organization wording) | A rejected/invalid key | `modelEngineFailure` becomes `'invalid_key'`; Rule Engine Suggestion attached; no error anywhere in capture/review | `kind: 'persistent', reason: 'invalid_key'` |
| `AuthenticationError`, organization-policy wording | A valid key an organization's policy rejects for browser calls | `modelEngineFailure` becomes `'org_forbids_browser'`; Rule Engine Suggestion attached | `kind: 'persistent', reason: 'org_forbids_browser'` |
| `PaymentRequiredError` (402) | Exhausted credit/quota | `modelEngineFailure` becomes `'quota_exhausted'`; Rule Engine Suggestion attached | `kind: 'persistent', reason: 'quota_exhausted'` |
| `RateLimitError` (429), any 5xx, a network error, a zod-validation failure, a non-`end_turn` `stop_reason` | Any of these | Rule Engine Suggestion attached; `modelEngineFailure` **unchanged** (not reset to `null`, not set) | `kind: 'transient'` |
| A later successful call, after a persistent failure was recorded | Capture again, with the same or a corrected key | `modelEngineFailure` clears to `null` | `ok: true` |

</intent-contract>

## Code Map

- `src/core/constants.ts` -- add `export const MODEL_ENGINE_TIMEOUT_MS = 10_000;` with the provisional/unmeasured comment (AD-5, NFR-2).
- `src/core/suggestion.ts` -- export `PersistentFailureReason` as its own named type (`EngineResult`'s existing `persistent` branch's `reason` union, pulled out so `store.tsx`'s new state field and action can name it without re-deriving it from `EngineResult`).
- `src/adapters/anthropic-engine.ts` -- pass `{ timeout: MODEL_ENGINE_TIMEOUT_MS }` as the request options argument to `.messages.parse(...)`; replace the blanket `catch { return { ok: false, kind: 'transient' } }` with a `classifyFailure(error: unknown): EngineResult` function implementing exactly the Boundaries' classification rules (`PaymentRequiredError` → `quota_exhausted`; `AuthenticationError` → `org_forbids_browser` when `apiMessage` mentions "organization", else `invalid_key`; everything else, including a timeout-driven abort, → `transient`), called from the `catch` block.
- `src/app/suggestion-service.ts` -- change `resolveModelSuggestion`'s return type to a new exported `ModelEngineOutcome` (`{ suggestion: TaskSuggestion; failureUpdate: 'clear' | 'unchanged' | PersistentFailureReason }`): `ok: true` → `{ suggestion: toTaskSuggestion(...), failureUpdate: 'clear' }`; `kind: 'persistent'` → `{ suggestion: fallback, failureUpdate: result.reason }`; `kind: 'transient'` → `{ suggestion: fallback, failureUpdate: 'unchanged' }`.
- `src/app/store.tsx` -- add `readonly modelEngineFailure: PersistentFailureReason | null` to `StoreState`, initialised `null`; add action `{ type: 'model-engine/failure-updated'; readonly update: 'clear' | 'unchanged' | PersistentFailureReason }` with a reducer case that no-ops on `'unchanged'`, else sets `modelEngineFailure` to `null` (`'clear'`) or the reason, with the same "identical state object when nothing changes" no-op contract every other case already follows; `createTaskFromText`'s `.then()` callback now reads `outcome.suggestion`/`outcome.failureUpdate` from `resolveModelSuggestion`'s new return shape and dispatches both `suggestion/arrived` and `model-engine/failure-updated`; export a new `useModelEngineFailure(): PersistentFailureReason | null` hook (mirrors `useReadFailure`/`useWriteFailure`), unused by any surface until Story 6.5 — same precedent `suggestion/requested` already set in Epic 2.
- `tests/unit/anthropic-engine.test.ts` -- add cases: the `timeout` option is present in the request object passed to `.parse`; a thrown `Anthropic.PaymentRequiredError` classifies as `quota_exhausted`; a thrown `Anthropic.AuthenticationError` with a plain message classifies as `invalid_key`; one whose `apiMessage` mentions "organization" classifies as `org_forbids_browser`; a thrown `Anthropic.RateLimitError` (or any other error) still classifies as `transient`.
- `tests/unit/suggestion-service.test.ts` -- add cases for `resolveModelSuggestion`'s new return shape: `ok: true` → `failureUpdate: 'clear'`; `persistent` → `failureUpdate` equals the reason; `transient` → `failureUpdate: 'unchanged'`.
- `tests/unit/store.test.ts` -- add reducer cases for `model-engine/failure-updated`: `'unchanged'` is a no-op (identical state object); `'clear'` sets `null` (and is itself a no-op when already `null`); a reason sets it; a later `'clear'` after a reason clears it.

## Tasks & Acceptance

**Execution:**
- `src/core/constants.ts` -- `MODEL_ENGINE_TIMEOUT_MS` -- AD-5's one named constant.
- `src/core/suggestion.ts` -- export `PersistentFailureReason` -- lets `store.tsx` name it without re-deriving.
- `src/adapters/anthropic-engine.ts` -- timeout option, `classifyFailure` -- AD-5's abort, AD-4's three named reasons.
- `src/app/suggestion-service.ts` -- `ModelEngineOutcome` -- carries the classification out to the store.
- `src/app/store.tsx` -- `modelEngineFailure` state, action, hook -- session-only, ready for Story 6.5.
- Unit tests across all of the above -- proves every matrix row without a browser or a network call.

**Acceptance Criteria:**
- Given no API Key, or Cloud Suggestions off, when I capture a Task, then the Model Engine is not attempted and no network request is made (FR-9) — verified against existing coverage.
- Given a transient failure — offline, timeout, rate limit, any other temporary API error, or a response that fails validation — when it occurs, then a Rule Engine Suggestion is produced, nothing is recorded, no user-facing failure state appears anywhere, and the next capture attempts the Model Engine again (FR-9, AD-4, NFR-6).
- Given a persistent failure — an invalid key, exhausted credit or quota, or an organization that forbids browser calls — when it occurs, then a Rule Engine Suggestion is produced with no error anywhere in capture or review, and the reason is persisted in `modelEngineFailure` (FR-9, NFR-6).
- Given a request that exceeds the timeout, when it is aborted, then the Rule Engine's Suggestion resolves the call (AD-5, NFR-2).
- Given the timeout, when it is read, then it comes from `MODEL_ENGINE_TIMEOUT_MS` in `core/constants.ts`, never inlined, carrying the provisional/unmeasured comment (AD-5, §13 item 21, constraints checklist 5).
- Given this story, its tests and its comments, when they describe the timeout value or the provider, then neither is described as measured, verified or confirmed (§13 item 21, constraints checklist 4).
- Given any `stop_reason` other than `end_turn`, when it is returned, then it is treated as a failure (AD-4) — unchanged from Story 6.3, verified still true.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 8 findings — high 0, medium 1, low 0, false 0, maybe-false 0 (2 verified-clean, 2 verified-correct process notes already self-flagged, 1 unverifiable-but-documented limitation)
- findings:
  - `[medium]` `[patch]` Verified by reading the installed SDK's client source (`node_modules/@anthropic-ai/sdk/client.js`): the default `maxRetries: 2` means a detected timeout or a retryable HTTP status retries up to twice, each attempt waiting out the same `timeout` option again — up to ~3 HTTP attempts and ~3× `MODEL_ENGINE_TIMEOUT_MS`, contradicting both this story's "hard timeout" (AD-5) and AD-14's "exactly one call per capture," which the adapter's own doc comment already claimed. Fixed by passing `maxRetries: 0` on the real client's construction in `createAnthropicEngine`'s default `clientFor`. Re-verified: typecheck/lint/test/build/bundle-scan/e2e all clean.
  - `[verified-correct]` `[no action]` `classifyFailure`'s `instanceof Anthropic.PaymentRequiredError`/`AuthenticationError` checks and the `.apiMessage` field name were confirmed against the installed SDK's actual type definitions (`core/error.d.ts`, `client.d.ts`) — valid as written.
  - `[verified-correct]` `[no action]` `.messages.parse(params, { timeout })` was confirmed as a genuine per-call options parameter in the installed SDK's `messages.d.ts` and `request-options.d.ts` — not an assumption carried over from `.create()`.
  - `[verified-correct]` `[no action]` The "nothing is recorded" no-op contract for a transient failure was confirmed both in the reducer (identical state object returned) and in a test that starts from a pre-existing non-null `modelEngineFailure` and proves it survives a subsequent `'unchanged'` update — not just a null-to-null case.
  - `[low]` `[reject]` The `apiMessage` substring heuristic for "organization forbids browser calls" is fragile against real API wording and only tested against a self-authored fixture — already explicitly documented as the one unavoidable compromise in the spec's own Design Notes and the adapter's doc comment; no better signal exists in the installed SDK, so there is nothing to patch.
  - `[low]` `[reject]` `sprint-status.yaml` not yet advanced for this story — routine workflow bookkeeping, done at Finalize below, not a code defect.
  - `[low]` `[reject]` The one full-suite Playwright flake (`offline-install.spec.ec`, `ERR_INTERNET_DISCONNECTED`) was independently re-run clean in this review pass (full suite green except the same single flaky test on one more run, isolated rerun clean) — consistent with the pre-existing-flake explanation, not a regression from this story.

## Design Notes

**Why `apiMessage` substring matching is confined to exactly one branch.** The installed SDK's `APIError.apiMessage` doc comment says its wording can change and tells callers not to match on it — advice this story follows everywhere a stable alternative exists: `instanceof Anthropic.PaymentRequiredError` for quota, the base `AuthenticationError` class for "a key problem of some kind." The one place with no stable alternative is telling "an organization forbids browser calls" apart from "the key itself is bad" — both arrive as the same `AuthenticationError` (401) with no dedicated `errorCode` in the installed SDK version. Reading `apiMessage` there is the only signal available, not a default habit.

**Why `modelEngineFailure` is a new state field rather than reusing `readFailure`/`writeFailure`.** Those two are specifically about `TaskStorage`'s two operations (AD-6) and their three `StorageFailure` members; this is a different axis entirely (the Model Engine's own health) with its own three-member union. Folding them together would make a caller that only cares about one axis have to filter out the other.

**Why `ModelEngineOutcome` carries `'unchanged'` rather than letting `null` mean "don't touch it."** `null` already means something in `PersistentFailureReason | null` — "no failure" — so reusing it for "no update" would make a transient failure's `'unchanged'` indistinguishable from a success's deliberate `'clear'` to `null` at the call site, which is exactly the AC 2 vs. the Story 6.5 clear-on-success distinction this story has to keep apart.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm run test` -- expected: all pass, including every new classification/state case.
- `npm run build` -- expected: succeeds; bundle-key scan still clean.
- `npx playwright test` (full suite) -- expected: unchanged tests still pass; the existing `tests/e2e/model-engine.spec.ts` success/failure cases still pass with the timeout option now present (its intercepted responses resolve well inside `MODEL_ENGINE_TIMEOUT_MS`, so this is a non-regression check, not a new timeout-specific e2e case — a real 10-second stall is impractical to assert against cheaply in CI and is not required by any AC here).

**Manual checks (if no CLI):**
- None beyond the above; this story has no new user-visible surface.

## Auto Run Result

**Summary:** Added `MODEL_ENGINE_TIMEOUT_MS`, wired it as the SDK's per-request timeout, and classified real adapter failures into the three AD-4 persistent reasons (via the SDK's typed error classes and the one documented `apiMessage` exception) versus transient for everything else — persisting the result in a new session-only `modelEngineFailure` store field for Story 6.5 to surface.

**Files changed:** `core/constants.ts` (`MODEL_ENGINE_TIMEOUT_MS`), `core/suggestion.ts` (`PersistentFailureReason` extracted), `adapters/anthropic-engine.ts` (timeout option, `maxRetries: 0`, `classifyFailure`), `app/suggestion-service.ts` (`ModelEngineOutcome`), `app/store.tsx` (`modelEngineFailure` state/action/hook); unit tests across all of the above.

**Review findings breakdown:**
- Patched (1, medium): the SDK's default `maxRetries: 2` meant one stalled request could cost up to ~3 HTTP attempts and ~3× the stated timeout, contradicting both AD-5's "hard timeout" and AD-14's "exactly one call" — fixed with `maxRetries: 0` on client construction; re-verified clean (typecheck, lint, 512/512 unit tests, build, bundle scan, full Playwright suite 405/405 on an independent re-run).
- Rejected (3, low): the `apiMessage` heuristic's fragility against real API wording (already the documented, unavoidable compromise with no better signal available); the sprint-status bookkeeping gap (routine, closed at Finalize); the single flaky e2e test (independently re-run clean twice, confirmed pre-existing/parallel-load, not a regression).
- Verified-correct, no action (3): the SDK error-class/field names, the `.parse()` timeout option's validity, and the no-op reducer contract's depth of test coverage were each checked directly against the installed SDK's type definitions and the actual test file, not assumed.

**Follow-up review recommendation:** `false` — one `medium` patched (not two+), no `high`.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (512/512), `npm run build` + bundle-key scan (clean), full `npx playwright test` (405/405 on a clean independent re-run after the patch — the two failures seen on an earlier parallel run, in `model-engine.spec.ts` and the pre-existing `offline-install.spec.ts`, did not recur).

**Residual risks:** The `apiMessage` substring match for "organization forbids browser calls" is untested against Anthropic's real error wording (only a self-authored fixture) — a documented, accepted limitation per the spec's own Design Notes, to be revisited if Story 6.6's broader mocked-HTTP sweep or a real-key run surfaces different wording.
