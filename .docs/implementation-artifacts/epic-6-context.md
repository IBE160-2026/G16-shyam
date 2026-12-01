# Epic 6 Context: Bring your own key

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The user supplies their own Anthropic API Key, is told plainly what turning on Cloud Suggestions
means before they can enable it, and only then does the next proposal come from the Model Engine.
Every failure mode — offline, timeout, rate limit, a rejected key, exhausted quota, or an
organization that forbids browser calls — must fall back to a Rule Engine Suggestion with no error
surfaced anywhere in capture or review; only a *persistent* failure surfaces at all, and only in
Settings. This epic is what makes the Model Engine real rather than theoretical: it is the
precondition for Epic 7's measured comparison, and it is the privacy and cost boundary the whole
product promises (task text never leaves the device without explicit, informed consent).

## Stories

- Story 6.1: Save and clear my own API Key
- Story 6.2: Turn on Cloud Suggestions, having been told what it means
- Story 6.3: The Model Engine proposes, and the chip says so
- Story 6.4: Every failure is silent, and the Rule Engine serves
- Story 6.5: Settings explains a persistent failure, and only Settings
- Story 6.6: Every fallback path is covered by mocked tests

## Requirements & Constraints

- The API Key is entered in Settings, stored on-device, and survives a reload; clearing it returns
  the app to Rule-Engine-only operation with no further network requests. It is never written to the
  repository, never present in any committed file, and never present in the built bundle.
- Cloud Suggestions defaults to off on first run, even when a key is already present. Saving a key
  never turns it on; the consent control and its disclosure appear beside the key field only once a
  key exists, still off. The disclosure states that task text will be sent to the Anthropic API, that
  the key is the user's own, and that the Rule Engine remains the fallback. Clearing and re-saving a
  key never re-enables Cloud Suggestions if the user had turned it off.
- The Model Engine is attempted only when both a key is present and Cloud Suggestions is on,
  evaluated per request against current state — turning it off stops outbound requests immediately,
  never "after a reload."
- Every Suggestion is attributed to the engine that produced it, visible wherever it appears.
- Failures split into two kinds, both silent in capture and review:
  - *Transient* (offline, timeout, rate limit, any other temporary API error, or a response failing
    validation): a Rule Engine Suggestion is produced, nothing is recorded as unavailable, and the
    next capture attempts the Model Engine again.
  - *Persistent* (invalid/rejected key, exhausted credit or quota, or an organization that forbids
    browser calls entirely — a real case: a zero-data-retention or Compliance-API account returns a
    `401` naming the organization's CORS policy on an otherwise-valid key, and no retry or new key
    from that organization clears it): a Rule Engine Suggestion is produced with no error anywhere in
    capture or review, and the reason is persisted for Settings alone.
  - These three persistent reasons must be worded apart from one another, and the organization-policy
    reason in particular must read differently from a rejected key — the key is valid and nothing the
    user does to it will help.
- Settings is the *only* place any engine failure is ever visible — no popup, banner, toast or badge
  elsewhere — and it states, plainly and non-alarmingly: that the Model Engine is not being used, the
  reason, and that the Rule Engine is serving normally. It clears itself once the cause resolves, with
  nothing to dismiss. The Rule Engine must never be framed as degraded or a fallback in UI copy.
- A hard timeout aborts an in-flight Model Engine request and resolves with the Rule Engine's
  Suggestion; a response arriving after that is dropped unwritten, unattributed, unlogged. The timeout
  value is provisional (10 s) because it is not yet measured — code and tests must say so, never
  describe it as measured or confirmed.
- Every enumerated failure mode needs an automated test against a mocked Anthropic API asserting a
  Rule Engine Suggestion with no user-facing error; the whole suite runs with no API key and no
  network, in CI and on a grader's machine. A separate test asserts that with Cloud Suggestions off,
  no request containing task text is issued under any code path.

## Technical Decisions

- `SuggestionService` (`src/app/suggestion-service.ts`) is the only route from the app to an engine.
  It owns the consent gate, engine selection, the timeout, failure classification, fallback, and
  engine attribution. No `src/ui/` module imports an engine implementation directly. At most one
  request is in flight per Task. The consent precondition is one pure predicate in `core`,
  `mayUseModelEngine(hasKey, cloudSuggestions)`, with no other expression of that logic anywhere.
