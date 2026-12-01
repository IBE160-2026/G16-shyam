# Epic 5 Context: The grader's clean clone

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Someone who has never seen the project clones it, follows the README, and reaches a running app
with no API key, no account, and no network — and from the same document understands why the AI
decision was made and how consent is handled. This epic carries no new functional requirements; it
delivers the README, `.env.example`, `.gitignore`, and the clean-machine verification that proves
the grader's path actually works rather than being assumed. It is gradeable standalone, with Tiers
2 and 3 unbuilt.

## Stories

- Story 5.1: The README takes a fresh clone to a running app
- Story 5.2: The README explains the AI decision
- Story 5.3: The README carries the architecture section
- Story 5.4: SM-2 is verified on a clean machine

## Requirements & Constraints

- The grader must reach a working app from a fresh clone with no API key, no account, and no
  network — a binary pass/fail, verified on an actual clean machine, not assumed from the code.
- The two engines must be documented as the Rule Engine (guaranteed path) and the Model Engine
  (opt-in upgrade) — never the Rule Engine framed as a fallback, a degraded mode, or a missing
  feature.
- The README must justify the two-engine approach over rules-only and explain why a local
  in-browser model was rejected.
- Privacy and consent must be stated in prose: nothing leaves the device until Cloud Suggestions is
  turned on, the API key is the user's own, and the disclosure precedes the toggle.
- Accessibility language is constrained: say "built to WCAG 2.2 AA, checked with axe-core," never
  claim conformance. WCAG 2.2 AA is a floor, confirmed as the project's target; `axe-core` runs in
  CI at 360 px and 1280 px and catches only a subset of AA — this is evidence, not a conformance
  claim.
- The Model Engine's timeout and provider must never be described as measured, verified, or
  confirmed — that measurement is unresolved and out of this epic's scope.
- The measured engine-comparison results and the Model Engine screenshot are explicitly out of
  scope here: their place in the README is prepared but left empty, because both require a working
  API key and a real call, delivered in a later epic.
- Setup instructions must cover both API-key paths without conflating them (see Technical Decisions
  below) and must document that no secret is committed anywhere in the repository.
- The Fixture's committed path and the measurement-harness command must be named in the README, so
  the grader can locate and run the correctness measurement described elsewhere.
- CI must run with no API key and no network and must still pass — this is the mechanical proof of
  the clean-clone claim, not a narrative about it.
- Every artifact a grader reads (README included) is written in English.
- Every flow — including the accept/edit/reject review interaction — must be usable at 360 px and
  1280 px viewport width with no horizontal scrolling, and this is demonstrated at both widths as
  part of the clean-machine verification.
- The README must name the Node version floor and the recommended version, consistent with the
  project's declared engine range and version file, so an unsupported Node major fails with a clear
  message rather than silently.

## Technical Decisions

- **Two keys, two runtimes, never conflated.** The app's API key is entered in Settings at runtime,
  held in browser storage, never read from a build-time variable, never present in the built
  bundle, and never logged. The harness's key is a plain Node environment variable. `.env.example`
  documents only the harness's variable and states in as many words that the app never reads it.
  The adapter that calls the model provider is constructed with its key by the composition root
  (the browser entry point or the harness entry point) and never reads `localStorage` or
  `process.env` itself, so the one shared adapter code never becomes runtime-dependent.
- **Secret hygiene is mechanically checked, not just reviewed.** `.gitignore` excludes `.env` and
  any real key file. CI greps the built bundle for an API-key pattern and fails if one is found —
  this is the strongest secret claim in the project, and it is checked rather than merely asserted
  in prose.
- **One CI workflow is the gate for everything in this epic.** It runs on every push: typecheck,
  lint, the automated test suite, Playwright with `axe-core` at 360 px and 1280 px, the measurement
  harness, and the bundle secret-grep — all with no API key and no network. This is the mechanical
  proof of grader runnability, not a claim resting on documentation alone. Installs use a committed
  lockfile with exact versions (no caret ranges, to avoid silently floating the pinned TypeScript
  version past the toolchain's lint-chain compatibility). CI selects the Node version from the
  project's committed version file, so CI and a grader following the README run the same major
  version.
- **The app never shows the grader a blank page.** Combined with the no-error-state and
  no-logging rules elsewhere in the system, an uncaught render error must not become a white screen
  with nothing visible and no console open — this bears on what "reaches a running app" means
  during clean-machine verification.
- **The architecture section pasted into the README** comes from a separate source file that must
  have its frontmatter stripped, its top heading demoted one level, and its internal link to the
  architecture spine repointed so it resolves correctly from the repository root (it currently
  resolves incorrectly as pasted). The README must read as one document in one language end to end,
  with no duplicated section, once setup, the AI decision, and the architecture section are all
  present.
- **No manual accessibility audit, screen-reader certification, or formal conformance statement**
  is in this project's scope — only the floor-plus-mechanical-check framing above.

## Cross-Story Dependencies

- Story 5.1 depends on the measurement-harness story in the prior epic (names the Fixture's path
  and harness command, which must already exist to be documented accurately).
- Story 5.2 depends on Story 5.1 (builds on the same README).
- Story 5.3 depends on Story 5.2 (appends the architecture section to the same document).
- Story 5.4 depends on both Story 5.1 and Story 5.3 (verifies the completed README and the clean-run
  claims end to end, including the CI accessibility checks and the bundle secret-grep).
- This epic's README sections on measured results and the Model Engine screenshot are placeholders
  only: the content that fills them belongs to a later epic that has a working API key and makes a
  real call. Do not attempt to populate those sections from within this epic.
- The "bring your own key" capability (Settings key entry, Cloud Suggestions consent toggle) is a
  later epic's scope; this epic only documents the key-handling design, it does not implement the
  Settings UI.
