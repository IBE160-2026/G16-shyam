# Epic 7 Context: Show where the model wins

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The same measurement harness that already scores the Rule Engine runs the Model Engine over the identical committed Fixture, and the result is a committed, written comparison showing per field where the Model Engine beats the Rule Engine and where it does not — with the ambiguous Fixture entries called out by name, since those are the entries with diagnostic value. This is the highest-value artifact for the 30% process/AI-steering grading weight: it demonstrates where the AI helps instead of asserting that it does. It is deliberately the last thing built inside Tier 2 and the last thing cut if time runs out.

## Stories

- Story 7.1: The harness measures the Model Engine on the same Fixture
- Story 7.2: The comparison is committed
- Story 7.3: The README carries the measured results and the attributed screenshot

## Requirements & Constraints

- FR-21: the harness can run against the Model Engine when an API Key is supplied, producing per-field accuracy directly comparable to the Rule Engine's FR-20 run; with no key, the Model Engine run is skipped with a clear message, never an error.
- NFR-9: the README (or a document it links) must explain in prose the two engine implementations, why they beat rules-only and a local model, the privacy trade-off and consent handling, the measured FR-21 results, and must carry a screenshot or recording of a real Model Engine Suggestion with its attribution chip (FR-11) visible — so the AI feature is visible to a grader with no key.
- NFR-10: every date-dependent run (including the harness) must use the Fixture's fixed reference date (Monday 2026-11-16) through the Clock port, never the system clock, so results are identical on any machine, day, or time zone.
- SM-3 (primary success metric): a committed result exists showing where the Model Engine beats the Rule Engine and where it does not, with ambiguous cases named.
- Counter-metrics that must NOT be optimized or treated as success: SM-C1 (Suggestion acceptance rate — a high rate is equally consistent with a review UI that makes Accept the path of least resistance), SM-C2 (Fixture must not shrink or drift toward easy cases), SM-C3 (Model Engine usage share is not a goal — the Rule Engine serving most Suggestions is itself a success, since it's the path that always works without a key or network).
- FR-19 (Fixture's existence and commitment) is a declared hard prerequisite of this epic — stated explicitly in each story rather than assumed.
- The comparison document and the README must be written in English (project-wide convention: every grader-facing artifact is English; only `.logs/` is Norwegian).
- The harness's API key is a Node environment variable documented in `.env.example`, strictly separate from the app's runtime key entered in Settings and held in browser storage — the harness key is never read by the browser app and never committed.
- The README must not describe the Model Engine's timeout or provider as "measured" or "verified" unless that specific spike (OQ-1) has actually been run.

## Technical Decisions

- The Clock port exposes exactly one operation, `today(): LocalDate`; there are no instants in the domain. The harness injects the Fixture's fixed reference date through this port for every date-dependent run, exactly as the app does — this is what makes harness results reproducible on any machine.
- The harness runs the same code the app runs: `harness/run.ts` imports the Rule Engine and selectors from `src/core/` directly (never a copy), and invokes the Model Engine through the same adapter the app uses, with the same call shape. This is what makes the comparison meaningful — it measures the app's actual behavior, not a parallel implementation.
- The Model Engine call shape is fixed by one named constant both the adapter and the harness read: lowest effort, thinking explicitly disabled, structured output via `output_config.format`, a small `max_tokens`, no `temperature`/`top_p`/`top_k`, exactly one call per capture (or per explicit "Suggest again"). No batching, no caching, no spend-cap machinery.
- Accuracy/comparison output is reported per field — Tags, Priority, parsed due date, Smart List placement — never collapsed into one number; Summary is reported separately and folded into none of them. Failing entries are named, not just scored, so a failure is diagnosable.
- The comparison document is committed at `.docs/results/engine-comparison.md`.
- The Model Engine proposes only the same four Tags the Rule Engine can (`school`, `group`, `work`, `personal`) — no fifth Tag exists for either engine to be scored against.
- The app's key (Settings, browser storage, runtime-only) and the harness's key (Node env var via `.env.example`) are architecturally separate homes; neither lives in the bundle.
- `.env.example` documents `ANTHROPIC_API_KEY` for the harness only, stating explicitly that the app never reads it.

## Cross-Story Dependencies

- Story 7.1 depends on Story 4.1 (FR-19, the Fixture — declared prerequisite), Story 4.2, and Story 6.3.
- Story 7.2 depends on Story 4.1 (FR-19, declared prerequisite) and Story 7.1 (needs both engine runs to write the comparison).
- Story 7.3 depends on Story 5.2 (the README's earlier state, which this story must close out so nothing reads as pending) and Story 7.2 (the committed comparison it reports).
- Story 7.3's screenshot/recording requires a working API Key and at least one real Model Engine call — a prerequisite the story states rather than discovers, per an earlier session's `issues.md` note (2026-11-02).
- This epic is the last built and the last cut inside Tier 2 (after FR-9, FR-17/FR-18, NFR-8), ahead of Epic 8's Tier 3 refinements.
