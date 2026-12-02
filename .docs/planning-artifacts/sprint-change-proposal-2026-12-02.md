# Sprint Change Proposal — 2026-12-02

## 1. Issue Summary

PRD §4.2/§12 OQ-1, `ARCHITECTURE-SPINE.md` AD-14, and `README.md` all still describe the Model Engine
provider as "Claude Haiku 5.5, planned, confirmed only after the OQ-1 latency spike." This has been
stale since Story 6.3: that story's implementation discovered `claude-haiku-5-5` does not exist as a
callable model, and substituted the real, available model, `claude-haiku-4-5` — documented in
`src/core/constants.ts`'s `MODEL_ENGINE_CALL_SHAPE` comment and `spec-6-3`'s Design Note. Every real
Model Engine call since (Story 6.3 onward, including Story 7.2's measured comparison and Story 7.3's
screenshot) has used Haiku 4.5. The locked planning documents were never updated to match.

**Evidence:** `src/core/constants.ts:64-73`; `.docs/implementation-artifacts/spec-6-3-...md:59,116`;
real harness/screenshot runs this session, all answered by `claude-haiku-4-5`.

**Category:** Technical limitation discovered during implementation (a planned model name turned out
not to exist), already resolved in code — the documents just never caught up.

## 2. Impact Analysis

- **Epics:** None. No epic scope, story, or MVP change — the product behavior is unchanged; this
  corrects documentation to match an already-shipped decision.
- **Stories:** None need reopening. Stories 6.3, 7.1, 7.2, 7.3 already built and measured against the
  real model; nothing they did needs redoing.
- **Artifact conflicts:**
  - PRD §4.2 (provider paragraph), §12 OQ-1 (spike config, status note, pass/miss branches), OQ-2
    (resolution text), §13 traceability row 12 — all name Haiku 5.5 as planned/unconfirmed.
  - `ARCHITECTURE-SPINE.md` AD-14 and its Deferred-section entry — same.
  - `README.md`'s "Provider and timeout (provisional)" section — same.
  - Not affected: `epics.md`, `DESIGN.md`, `EXPERIENCE.md` (no Haiku mention).
  - Flagged, not fixed now: `.docs/planning-artifacts/spikes/oq1-model-engine-latency/` (README +
    `oq1-latency-spike.mjs`) still targets `claude-haiku-5-5` with `effort`/`thinking` params that the
    real model rejects (400). This is an unrun, throwaway research script — nothing depends on it
    today, and OQ-1's timeout question stays open either way. Recorded in `issues.md` as a follow-up
    for whoever next runs OQ-1, rather than rewritten here.
- **Technical impact:** None — no code changes. Pure documentation reconciliation.

## 3. Recommended Approach

**Option 1 — Direct Adjustment.** Edit the four locked/non-locked documents' text in place to state
the already-made decision accurately. Effort: **Low**. Risk: **Low** (text-only, no code or test
impact, verified against the actual shipped constant).

Options 2 (rollback) and 3 (MVP review) are not viable or relevant — nothing needs undoing, and MVP
scope is untouched.

**Selected: Option 1.**

## 4. Detailed Change Proposals

### PRD — `prds/prd-To-Do-List-2026-10-31/prd.md`

**§4.2, line 214 — Provider paragraph**

OLD:
> **Provider.** Claude Haiku 5.5 is planned, **confirmed only after the OQ-1 latency spike**. If
> measured latency at lowest effort is unacceptable, **OpenAI's cheapest nano-tier model is the
> fallback** behind the same interface...

NEW:
> **Provider.** Claude Haiku 5.5 was planned here but does not exist as a callable model; Story 6.3's
> implementation discovered this and substituted the real, available Haiku-tier model, **Claude Haiku
> 4.5**, which every Model Engine call has used since (confirmed, not planned — see
> `src/core/constants.ts`'s `MODEL_ENGINE_CALL_SHAPE`). The provider is therefore settled by technical
> necessity rather than by OQ-1's latency measurement; **OQ-1 now measures only Haiku 4.5's real
> latency, to set NFR-2's timeout** (§12). If a future measurement against Haiku 4.5 is unacceptable,
> **OpenAI's cheapest nano-tier model remains the documented fallback** behind the same interface...
> *(rest of paragraph unchanged)*

**§12 OQ-1, lines 739-754 — Spike configuration**

OLD: `model: claude-haiku-5-5`, `output_config.effort: "low"`, `thinking: {"type": "disabled"}` (OQ-2)...

NEW:
> **Spike configuration**, updated 2026-12-02 after Story 6.3 found `claude-haiku-5-5` does not exist
> as a callable model: `model: claude-haiku-4-5` (AD-14's substitution), structured output via
> `output_config.format`, a small `max_tokens`, and no `temperature`, `top_p` or `top_k`. No `effort`
> or `thinking` field — Haiku 4.5 has neither parameter; sending either is a 400, so "lowest effort,
> thinking disabled" is satisfied structurally by the model-tier choice (see
> `src/core/constants.ts`). This retires OQ-2's effort/thinking comparison below, which no longer
> applies to the real model.

Also update the `742` "Blocks" line: provider choice is no longer blocked by OQ-1 — only NFR-2's
timeout and FR-8's pending-state UX remain blocked.

**§12 OQ-1, lines 758-770 — Status + Pass/Miss**

OLD "Status 2026-11-22" paragraph and Pass/Miss branches describe the provider as still pending the
spike.

NEW: Status becomes "2026-12-02: the provider half is resolved (Haiku 4.5, by technical necessity —
§13 item 12 closes); the timeout half is still open, pending a real measurement against Haiku 4.5."
Pass branch becomes "NFR-2's timeout is set to 6 s (provider is Haiku 4.5 either way)"; Miss branch
drops the "Claude is kept" framing (already true, not conditional) and keeps "NFR-2's timeout is set
to 10 s."

