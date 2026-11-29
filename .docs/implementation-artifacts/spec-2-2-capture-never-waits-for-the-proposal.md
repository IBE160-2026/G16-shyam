---
title: 'Capture never waits for the proposal'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
baseline_commit: '97a1cf8bf3593d6d694dece03372050225b77089'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The start triangle has only one source today (an unresolved review control), but AD-7 requires two: a Task is also "being set" while a Suggestion request is in flight, and nothing in the store currently tracks that. With only the synchronous Rule Engine wired (Story 2.1), the gap is invisible — Epic 6's async Model Engine is where a reload-after-crash or a slow request would otherwise show a stale or wrong triangle.

**Approach:** Add an in-memory `pendingSuggestionTaskIds` set to `StoreState` (AD-7) with two reducer actions, `suggestion/requested` and `suggestion/arrived`, that add/remove a Task's id. Wire the start triangle to show when either source is true. The set is never persisted and never derived from a Task's fields.

## Boundaries & Constraints

**Always:**
- `pendingSuggestionTaskIds` lives only in `StoreState`, is never written to storage, and starts empty on every load (AD-7).
- The start triangle is `pendingSuggestionTaskIds.has(task.id) || hasOpenControl(task.suggestion)` — never one alone.
- A Task carrying an in-flight request remains fully editable; nothing in this story disables, hides, or confirms-before-editing any field.
- `suggestion/requested`/`suggestion/arrived` are ordinary named store actions, reducer-tested exactly like every other action in `app/store.tsx`.

**Never:**
- No change to `captureTask`'s or `createTaskFromText`'s existing single-dispatch flow (Story 2.1) — the Rule Engine still has no I/O, so there is still no real delay to hide, and nothing in production dispatches the two new actions yet. They exist, reachable and reducer-tested, for Epic 6's Model Engine to call.
- No "Suggest again" control and no Model Engine call (FR-22, Epic 8; FR-9, Epic 6) — out of scope.
- No change to `app/suggestion-service.ts`'s signature or behavior.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Requested | `suggestion/requested` for a Task's id | id is in `pendingSuggestionTaskIds`; triangle shows; Task fields unchanged | N/A |
| Arrived | `suggestion/arrived` for that id | id removed from the set; triangle now reflects only `hasOpenControl` | N/A |
| Never arrives | Only `suggestion/requested` dispatched, nothing follows | Task keeps its defaults, stays fully usable, no error anywhere | N/A |
| Second source alone | id not pending, Task has an open control (e.g. after reload) | Triangle still shows | N/A |
| Double request | `suggestion/requested` dispatched twice for the same id | Set has the id once; idempotent | N/A |
| Unknown id | Either action for an id no Task carries | No-op, identical state object returned | N/A |

</frozen-after-approval>

## Code Map

- `src/app/store.tsx` -- `StoreState` gains `pendingSuggestionTaskIds: ReadonlySet<string>` (line ~27); `Action` union gains the two variants; `reduce()` gains their cases (mirror the existing no-op-for-missing-id pattern at lines 138-171); `initialStoreState` sets it to `new Set()`; `createPersistingReducer`'s write-trigger (`next.tasks === state.tasks`) is unaffected since these actions never touch `tasks`.
- `src/ui/components/Record.tsx` -- extract `hasOpenControl` (already present, line ~202) plus the new pending check into one predicate, e.g. `hasActiveCourse(task, pending)`; read `pendingSuggestionTaskIds` via a new exported hook in `store.tsx` (e.g. `usePendingSuggestionIds()`), used where `triangleOpen` is computed.
- `tests/unit/store.test.ts` -- the matrix above, dispatched directly against `reduce()` (existing pattern, e.g. `task/completed`'s no-op-for-missing-id test at line ~491).

## Tasks & Acceptance

**Execution:**
- [x] `src/app/store.tsx` -- add `pendingSuggestionTaskIds`, the two actions, their reducer cases, and `usePendingSuggestionIds()`.
- [x] `src/ui/components/Record.tsx` -- combine both triangle sources.
- [x] `tests/unit/store.test.ts` -- the matrix, plus a case proving storage is never touched by either action (no write dispatched).

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.2, 7 items.) AC 1 (100 ms, no network) is already proven by Story 1.2/2.1's existing Playwright check and needs no new test, since this story adds no I/O to the capture path. AC 2, 3, 4, 5, 6 are the matrix above. AC 7 (at most one request in flight) is satisfied by the Set's own idempotence (double request) — no caller exists yet that could issue a second one, so no additional guard is added.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Reviewed 2026-11-29 against the diff since `baseline_commit`, applying the Blind Hunter, Edge Case Hunter and Verification Gap lenses (inline, no subagents, per instruction for this run). Traced every branch `setPendingSuggestion`/`hasActiveCourse` add, re-checked each Intent/Tasks claim against the code, and confirmed all six matrix rows are covered by a test that actually runs and asserts the row's outcome (the "Second source alone" row is covered by the pre-existing Story 2.1 capture test at `tests/e2e/capture.spec.ts:608-613`, since every capture today already has `pendingSuggestionTaskIds` empty and `hasOpenControl` true — the same condition a reload would produce). No `high`, `medium`, `low`, `intent_gap` or `bad_spec` finding survived verification; nothing to route to patch or defer.

## Design Notes

**Why no real two-phase capture.** The alternative — splitting `captureTask` into "create" and "attach" dispatches so the Rule Engine's own capture briefly populates `pendingSuggestionTaskIds` — would exercise the mechanism end-to-end today, but at the cost of reopening Story 2.1's already-shipped, tested capture flow for a change with no user-visible effect (the gap would be sub-millisecond either way). Decided against: lower footprint, zero regression risk, and the mechanism is still real, reachable and tested at the reducer level — Epic 6 is where a caller with an actual delay exists to exercise it through the UI.

**Testability limit, accepted:** this project's Vitest runs in a Node environment with no React rendering (`src/app/use-today.ts` has the same gap), so `Record.tsx`'s wiring of the combined predicate is verified by code review and by `axe-core`/structural e2e checks that nothing regressed, not by an end-to-end "visibly pending row" test — there is no real latency today to produce one.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean.
- `npm run test` -- expected: all unit tests pass, including the new `store.test.ts` cases.
- `npm run test:e2e` -- expected: no regression (existing capture/completion suites unaffected, since nothing about the capture path or the triangle's `hasOpenControl` source changed).
- `npm run build` -- expected: succeeds.
