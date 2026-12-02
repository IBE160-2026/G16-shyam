---
title: 'The harness measures the Model Engine on the same Fixture'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
baseline_commit: '8c974d220d51bc08d99ac4a2cad79b3e4e424c6c'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The harness (`harness/run.ts`) only measures the Rule Engine against the committed Fixture. There is no way to compare the Model Engine's accuracy to the Rule Engine's on identical inputs, which blocks Epic 7's committed comparison (Story 7.2) and the README's measured results (Story 7.3).

**Approach:** Add a second measurement pass to `harness/run.ts` that calls the real `createAnthropicEngine` adapter (the same one the app uses) over every Fixture entry, using an `ANTHROPIC_API_KEY` read from the Node environment, and prints per-field results in the same format as the Rule Engine pass. With no key, the pass is skipped with a plain message — never an error.

## Boundaries & Constraints

**Always:**
- Reuse `createAnthropicEngine` from `src/adapters/anthropic-engine.ts` unmodified — the Model Engine pass must call `engine.propose(entry.text, apiKey)`, the same call the app makes via `resolveModelSuggestion`.
- Inject the Fixture's fixed reference date through the same `Clock` the Rule Engine pass already builds (`clock.today()` from `fixture.referenceDate`) — never the system clock, never a second clock.
- Due date is never Model-Engine-produced (`ModelSuggestionSchema` has no date field) — the Model Engine's due-date field in the report reuses the same `parseDateWord` result as the Rule Engine pass, computed once per entry.
- Tags, Priority, and Smart List placement for the Model Engine pass come from the real `EngineResult.suggestion` when `ok:true`; placement is derived by feeding a probe `Task` built from that Suggestion into the existing selectors, mirroring the Rule Engine pass's probe-building (`harness/run.ts` lines 219-235).
- Read the key via `process.env.ANTHROPIC_API_KEY` directly in `harness/run.ts` (Node-only file, exempt from AD-1) — never via `src/app/use-api-key.ts` (browser-storage path).
- No key present → print a plain, non-error message (house tone: stated plainly, e.g. `noKeyConfigured` in `src/ui/labels.ts`) and skip the Model Engine pass; exit code stays 0 when the Rule Engine floors still pass.
- Update the three static assertions in `tests/unit/harness.test.ts` (currently forbidding any import of `src/adapters/anthropic-engine.ts` or any `fetch(` call from the harness) to permit the harness importing that one adapter — and to confirm the harness still never calls `fetch` directly itself (only through the adapter).
- Cover the "has key" Model Engine measurement path with a mocked-client unit test (inject a stub client via `createAnthropicEngine`'s `clientFor` parameter) rather than a real network call in CI, following the Story 6.6 precedent of every fallback/path being covered by mocked tests. A real end-to-end run (actual network call, real key) is a manual/developer action, not something CI performs.

**Never:**
- Never add a third clock, a second Fixture loader, or a parallel per-field report format — extend the existing `makeReport`/`record`/`printReport` machinery for a second engine's results.
- Never touch anything under `src/core/` (AD-1: no `process`, `fetch`, `Date.now()`, etc. there).
- Never make `tests/unit/harness.test.ts`'s mocked-path tests perform a real network call or require a real API key to pass in CI.
- Never change `fixture/tasks.json`'s committed shape.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Key present, all calls succeed | `ANTHROPIC_API_KEY` set; Fixture's 13 entries | Model Engine per-field report printed in the same format as the Rule Engine's, for the same fields (Tags, Priority, due date, Smart List placement) | N/A |
| No key | `ANTHROPIC_API_KEY` unset/empty | Model Engine pass is skipped; a plain one-line message is printed; Rule Engine pass and exit code are unaffected | N/A — not an error path |
| One Fixture entry's call fails (transient/persistent) | `engine.propose` returns `ok:false` | That entry is recorded as a miss for every Model-Engine-sourced field (Tags, Priority) in the report and named in the "Failed" list, exactly like a wrong-answer Rule Engine entry | Never throws; the harness continues to the next entry |

</frozen-after-approval>

## Code Map

- `harness/run.ts` -- Rule Engine measurement script; add a second pass here. Reuses `fixture.referenceDate`-derived `clock` (lines ~66-70), `printReport` (117-127), and the probe-`Task`-building pattern (204-236) for the new Model Engine pass. npm script: `"harness": "tsx harness/run.ts"`.
- `fixture/tasks.json` -- committed Fixture, `{referenceDate, entries: [{text, tags[], priority, dueDate, placement[]}]}`, 13 entries. Read-only; do not change its shape.
- `src/adapters/anthropic-engine.ts` -- `createAnthropicEngine(clientFor?) => SuggestionEngine`; call via `.propose(text, apiKey)`. Reuse as-is; do not fork its logic.
- `src/ports/suggestion-engine.ts` -- `SuggestionEngine.propose(text, apiKey): Promise<EngineResult>`; `EngineResult` is `{ok:true, suggestion, engine:'model'}` or `{ok:false, kind:'transient'|'persistent', reason?}`.
- `src/core/constants.ts` (lines ~73-84) -- `MODEL_ENGINE_CALL_SHAPE`, `MODEL_ENGINE_TIMEOUT_MS`; read-only reference, no changes.
- `src/core/suggestion.ts` (lines ~115-137) -- `EngineResult`/`Suggestion`/`ModelSuggestionSchema` shapes; confirms due date is never part of a Model Suggestion.
- `src/app/suggestion-service.ts` (lines ~99-109) -- `resolveModelSuggestion(engine, apiKey, text, fallback)`; the app's own call path, to mirror (not import) in the harness.
- `src/ui/labels.ts` (line ~370) -- `noKeyConfigured: 'No API Key is configured.'`; house tone reference for the harness's no-key skip message.
- `.env.example` -- already documents `ANTHROPIC_API_KEY` for the harness; no change needed.
- `tests/unit/harness.test.ts` -- static-import assertions (lines ~41-67) currently forbid importing `adapters/anthropic-engine` or calling `fetch` from the harness; these three assertions must be updated to allow the one adapter import while still forbidding direct `fetch` use. Spawns `tsx harness/run.ts` as a child process and asserts exact stdout for the no-key path (lines ~142-177) — extend this pattern for the new no-key-skip message and for a mocked-key happy-path check.
- `scripts/check-bundle-key.mjs` -- reference for plain `process.env`/Node-only patterns already in house style (no dotenv library in repo).

## Tasks & Acceptance

**Execution:**
- [x] `harness/run.ts` -- add a Model Engine measurement pass (reads `process.env.ANTHROPIC_API_KEY`; skips with a plain message when absent; otherwise calls `createAnthropicEngine().propose(entry.text, apiKey)` per Fixture entry, reuses the existing `clock`/`parseDateWord` result for due date, builds probe `Task`s for placement, and prints a second per-field report via the existing `printReport`) -- implements FR-21 AC1-3
- [x] `tests/unit/harness.test.ts` -- update the three static-import assertions to permit the harness importing `src/adapters/anthropic-engine.ts` while still forbidding direct `fetch(` calls from `harness/run.ts` itself; add a no-key-skip assertion for the new message; add a mocked-client test (via `clientFor`) covering the has-key happy path and a transient/persistent failure path -- implements FR-21 AC2, Story 6.6 mocked-coverage precedent

**Acceptance Criteria:**
- Given an API Key in the environment, when the harness runs against the Model Engine, then it reports the same per-field format over the same Fixture entries as the Rule Engine run (FR-21).
- Given no API Key, when the Model Engine run is requested, then it is skipped with a clear message, not an error (FR-21).
- Given the Model Engine run, when it issues calls, then it goes through the same adapter the app uses, with the same call shape (AD-12, AD-14).
- Given the run, when it resolves dates and placement, then it injects the Fixture's fixed reference date through the Clock port (NFR-10, AD-2).
- Given the harness's key, when it is supplied, then it comes from a Node environment variable documented in `.env.example`, never from browser storage (AD-8).

## Implementation Notes

## Spec Change Log

## Review Triage Log

- **blind-hunter #1** (`harness/run.ts`, Model Engine pass) — Model Engine report never prints a `Summary: not scored against the Fixture` line, unlike the Rule Engine pass. Verdict: `low` — purely cosmetic console-output asymmetry, no functional harm, but the fix is a one-line direct addition. Route: `patch`.
- **blind-hunter #2** (`runModelEnginePass`, `ok:false` branch) — claims an `ok:false` call failure is indistinguishable from a wrong model answer in the report, undermining the harness's diagnostic value. Verdict: `false` — the spec's own I/O & Edge-Case Matrix mandates exactly this: "recorded as a miss ... exactly like a wrong-answer Rule Engine entry." The code matches the frozen intent precisely; a fix here would mean editing the spec, which triage rejects outright.
- **blind-hunter #3** (`runModelEnginePass` for-loop) — sequential `await` per Fixture entry (13 serial calls), no comment on wall-clock/cost. Verdict: `false` — no demonstrated bad outcome; correctness and existing floor behavior are unaffected, and nothing in the spec requires concurrency.
- **blind-hunter #4** (`tests/unit/harness.test.ts`) — test title "never calls engine.propose a real network call — the stub is the only thing reached" reads awkwardly. Verdict: `low` — cosmetic, trivial rename. Route: `patch`.
- **blind-hunter #5** (`tests/unit/harness.test.ts`) — `tsxBinary`/`execSync`/`execFileSync` platform branching duplicated across two tests. Verdict: `low` — reject: unlikely a developer meets this in everyday use, and the fix (extracting a shared helper) is more than a direct correction.
- **blind-hunter #6** (`sprint-status.yaml`) — `last_updated: 12-02-2026 00:00` reads as a placeholder. Verdict: `false` — intentional workflow bookkeeping value in the file's existing `MM-DD-YYYY HH:MM` format, not a code defect.
- **blind-hunter #7** — no comment mapping new code to specific spec ACs beyond the no-key path. Verdict: `false` — vague, no named harm; a documentation preference, not a defect.
- **blind-hunter #8** (`tests/unit/harness.test.ts`) — `fakeClient` stub/cast pattern duplicates `tests/unit/anthropic-engine.test.ts`'s own pattern instead of sharing a helper. Verdict: `low` — reject: unlikely to cause real trouble, and extracting a shared test helper is more than a direct correction.
- **edge-case-hunter #1** (`runModelEnginePass` loop) — a persistent failure on entry 1 isn't short-circuited; all 13 entries still call the adapter. Verdict: `false` — the spec's Matrix explicitly requires "the harness continues to the next entry" on any failure; short-circuiting would violate the frozen intent.
- **edge-case-hunter #2** (`harness/run.ts:396`, entry-point guard) — speculates `import.meta.url` vs `pathToFileURL(process.argv[1]).href` could mismatch on win32 path casing, silently skipping `main()`. Verdict: `false` — verified empirically: the implementation subagent ran `npm run harness` (the exact `tsx harness/run.ts` invocation this project uses) on this Windows machine both with and without a real key, and `main()` executed correctly both times (Rule Engine and Model Engine reports printed). No casing mismatch occurs on the actual invocation path.
- **verification-gap #1** (`runModelEnginePass` report printing, `harness/run.ts:372-376`) — pre-verified: no test protects the documented "never floor-gated" invariant for the Model Engine pass; a regression that added `checkFloor` calls there would pass every existing test green. Verdict: `medium` — real, latent risk to a documented design invariant (FR-21 Boundaries), easy to reintroduce by copy-pasting the Rule Engine pass's pattern, though currently harmless since CI has no `ANTHROPIC_API_KEY` secret. Route: `patch` (add an assertion that `process.exitCode` stays unset and no `Breach:` line prints after a 0/13 Model Engine run).
- **verification-gap other** (`main()` doc comment, `harness/run.ts:379-383`) — the comment claims `main` is exported so the "has key" happy path can be exercised without spawning a child process, but the actual happy-path tests call `runModelEnginePass` directly, never `main()`. Verdict: `low` — the comment overstates what is tested; no behavioral risk, trivial wording fix. Route: `patch`.

## Verification

**Commands:**
- `npm run harness` -- expected: Rule Engine report prints as before; Model Engine report prints (real call, requires the local `.env`'s key) or a plain skip message with no key, exit code 0 either way
- `npx vitest run tests/unit/harness.test.ts` -- expected: all assertions pass, including the updated static-import checks and the new mocked-client Model Engine tests, with no real network call made during the test run

**Manual checks (if no CLI):**
- Confirm the printed Model Engine report never echoes the raw API key or raw request/response bodies to stdout.
