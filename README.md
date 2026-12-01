# To-Do-List

One typed sentence becomes a Task. A responsive PWA, browser-local, with a rule-based and a
model-based Suggestion Engine behind one port. No backend.

Course: IBE160 Programmering med KI, Høgskolen i Molde, høsten 2026. Author: Shyam Chandra K C.

## Prerequisites

- Node `^22.13.0 || ^24.0.0 || >=26.0.0` (the exact range in `package.json` `engines`).
- Recommended: Node 26, the major pinned in `.nvmrc`. If you use `nvm`, `nvm use` picks it up
  automatically.

Running `npm ci` on an unsupported Node major fails fast with an `engine-strict` error naming the
required range above (`.npmrc` sets `engine-strict=true`) — that failure is expected, not a bug.

## Setup

```
npm ci
```

Installs exact versions from the committed lockfile. No API key, account, or network access
beyond the npm registry fetch is needed.

## Run

For local development:

```
npm run dev
```

For a production-like run:

```
npm run build
npm run preview
```

Either path reaches a running app with no API key, no account, and no network required.

## API keys

Two separate keys exist in this project, and they are never the same thing:

- **The app's own key** is entered by the user in Settings at runtime and held in the browser's
  local storage. The app never reads an environment variable or any build-time value for it.
- **The measurement harness's key** is the `ANTHROPIC_API_KEY` Node environment variable,
  documented in `.env.example`. It is reserved for the harness process described below, never read
  by the app itself, and it is optional — the harness runs the Rule Engine with no key and no network.

## Measuring Rule Engine accuracy

```
npm run harness
```

Runs the committed Fixture at `fixture/tasks.json` through the Rule Engine directly and prints an
accuracy report, with no API key and no network required.

## AI decision

### Two engines, one interface

v1 ships two Suggestion Engine implementations behind a single interface: a Rule Engine and a Model
Engine. The Rule Engine is the guaranteed path — it is deterministic, needs no key and no network,
and is the only engine a grader exercises by default. The Model Engine is an opt-in upgrade: when the
user supplies their own API key and turns Cloud Suggestions on, Suggestions can come from a hosted
language model instead. Neither is a fallback or a degraded mode for the other — the Rule Engine
keeps working exactly as before whether or not the Model Engine is enabled, and if the Model Engine
is unavailable, slow, or fails for any reason, the Rule Engine simply serves the Suggestion with no
error shown to the user.

### Why two engines, and why not a local model

A rules-only Suggestion Engine was, and remains, a legitimate v1 on its own — it is fully gradeable
with no API key and no network. The two-engine shape exists because course feedback sanctioned
exactly this lift in place of other scope that was cut: add one optional language model for
Suggestions, with the rule engine continuing to run underneath it. So the Model Engine is an uplift
over a sufficient baseline, not a necessity the product is missing without it.

A local, in-browser language model was considered and rejected for v1. Research into that approach
found a live, unfixed crash in the combination of ONNX Runtime Web and Safari's WebGPU
implementation, which made it an unreliable choice for a grader's machine. The opt-in, key-based
Model Engine avoids that failure mode entirely, at the cost of needing a network call and the user's
own key.

### Privacy and consent

Task data stays on the device by default. No task text leaves the device unless the user turns Cloud
Suggestions on, and that control states what will happen — that task text will be sent to the model
provider under the user's own API key — before it can be enabled, not after. Turning Cloud
Suggestions off stops all outbound requests immediately. The app never has its own key baked in —
the key used is always the one the user entered themselves. No analytics, telemetry, or
third-party scripts are part of v1.

### Provider and timeout (provisional)

The Model Engine is planned to call Claude Haiku 5.5, confirmed only after a latency spike (OQ-1, an
open research question on provider latency) is run — this has not happened yet, so the provider
named here is a plan, not a measured result. If that spike finds the latency unacceptable, OpenAI's
cheapest nano-tier model is the documented fallback behind the same interface. The Model Engine also
has a hard timeout, after which the Rule Engine serves the Suggestion instead; its value is
provisionally 10 seconds, and that number is explicitly unverified, not measured or confirmed,
pending the same latency spike.

### Accessibility

The app is built to WCAG 2.2 AA, checked with axe-core. This is a floor and a mechanical check, not a
certified conformance claim — there is no manual accessibility audit or screen-reader certification
in this project's scope.

### Measured engine comparison

_Empty for now._ This section is reserved for the measured comparison between the Rule Engine and the
Model Engine (FR-21, the comparison between the two engines' accuracy). Producing it needs a real
API key and a real call to the model provider, outside this epic's scope — it is filled in Epic 7.

### Model Engine Suggestion (screenshot)

_Empty for now._ This section is reserved for a screenshot or recording of a Model Engine Suggestion,
attributed as such, so the AI model is visible without anyone needing their own key. It stays empty
for the same reason as above, and is filled in Epic 7.