- Saving or clearing the API Key writes only `todo.apikey.v1`, never `todo.settings.v1` (which holds
  the Cloud Suggestions flag) — this is what makes "saving a key never enables consent" and "clearing
  and re-saving does not re-enable it" true structurally rather than by convention.
- Every `SuggestionEngine` implementation (Rule and Model) returns an `EngineResult` and throws
  nothing: `{ ok: true, suggestion, engine: 'rule' | 'model' }`, `{ ok: false, kind: 'transient' }`,
  or `{ ok: false, kind: 'persistent', reason: 'invalid_key' | 'quota_exhausted' | 'org_forbids_browser' }`.
  Any `stop_reason` other than `end_turn` is treated as failure. The adapter validates the response
  against the zod schema in `core/suggestion.ts` and bounds it before returning: Summary truncated to
  a named maximum, Tag count/length bounded, Tags lowercased, any Tag outside the four allowed Tags
  dropped, Priority compared case-insensitively. A response failing validation is a transient failure,
  never an exception.
- The timeout is read from one named constant `MODEL_ENGINE_TIMEOUT_MS` in `core/constants.ts`
  (currently 10_000, commented as provisional/unmeasured), never inlined. The request carries an
  `AbortSignal`; the timeout aborts it.
- The only network request the app may ever issue goes to the Anthropic API from
  `src/adapters/anthropic-engine.ts`, only when a key is present and Cloud Suggestions is on, carrying
  `anthropic-dangerous-direct-browser-access: true` set by the browser composition root (the Node
  harness does not set it). This is enforced mechanically by a build-injected CSP `connect-src`
  limited to that single host. The provider's name appears in exactly one string constant in
  `src/ui/labels.ts`.
- Every Model Engine request uses the lowest available effort, thinking explicitly disabled,
  structured output via `output_config.format`, a small `max_tokens`, and no `temperature`/`top_p`/
  `top_k` — one named constant shared by the adapter and the harness. Exactly one call per capture (or
  per explicit "Suggest again"); no batching, no response caching, no retry loop.
- Persistence: `localStorage` only through the synchronous port `src/adapters/local-storage.ts`.
  Three keys, never conflated: `todo.tasks.v1`, `todo.settings.v1` (retention window, Cloud
  Suggestions state, the persisted engine-failure reason), `todo.apikey.v1`. Storage operations return
  a `StorageResult` and never throw; an unavailable/over-quota store leaves the app usable in memory
  for the session and reports only in Settings.
- The reducer in `src/app/store.tsx` is the single writer to storage; every mutation is a named
  action. An async engine result arrives as a dispatched action merged into current state, never
  overwriting a snapshot taken before the await.
- CI greps the built bundle for an API-key pattern and fails if one is found; this is the mechanical
  backstop for the "never in the bundle" rule.

## UX & Interaction Patterns

- Settings (`m8`/`d7`/`d8`) is the only surface where any engine state or key/consent control is ever
  shown — it carries the key field, the Cloud Suggestions toggle with its disclosure, and the
  persistent-failure status.
- The engine chip — a small box carrying `R` or `M` plus the engine name spelled out — appears
  wherever a Suggestion is shown, in review and in Task detail, so the user sees the active engine in
  use rather than only reading about it.
- Key flow (UJ-4): save key → Cloud Suggestions control appears beside it, still off, with its
  disclosure → user reads it and turns it on → the next proposal is chip-attributed to the Model
  Engine. Capture must feel identical and never visibly wait on the network.
- The Rule Engine is never presented in copy as a fallback, a degraded mode, or a missing feature —
  it is the guaranteed path, and the one a grader without a key always exercises (UJ-3).
- A grader with no API key opens Settings and reads, as a plain fact, that no key is configured and
  the Rule Engine is serving on this device — stated neutrally, not as an error.

## Cross-Story Dependencies

- Story 6.1 depends on Story 2.6 (the Settings surface it extends). Stories 6.2–6.6 chain in order
  within the epic (6.2 needs 6.1's key; 6.3 needs 6.2's consent gate; 6.4 needs 6.3's success path;
  6.5 needs 6.4's persisted failure reason; 6.6 needs 6.4 and 6.5's failure paths to test against).
- The epic as a whole depends on Epic 2 for `SuggestionService` and the port it plugs into; cutting
  Epic 6 leaves Epics 1–5 whole, since the Rule Engine was never built as a fallback *for* it.
- Epic 7 (the measured engine comparison) depends on this epic's adapter and cannot proceed without
  it — but nothing in Epic 6 depends on Epic 7.
