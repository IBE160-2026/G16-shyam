---
title: 'Story 6.6: Every fallback path is covered by mocked tests'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: '42b73140925e672bfffce08ef4b1af20eb2cde0c'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Stories 6.3-6.5 already built real coverage for most of NFR-8's requirement — unit-level classification tests, port-fake service tests, and genuine HTTP-level e2e tests (via Playwright's `page.route` against the real `https://api.anthropic.com` origin) for all three persistent reasons. What is still missing is traceability to FR-9's exact enumerated list (a named test per failure mode, not just "any other error"), one e2e proof for a true offline transient failure (today's offline coverage proves the *gate*, not an in-flight failure), and the one consent-gate assertion NFR-8 names explicitly: with Cloud Suggestions off, no request containing task text is issued under any code path.

**Approach:** Close exactly those gaps — no re-architecture, no new production code. Add named unit tests for the transient modes that only had generic coverage (a network/`APIConnectionError` case, a 5xx case, an explicit timeout-shaped-error case), add one e2e test that goes genuinely offline mid-flight (key present, consent on, then `page.context().setOffline(true)`, then capture), and add the consent-off network-silence test.

## Boundaries & Constraints

**Always:**
- Every test added here exercises code that already exists — `classifyFailure`, `resolveModelSuggestion`, the capture branch in `store.tsx` — none of it changes in this story.
- The consent-off test proves silence by tracking every request the page issues and asserting none is off-origin (the same technique `tests/e2e/capture.spec.ts`'s AC 11 test already uses for the no-key case), not by asserting on `page.route` alone — a route that is simply never registered would prove nothing if the app happened not to call it for an unrelated reason.
- The whole suite still runs with no real API Key and no real network reachability requirement — every new test uses a fake (`clientFor` injection) or a `page.route`/`setOffline` interception, same as every existing Story 6.3-6.5 test.
- Named per FR-9's own wording: "offline", "timeout", "rate limit", "any other temporary API error" each get a test whose name says which one it is, even where the underlying code path is the same generic branch — the point is traceability for a reader checking NFR-8 off against FR-9's list, not new behavior.

**Never:**
- Never change `classifyFailure`, `resolveModelSuggestion`, `createTaskFromText`, or any other production file — this story is tests only.
- Never add a real network-dependent test, and never make any test require `ANTHROPIC_API_KEY` to pass or to be skipped meaningfully (FR-21/AD-12's "skips with a clear message when no key" is Epic 7's own harness concern, not this app-level suite).
- Never duplicate an assertion that is already a named, direct test for the exact same failure mode — extend coverage, don't pad it.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| A network/connection error (`Anthropic.APIConnectionError`) | Thrown from the fake client | `classifyFailure` returns `kind: 'transient'` | Unit-level |
| A 5xx (`Anthropic.InternalServerError`) | Thrown from the fake client | `kind: 'transient'` | Unit-level |
| A timeout-shaped error (`Anthropic.APIConnectionTimeoutError`) | Thrown from the fake client | `kind: 'transient'` | Unit-level |
| Genuinely offline mid-flight | Key present, Cloud Suggestions on, browser goes offline, then capture | A record appears with the Rule Engine's chip; no error anywhere; no off-origin request succeeds | The real network layer fails the request; `classifyFailure`'s catch-all applies |
| Cloud Suggestions off, key present | Capture a Task | No off-origin request is ever issued; Rule Engine Suggestion attached synchronously | N/A — nothing to catch, because nothing is attempted |

</intent-contract>

## Code Map

- `tests/unit/anthropic-engine.test.ts` -- add three named cases to the existing `describe('classifyFailure (Story 6.4)')` block: a thrown `Anthropic.APIConnectionError` → `transient`; a thrown `Anthropic.InternalServerError` → `transient`; a thrown `Anthropic.APIConnectionTimeoutError` → `transient`. Each is a one-line addition mirroring the existing `RateLimitError`/`PaymentRequiredError` cases.
- `tests/e2e/model-engine.spec.ts` -- add one case: save a key, turn Cloud Suggestions on, call `page.context().setOffline(true)`, then `capture()`, asserting the record appears with the Rule Engine's chip and no error anywhere — a genuinely offline in-flight failure, distinct from `capture.spec.ts`'s existing "no key, no network" gate test.
- `tests/e2e/model-engine.spec.ts` -- add a second case: save a key, leave Cloud Suggestions off, track every request the page issues (same pattern as `capture.spec.ts`'s AC 11 test), capture a Task, and assert no off-origin request was ever made — the consent-gate proof NFR-8 names explicitly.

## Tasks & Acceptance

**Execution:**
- `tests/unit/anthropic-engine.test.ts` -- three named classification cases -- traceability against FR-9's exact list.
- `tests/e2e/model-engine.spec.ts` -- the offline-mid-flight case and the consent-off-silence case -- the two genuine coverage gaps.

**Acceptance Criteria:**
- Given every failure mode FR-9 enumerates, when the suite runs, then each has a test asserting a Rule Engine Suggestion is produced and no user-facing error appears (NFR-8).
- Given the adapter's own failure classification, when it is tested, then it is tested at the HTTP level, including the 401 with the organization-policy message on a valid key (NFR-8, conventions, §13 item 16) — already true via `tests/e2e/settings.spec.ts`, verified not rebuilt.
- Given `SuggestionService`'s flow, when it is tested, then it is tested with port-level fakes rather than HTTP mocks (conventions) — already true via `tests/unit/suggestion-service.test.ts`, verified not rebuilt.
- Given the whole suite, when it runs in CI and on a grader's machine, then it runs with no API Key and no network (NFR-8, AD-19, SM-2).
- Given the consent gate, when it is tested, then a test asserts that with Cloud Suggestions off no request containing task text is issued under any code path (FR-18, NFR-8).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 0 findings
- findings: none. Direct inspection confirmed: no production file touched (only `tests/unit/anthropic-engine.test.ts` and `tests/e2e/model-engine.spec.ts`); the three new unit cases mirror the existing `RateLimitError`/`PaymentRequiredError` pattern exactly; the offline-mid-flight e2e test uses the real browser network layer (`page.context().setOffline(true)`) with no `page.route`, genuinely distinct from `capture.spec.ts`'s pre-capture gate test; the consent-off test tracks every page request and asserts none is off-origin — the exact technique `capture.spec.ts`'s AC 11 test already established, not a weaker `page.route`-only check. All new tests pass 8/8 serially; the one parallel-run failure was the pre-existing timing-sensitive test from Story 6.3 (not touched by this diff), consistent with the flake pattern already documented in Stories 6.4/6.5's own reviews.

## Design Notes

**Why this spec audits existing coverage instead of assuming a gap.** Stories 6.3-6.5 already built the harder half of NFR-8 — genuine HTTP-level interception for all three persistent reasons, port-fake service tests, and a classification function with direct unit tests. Re-deriving all of that under a new story name would be the padding this skill's own instructions warn against; the Boundaries above exist to keep this story to the actual delta.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm run test` -- expected: all pass, including the three new classification cases.
- `npm run build` -- expected: succeeds; bundle-key scan clean.
- `npx playwright test tests/e2e/model-engine.spec.ts` -- expected: all pass at both widths, including the two new cases.
- `npx playwright test` (full suite) -- expected: unchanged tests still pass (allowing for the two already-documented pre-existing parallel-load flakes in `offline-install.spec.ts` and one timed `model-engine.spec.ts` case, neither caused by this story — re-run in isolation to confirm if either recurs).

**Manual checks (if no CLI):**
- None beyond the above.

## Auto Run Result

**Summary:** Closed the three remaining NFR-8 coverage gaps left after Stories 6.3-6.5: named unit tests for FR-9's "offline"/"timeout"/"any other temporary error" modes, a genuinely-offline-mid-flight e2e test, and the consent-off network-silence e2e test. No production code changed.

**Files changed:** `tests/unit/anthropic-engine.test.ts` (3 new named classification cases), `tests/e2e/model-engine.spec.ts` (2 new cases: offline mid-flight, consent-off silence).

**Review findings breakdown:** None — 0 findings on direct inspection. Rejected/deferred: none.

**Follow-up review recommendation:** `false` — nothing patched.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (515/515), `npm run build` + bundle-key scan (clean, 14 files), `npx playwright test tests/e2e/model-engine.spec.ts --workers=1` (8/8 pass), full `npx playwright test` (419/421 on a parallel run — the two failures were the pre-existing `offline-install.spec.ts` flake and one pre-existing timing-sensitive test from Story 6.3, both already documented in Stories 6.4/6.5's reviews as parallel-load flakes, neither caused by this story; both pass in isolation).

**Residual risks:** None beyond what Stories 6.4/6.5 already accepted (the `apiMessage` heuristic's untested-against-real-wording limitation) and the pre-existing parallel-load timing sensitivity in two unrelated tests, neither introduced or worsened by this story. With this story, Epic 6 ("Bring your own key") is complete: all six stories (6.1-6.6) are done, reviewed, and merged to `main`.
