---
title: 'Story 6.3: The Model Engine proposes, and the chip says so'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: 'fef9c340b1bfb0d448fc1ae75d5f4ac392016f92'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** Stories 6.1/6.2 built the key, the consent flag, and the pure gate `mayUseModelEngine`, but nothing yet calls the Anthropic API — every capture still only ever gets the Rule Engine's Suggestion.

**Approach:** Add the `SuggestionEngine` port and its one implementation (`src/adapters/anthropic-engine.ts`), the AD-14 call-shape constant, a zod schema plus bounding for the model's raw response, and wire capture so that when the gate is open the Task is created with `suggestion: null` (pending), the Model Engine is called exactly once, and its validated/bounded Suggestion replaces the pending state on arrival — with any failure falling back to the Rule Engine's Suggestion, computed up front and held, never recomputed. This story's failure handling is intentionally generic (any failure → fallback); Story 6.4 adds the three persistent-reason classification and the hard timeout.

## Boundaries & Constraints

**Always:**
- Exactly one API call per capture, and nothing here retries, batches, or caches a response (AD-14).
- `src/adapters/anthropic-engine.ts` is the only file that imports `@anthropic-ai/sdk` or constructs an `Anthropic` client (AD-11).
- Every `SuggestionEngine.propose` call resolves to an `EngineResult` and never rejects/throws — any error inside the adapter is caught and reported as `{ ok: false, kind: 'transient' }` (AD-4). This is the only failure shape this story produces; Story 6.4 adds `persistent` reasons and the abort-driven timeout.
- The Model Engine request carries `dangerouslyAllowBrowser: true` (the SDK option that sets `anthropic-dangerous-direct-browser-access`), the model id and `max_tokens` from one named constant (`MODEL_ENGINE_CALL_SHAPE` in `core/constants.ts`) that this adapter is the only production reader of, and no `temperature`/`top_p`/`top_k`.
- The Model Engine's raw response is validated against a zod schema and bounded before it becomes a `Suggestion`: Tags lowercased, limited to the four allowed Tags (`TAGS`), Priority matched case-insensitively or defaulted to `medium`, Summary capped at `SUMMARY_MAX_LENGTH` on a word boundary (reusing `rule-engine.ts`'s existing `capAtWordBoundary`, exported for this purpose) (AD-4).
- Any `stop_reason` other than `end_turn` is a failure (AD-4).
- Capture still returns the created Task synchronously and still never awaits anything (FR-8/NFR-1, unchanged from Story 2.1/2.2) — the Model Engine call happens after the synchronous return, via a dispatched action when it resolves.
- The Rule Engine's Suggestion is computed once per capture (inside the existing synchronous `captureTask`) and held as the fallback value for the async path — never recomputed, never discarded even when the Task that will carry it starts with `suggestion: null`.
- If the Task the request was for no longer exists, or its `suggestion` is no longer `null`, by the time the Model Engine's result arrives, the arrival is a no-op on `tasks` (mirrors every other reducer case's "an id matching nothing is a no-op" contract).