**§12 OQ-2, lines 774-778**

OLD: "RESOLVED 2026-11-14. It can, on Haiku 5.5, via `thinking: {...}`..."

NEW: "RESOLVED 2026-11-14 for the planned Haiku 5.5; superseded 2026-12-02 — Haiku 5.5 never existed
as a callable model. The real model, Claude Haiku 4.5, has no `effort`/`thinking` parameter at all;
sending either is a 400. 'Lowest effort, thinking disabled' is satisfied structurally by the
model-tier choice (AD-14). Nothing remains for OQ-1 to measure on this axis."

**§13, line 831 — traceability row 12**

OLD: `Haiku 5.5 planned, OpenAI the fallback...` / `**Open — OQ-1 spike**; bar set 2026-11-14`

NEW: `Haiku 4.5 confirmed (Haiku 5.5 does not exist as a callable model — Story 6.3), OpenAI the
fallback behind the same interface; the spike's pass bar now measures only the timeout, not the
provider` / `**Closed** (provider), 2026-12-02; **Open — OQ-1 spike** (timeout only)`

### Architecture — `ARCHITECTURE-SPINE.md`

**AD-14, after line 384 (end of the Rule bullet) — new bullet**

> - **Substitution, discovered in Story 6.3:** Claude Haiku 5.5, named above and in PRD §4.2/OQ-1,
>   does not exist as a callable model. The real, available Haiku-tier model is `claude-haiku-4-5`,
>   which has no `effort` or `thinking` request parameter at all — sending either is a 400. "Lowest
>   effort, thinking disabled" is therefore satisfied structurally, by the model-tier choice itself,
>   not by a request field. Every Model Engine call has used `claude-haiku-4-5` since Story 6.3; this
>   is the confirmed provider, not a pending one.

**Deferred section, lines 702-704**

OLD: "**The Model Engine provider.** Claude Haiku 5.5 planned, an OpenAI nano-tier model the
fallback..."

NEW: "**The Model Engine provider — resolved.** Claude Haiku 4.5, not the planned-but-nonexistent
Haiku 5.5 (AD-14's substitution, Story 6.3); an OpenAI nano-tier model remains the documented
fallback..."

### README.md — "Provider and timeout (provisional)"

OLD: "The Model Engine is planned to call Claude Haiku 5.5, confirmed only after a latency spike
(OQ-1...) is run — this has not happened yet, so the provider named here is a plan, not a measured
result."

NEW: "The Model Engine calls Claude Haiku 4.5. Architecture planning named Claude Haiku 5.5 instead,
but that model does not exist as a callable model — Story 6.3 discovered this during implementation
and substituted Haiku 4.5, which every real call has used since; this is the confirmed provider, not
a plan pending a spike." *(timeout sentence unchanged, still provisional/unmeasured, now phrased as
"pending a latency spike against Haiku 4.5 (OQ-1)")*

## 5. Implementation Handoff

**Scope: Minor.** Direct implementation, no new stories, no backlog reorganization. I (the agent in
this session) apply all edits above directly after your approval, then:
- Add one follow-up line to `.logs/shyam-chandra-k-c/issues.md` for the spike script's stale model
  config (flagged, not fixed).
- Commit the three document edits plus this proposal directly to `main` (no story branch — this is
  documentation reconciliation, not a product story).
- Run `npm run lint`/`tsc`/`vitest` as a sanity check (no code touched, so no change expected).

**Success criteria:** No document describes Claude Haiku 5.5 as the provider going forward except as
historical context explaining the substitution; Haiku 4.5 is stated as confirmed everywhere it
matters; OQ-1's remaining open scope is clearly just the timeout measurement.