**Never:**
- Never add the three persistent failure reasons, the hard timeout, or the abort-and-discard-late-response behavior — Story 6.4.
- Never add "Suggest again" — out of scope for Epic 6 (FR-22 belongs to Epic 2/8 per the architecture spine's requirements table).
- Never change the CSP — `connect-src` already names `https://api.anthropic.com` (Story 1.1).
- Never change `EngineChip`, `CoursePanel`, or `Record` — they already render an `engine: 'model'` `TaskSuggestion` correctly (verify, don't rebuild).
- Never let a second, concurrent Model Engine call exist for the same Task — there is exactly one call per capture by construction (it is kicked off once, synchronously, from the same `createTaskFromText` invocation that creates the Task).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Gate closed (no key, or Cloud Suggestions off) | Capture a Task | Unchanged from today: Task created with the Rule Engine's Suggestion attached synchronously, engine `rule` | No error expected |
| Gate open, Model Engine succeeds | Capture a Task, key + Cloud Suggestions on | Task created with `suggestion: null` and marked pending; shortly after, `suggestion/arrived` attaches the validated/bounded Suggestion, engine `model`; pending clears | No error expected |
| Gate open, Model Engine's call throws/rejects for any reason | Same, but the adapter's own call fails | `suggestion/arrived` attaches the Rule Engine's Suggestion computed at capture time (engine `rule`); no error surfaced anywhere; pending clears | Caught inside the adapter, surfaced as `EngineResult.ok === false, kind: 'transient'` |
| Model Engine's raw response fails the zod schema | A malformed/incomplete JSON object | Treated exactly as a thrown error — `kind: 'transient'`, Rule Engine fallback used | No error expected in the UI |
| Model Engine returns `stop_reason !== 'end_turn'` | e.g. `max_tokens` | Treated as `kind: 'transient'`, Rule Engine fallback used | No error expected in the UI |
| Bounding: an out-of-vocabulary Tag, an unrecognized Priority casing, an overlong Summary | Model returns `["SCHOOL", "urgent"]`, `"High"`, a 200-character summary | Tags: `urgent` dropped, `school` kept, lowercased; Priority: matched to `high` case-insensitively; Summary: capped at `SUMMARY_MAX_LENGTH` on a word boundary | No error — pure bounding |
| Task deleted (or already resolved) before the Model Engine's result arrives | Delete the Task immediately after capture, while the request is still in flight | `suggestion/arrived` is a no-op on `tasks`; the pending flag clears harmlessly | No error expected |
| Exactly one call per capture | Capture one Task with the gate open | The injected fake/engine records exactly one `propose` invocation | N/A — asserted by a test double's call count |

</intent-contract>

## Code Map

- `src/core/constants.ts` -- add `export const MODEL_ENGINE_CALL_SHAPE = { model: 'claude-haiku-4-5', max_tokens: 256 } as const;` with a comment explaining the AD-14 substitution: the architecture spine names "Claude Haiku 5.5" as an unconfirmed OQ-1 placeholder; the real available model used is `claude-haiku-4-5`, which has no `effort`/`thinking` request parameters at all (sending either is a 400) — so "lowest effort, thinking disabled" is satisfied structurally by the model-tier choice, not by request fields, and no `effort`/`thinking` key appears in this constant or the adapter's call.
- `src/core/suggestion.ts` -- add: `EngineResult` type (the exact AD-4 union — `ok: true` with `suggestion`/`engine`, or `ok: false` with `kind: 'transient'`, or `ok: false` with `kind: 'persistent'` and a `reason` union of the three named reasons, unused by any caller until Story 6.4, same precedent as `suggestion/requested` sitting unused since Epic 2); `ModelSuggestionSchema` (a zod object: `tags: z.array(z.string())`, `priority: z.string()`, `summary: z.string()`) describing the raw shape the Model Engine must produce; `boundModelSuggestion(raw: { tags: readonly string[]; priority: string; summary: string }): Suggestion` — a pure function applying every bounding rule in Boundaries, with `engine: 'model'` always on its result.
- `src/core/rule-engine.ts` -- export the existing module-private `capAtWordBoundary` (no behavior change; only its visibility moves) so `boundModelSuggestion` can reuse it instead of a second truncation implementation.
- `src/ports/suggestion-engine.ts` -- new port: `export interface SuggestionEngine { propose(text: string, apiKey: string): Promise<EngineResult>; }`.
- `src/adapters/anthropic-engine.ts` -- new adapter, the only file naming `@anthropic-ai/sdk`: `export function createAnthropicEngine(clientFor: (apiKey: string) => Pick<Anthropic, 'messages'> = (apiKey) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true })): SuggestionEngine`. `propose` builds the client via `clientFor(apiKey)`, calls `.messages.parse({ ...MODEL_ENGINE_CALL_SHAPE, output_config: { format: zodOutputFormat(ModelSuggestionSchema) }, messages: [{ role: 'user', content: <prompt built from `text`> }] })` inside a `try`, checks `stop_reason === 'end_turn'` and `parsed_output !== null`, returns `{ ok: true, suggestion: boundModelSuggestion(parsed_output), engine: 'model' }` on success — anything else (a thrown error, a non-`end_turn` stop reason, a `null` `parsed_output`) returns `{ ok: false, kind: 'transient' }`. The `clientFor` parameter is the seam `tests/unit/anthropic-engine.test.ts` injects a fake client through — the default argument is what `main.tsx` relies on implicitly by calling `createAnthropicEngine()` with no argument.
- `src/app/suggestion-service.ts` -- extract the existing inline `Suggestion` → `TaskSuggestion` wrapping out of `proposeForTask` into an exported `toTaskSuggestion(suggestion: Suggestion): TaskSuggestion` (no behavior change — `proposeForTask` calls it); add `mayAttemptModelEngine(apiKeyStorage: ApiKeyStorage, settingsStorage: SettingsStorage): boolean` (reads both ports fresh and calls `mayUseModelEngine`, per AD-3 "evaluated per request"); add `async function resolveModelSuggestion(engine: SuggestionEngine, apiKey: string, text: string, fallback: TaskSuggestion): Promise<TaskSuggestion>` — calls `engine.propose`, returns `toTaskSuggestion(result.suggestion)` on `ok: true`, else returns `fallback` unchanged. Never throws (the port contract already guarantees `propose` doesn't reject).
- `src/app/store.tsx` -- extend the `suggestion/arrived` action to `{ type: 'suggestion/arrived'; readonly id: string; readonly suggestion: TaskSuggestion | null }`; its reducer case clears the pending flag unconditionally, then — only when `suggestion` is non-`null`, the Task still exists, and its current `suggestion` is still `null` — merges the Task's `suggestion` field (mirrors `mergeOneTask`'s "no match is the identical state object" contract). `StoreProviderProps` gains `apiKeyStorage: ApiKeyStorage`, `settingsStorage: SettingsStorage`, `engine: SuggestionEngine`. `createTaskFromText` branches: if `mayAttemptModelEngine(...)` is false, dispatch `task/created` exactly as today; if true, dispatch `task/created` with the Task's `suggestion` overwritten to `null`, dispatch `suggestion/requested`, then call `resolveModelSuggestion` with the Rule Engine's Suggestion (captured from the Task *before* it was overwritten to `null`) as the fallback, and on resolution dispatch `suggestion/arrived` with the result. The function still returns the Task synchronously either way.
- `src/main.tsx` -- import `createAnthropicEngine`; construct `const suggestionEngine = createAnthropicEngine();` at module scope beside the other adapters; pass `apiKeyStorage`, `settingsStorage`, `engine={suggestionEngine}` into `<StoreProvider>`.
- `tests/unit/suggestion.test.ts` -- add cases for `boundModelSuggestion`'s every bounding rule (Tag dropping/lowercasing, Priority case-insensitive match and default, Summary truncation) and the `EngineResult` type's shape (a compile-time/structural check, not much runtime behavior to assert beyond construction).
- `tests/unit/anthropic-engine.test.ts` -- new; injects a fake `clientFor` returning an object with a stubbed `messages.parse` to prove: a successful, schema-valid response becomes `{ ok: true, ... }` with bounding applied; a thrown error becomes `{ ok: false, kind: 'transient' }`; a non-`end_turn` `stop_reason` becomes `{ ok: false, kind: 'transient' }`; a `null` `parsed_output` becomes `{ ok: false, kind: 'transient' }`; the request object passed to `.parse` carries `MODEL_ENGINE_CALL_SHAPE`'s fields and no `temperature`/`top_p`/`top_k`/`effort`/`thinking` key.
- `tests/unit/suggestion-service.test.ts` (existing or new — verify during implementation) -- `mayAttemptModelEngine` against the four `(hasKey, cloudSuggestions)` combinations via fake storages; `resolveModelSuggestion` against a fake `SuggestionEngine` for both the `ok: true` and `ok: false` branches, asserting exactly one `propose` call and the correct returned `TaskSuggestion`.
- `tests/unit/store.test.ts` -- add reducer cases for `suggestion/arrived` with a non-`null` suggestion: attaches on a matching Task with `suggestion: null`; no-ops when the Task is missing; no-ops when the Task's `suggestion` is already non-`null`.
- `tests/e2e/*.spec.ts` -- no new engine-specific e2e test in this story (there is no way to drive a real or fake Model Engine response from Playwright without a mocked HTTP layer, which is Story 6.6's concern) — existing capture e2e tests must keep passing unchanged, proving the gate-closed path (the only path exercised without a key) is untouched.

## Tasks & Acceptance

**Execution:**
- `src/core/constants.ts` -- `MODEL_ENGINE_CALL_SHAPE` -- the one named constant AD-14 requires.
- `src/core/suggestion.ts` -- `EngineResult`, `ModelSuggestionSchema`, `boundModelSuggestion` -- AD-4's validation/bounding, in `core` because it is pure.
- `src/core/rule-engine.ts` -- export `capAtWordBoundary` -- avoids a second truncation implementation.
- `src/ports/suggestion-engine.ts` -- `SuggestionEngine` port.
- `src/adapters/anthropic-engine.ts` -- the adapter -- the only file naming the SDK (AD-11).
- `src/app/suggestion-service.ts` -- `toTaskSuggestion`, `mayAttemptModelEngine`, `resolveModelSuggestion` -- the testable async orchestration, decoupled from React/dispatch.
- `src/app/store.tsx` -- `suggestion/arrived` payload, `StoreProviderProps` additions, `createTaskFromText` branching -- wires the gate into capture without blocking it.
- `src/main.tsx` -- constructs and threads the real adapter through.
- Unit tests across all of the above -- proves every matrix row without a browser or a network call.

**Acceptance Criteria:**
- Given a key is stored and Cloud Suggestions is on, when I capture a Task, then the Model Engine is attempted first and, on success, its Suggestion is what I review (FR-9).
- Given a Model Engine Suggestion, when it is displayed, then the engine chip reads `M` plus the engine name spelled out, everywhere the proposal appears (FR-11, UX-DR11) — verified by confirming `EngineChip`/`CoursePanel`/`Record` require no change, not by rebuilding them.
- Given a request, when it is issued, then it uses the call shape from `MODEL_ENGINE_CALL_SHAPE`, carries no `temperature`/`top_p`/`top_k`, and sends no `effort`/`thinking` field (AD-14, adapted to the real Haiku-tier model's lack of those parameters — see Code Map).
- Given a response, when it returns, then the adapter validates it against `ModelSuggestionSchema` and bounds it via `boundModelSuggestion` before it becomes a Suggestion (AD-4).
- Given the Model Engine, when it proposes Tags, then it is bound to the same four Tags as the Rule Engine (§13 item 18).
- Given exactly one capture, when it completes, then exactly one API call was made — no batching, no response caching, no retry loop (AD-14, PRD §8).
- Given the call, when it is issued, then it carries `dangerouslyAllowBrowser: true` and the CSP already permits only `https://api.anthropic.com` (AD-11) — verified unchanged, not re-authored.
- Given any engine, when it returns, then it returns an `EngineResult` and throws nothing (AD-4).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 4 findings — high 0, medium 1, low 3, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` The async `createTaskFromText` branch in `app/store.tsx` — the single riskiest piece of code in this story (the two-dispatch sequence, the `apiKey`/`fallback` guard, the `.then()` callback) — had zero test coverage of its actual composition; worse, a planted comment in `tests/unit/store.test.ts` falsely claimed tests existed that proved the synchronous-return property. Fixed by: (1) correcting the misleading comment, and (2) adding `tests/e2e/model-engine.spec.ts` — two real-browser tests that intercept the actual `https://api.anthropic.com/v1/messages` call via `page.route` (no source code mocked) and prove the full composition: the record and cleared field appear before the intercepted (artificially delayed) response resolves; the chip then shows Model Engine on success or Rule Engine on failure. Verified: both tests pass at both bound widths (4/4), and the full suite (405/405) still passes.
  - `[low]` `[patch]` `boundModelSuggestion` capped the Summary without trimming leading/trailing whitespace first, unlike the Rule Engine's equivalent path (`proposeSummary`'s `.trim()` before capping) — a model-returned summary like `"  text  "` would keep its whitespace. Fixed with a one-line `.trim()` before `capAtWordBoundary`.
  - `[low]` `[patch]` `buildPrompt` never told the model the fixed Tag/Priority vocabulary, so an unbriefed response is likely to return free-text values that `boundModelSuggestion` silently drops/defaults — a real but foreseeable degradation, not a defect in what's built. Patched anyway since it's a one-line, zero-risk improvement: the prompt now lists the four Tags and three Priorities explicitly.
  - `[low]` `[patch]` The `if (apiKey !== null && fallback !== null)` guard in `createTaskFromText` was confirmed unreachable as false given today's invariants (traced `captureTask`/`mayAttemptModelEngine`), but if it were ever reached, `suggestion/requested` would already have fired with no matching `suggestion/arrived` ever dispatched — a Task stuck pending forever, violating NFR-6, silently and with no test that would catch it. Patched by inverting the guard into an early branch that always dispatches `suggestion/arrived` (with the fallback) even in that unreachable case, so the pending flag can never get stuck regardless of future changes to either invariant.

## Design Notes

**Why the Rule Engine's Suggestion is computed unconditionally, even when it will be discarded.** `captureTask` already attaches it synchronously with no I/O (Story 2.1) — skipping that call when the gate is open would need a second code path through `core/rule-engine.ts`, just to avoid work that costs nothing and that the fallback needs anyway. Computing it once and holding it is simpler than computing it twice or computing it only conditionally.

**Why `suggestion/arrived` gained a payload instead of a new action type.** The action already exists, already clears the pending flag, and its doc comment in `store.tsx` says it exists "for Epic 6's Model Engine to dispatch around its own call" — this is that call. Widening its payload is smaller than adding a fourth action (`suggestion/model-attached` or similar) that would duplicate the pending-clear logic `suggestion/arrived` already has.

**Why `resolveModelSuggestion` lives in `app/suggestion-service.ts` and not inside `store.tsx`'s `createTaskFromText`.** It needs no `dispatch` and no React — it is `(engine, apiKey, text, fallback) => Promise<TaskSuggestion>`, testable with a fake engine and no store at all. Keeping it there also keeps `suggestion-service.ts`'s existing role intact: "the one module that may address an engine by name" now addresses two.

**Why the model-id/effort/thinking substitution is a Design Note and not a blocking intent gap.** The architecture spine's AD-14 names "Claude Haiku 5.5 planned" as explicitly unconfirmed (PRD OQ-1, "Decisions Deferred to Code"), and the real model that exists today has no `effort`/`thinking` parameters to send — sending them would make every call fail, which is strictly worse than the spine's own intent. Using the real model with no `effort`/`thinking` field satisfies "lowest effort, thinking disabled" by the only means available; this is a single documented substitution, not an ambiguity with more than one defensible reading.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors (including the `core/` purity check — `core/suggestion.ts`'s new zod usage does no I/O and touches none of AD-1's banned globals).
- `npm run test` -- expected: all pass, including every new unit test file.
- `npm run build` -- expected: succeeds; bundle-key scan still finds nothing (no key is ever bundled; it is only ever read from `localStorage` at call time).
- `npx playwright test` (full suite) -- expected: unchanged tests still pass, proving the gate-closed path (the only one reachable without a key) regresses nothing.

**Manual checks (if no CLI):**
- With a real key and Cloud Suggestions on, capture a Task and confirm a Suggestion with the `M` chip appears shortly after the record itself (this requires a real key and is not part of automated verification — Story 6.6 covers the mocked-API proof; a real-key screenshot is Epic 7's NFR-9 artifact, out of scope here).

## Auto Run Result

**Summary:** Added the `SuggestionEngine` port, the Anthropic adapter (zod-validated, bounded response), the AD-14 call-shape constant, and wired capture so the Model Engine is attempted exactly once per capture when the gate is open — falling back to the already-computed Rule Engine Suggestion on any failure, generically for now (Story 6.4 adds persistent-reason classification and the timeout).

**Files changed:** `core/constants.ts` (call shape), `core/suggestion.ts` (`EngineResult`, `ModelSuggestionSchema`, `boundModelSuggestion`), `core/rule-engine.ts` (exported `capAtWordBoundary`), `ports/suggestion-engine.ts` (new), `adapters/anthropic-engine.ts` (new — the only SDK import site), `app/suggestion-service.ts` (`toTaskSuggestion`, `mayAttemptModelEngine`, `resolveModelSuggestion`), `app/store.tsx` (`suggestion/arrived` payload, async capture branch), `main.tsx` (wiring); unit tests across all of the above plus `tests/e2e/model-engine.spec.ts` (new, real-browser proof against an intercepted Anthropic response).

**Review findings breakdown:**
- Patched (4): see Review Triage Log above — a real coverage gap plus a misleading test comment (medium, fixed with a genuine e2e proof against an intercepted real network call); a missing `.trim()` before Summary capping (low); an unbriefed prompt likely to degrade real output quality (low); a latent stuck-pending-forever trap behind an unreachable-today guard (low).
- Rejected: none. Deferred: none.

**Follow-up review recommendation:** `false` — one `medium` patched (not two+), no `high`, and the fix for it (a real end-to-end test against the actual shipped wiring) is itself strong evidence the risk this story carried is now covered rather than merely asserted.

**Verification performed:** `npm run typecheck` (clean), `npm run lint` (clean), `npm run test` (500/500), `npm run build` + bundle-key scan (clean, 14 files), full `npx playwright test` (405/405, including the 4 new model-engine specs at both widths, proving both the success and fallback paths against a real intercepted network call with no source code mocked).

**Residual risks:** None identified beyond what Story 6.4/6.6 are explicitly scoped to add (persistent-reason classification, the hard timeout, HTTP-level mocked fallback tests).
