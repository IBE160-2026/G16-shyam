# To-Do-List

Try my To-Do-List Application here:

[g16-shyam-59ar.vercel.app](https://g16-shyam-59ar.vercel.app)

[view source code] [github.com/IBE160-2026/G16-shyam.git](https://github.com/IBE160-2026/G16-shyam.git)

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

The Model Engine calls Claude Haiku 4.5. Architecture planning named Claude Haiku 5.5 instead, but
that model does not exist as a callable model — Story 6.3 discovered this during implementation and
substituted Haiku 4.5, which every real call has used since; this is the confirmed provider, not a
plan pending a spike. If a future measurement finds Haiku 4.5's latency unacceptable, OpenAI's
cheapest nano-tier model is the documented fallback behind the same interface. The Model Engine also
has a hard timeout, after which the Rule Engine serves the Suggestion instead; its value is
provisionally 10 seconds, and that number is explicitly unverified, not measured or confirmed,
pending a latency spike against Haiku 4.5 (OQ-1).

### Accessibility

The app is built to WCAG 2.2 AA, checked with axe-core. This is a floor and a mechanical check, not a
certified conformance claim — there is no manual accessibility audit or screen-reader certification
in this project's scope.

### Measured engine comparison

Both engines were run against the committed Fixture (`fixture/tasks.json`, 13 hand-written entries,
fixed reference date) with `npm run harness`, plus one real call per entry to the same adapter the
app uses, to see what the Model Engine actually proposed. The Rule Engine scores 100% on every scored
field; the Model Engine scores 61.5% on Tags, 61.5% on Priority, and 61.5% on Smart List placement
(due date is not a Model Engine measurement — it never proposes one). That is expected: the Fixture
was built from the Rule Engine's own keyword tables, so it measures how well the Model Engine's
free-form judgment reproduces one literal rule set, not which engine understands tasks better in
general. Of the Model Engine's 10 field-level mismatches, 6 are genuinely ambiguous judgment calls
(for example, whether a deadline several days out deserves `high` priority over `medium`); the other
4 are a repeatable pattern, split between not treating literal "today"/"tomorrow" phrasing as
elevating priority the way the Rule Engine's keyword table does (3 cases) and tagging beyond the
Fixture's single-tag convention (1 case). These are one-time measured numbers from a model call with
no fixed `temperature`, not a live benchmark — a re-run is expected to land in the same range, not
reproduce every value exactly. Full breakdown, every disagreement named, and the reasoning behind each
one: [`.docs/results/engine-comparison.md`](.docs/results/engine-comparison.md).

### Model Engine Suggestion (screenshot)

![A captured Task, ](.docs/results/model-engine-suggestion.png)

A real Suggestion from the Model Engine, via the user's own API key with Cloud Suggestions on,
captured against the running app — not a mock. The task row on the left shows the capture as it
normally appears (due date, priority, and that no Tag was applied yet); the course panel on the
right shows the chip reading "Model Engine" rather than "Rule Engine" (FR-11), which is the only
visible difference between a Suggestion either engine can produce. Nothing is applied until the user
acts on one of the per-field Punch, Edit, or Strike controls, or the Punch all / Strike all shortcuts
shown at the bottom.

## Architecture

### The constraint that shaped everything

This application has no server. That is not a simplification — it is the requirement the whole design
answers to. The deliverable has to run from a fresh clone with no API key, no account, no network,
and no backend, because that is how it gets graded. Every architectural choice below either serves
that or was rejected for failing it.

The obvious consequence is that tasks live in the browser. The less obvious one is that the
*intelligence* has to work without a network too, which is why there are two Suggestion Engines
instead of one.

What the app does, in one sentence: when you type a task, it proposes a set of tags, a priority, and
a one-line summary, and you accept, edit, or reject each of the three separately — nothing is filed
until you do.

The sections that follow cover the two engines and why both exist, the privacy trade-off and how
consent works, the shape of the code and how it is tested, where the keys live, and what is still
open.

### The two engines, in the architecture

Behind that accept-edit-reject step sit two implementations of the same interface:

- **The Rule Engine** is a keyword classifier. It is a pure function of the task text and the due
  date: no network, no key, no configuration, the same answer every time. It is the guaranteed path,
  and the only one a grader exercises by default.
- **The Model Engine** calls the Anthropic API with your own key, and only after you have explicitly
  turned Cloud Suggestions on.

They are not a primary and a fallback in the usual sense. The Rule Engine is not a degraded mode — it
is the path that always works, and the Model Engine is an opt-in upgrade on top of it.

### Why these two, and not the alternatives

**Why not rules only?** A keyword classifier handles the clear cases well and the ambiguous ones
badly, and the ambiguous ones are where a task manager earns trust. Shipping both lets the project
*measure* the difference instead of asserting it.

**Why not a model running locally in the browser?** We investigated this and rejected it on evidence,
not taste: we found a live, unfixed crash in ONNX Runtime Web on Safari's WebGPU backend. Shipping an
AI feature that breaks on iPhones was not an acceptable trade for avoiding an API call.

**Why a hosted model with the user's own key?** Because it keeps the project's cost at zero and the
grader's at zero, and because it makes the privacy question honest: the key is yours, in your
browser, pasted in by you.

#### When the Model Engine fails

If the Model Engine fails for any reason, the Rule Engine serves the suggestion and **nothing in the
capture or review flow says so**: no error, no banner, no toast, no spinner. A failure you can do
something about — a rejected key, an exhausted quota, an organization that forbids browser calls —
shows up as a plain status in Settings, and nowhere else.

That last failure mode is worth naming, because it surprised us. An Anthropic account under zero data
retention, or one using the Compliance API, cannot call the API from a browser *at all*: a perfectly
valid key returns `401` with "CORS requests are not allowed for this Organization", and the
restriction is inherited from a parent enterprise organization, so a user can hit it without having
configured anything. Clearing it would require a backend. For those users the Rule Engine is the
permanent path, and the Settings copy says that the organization does not allow Cloud Suggestions,
instead of reporting a fault they could chase.

### The privacy trade-off, and how consent works

Task text is the only thing that can ever leave the device, and it does so only if you decide it may.

Cloud Suggestions are **off on first run even when a key is already saved**, and saving a key never
turns them on. The moment you save a key, the toggle appears beside it — still off — with a
disclosure stating that task text goes to the Anthropic API, that the key is your own, and that the
Rule Engine keeps serving suggestions. Turning it back off stops all outbound requests immediately,
under every code path.

The trade-off is real and worth stating plainly instead of minimizing it. Calling the API from a
browser requires an opt-in header whose name — `anthropic-dangerous-direct-browser-access` — is
honest about the cost: the key is visible to anyone who opens developer tools. For a
bring-your-own-key app running in your own browser, that is acceptable. For a key you share with
anyone, it would not be.

The application has no analytics, no telemetry, no crash reporting, and no third-party scripts
anywhere. The architecture enforces that instead of promising it: a Content-Security-Policy
`connect-src` limits outbound connections to the Anthropic host, so a stray `fetch` to anywhere else
fails at the browser, not at code review.

### The shape of the code

The system is **ports and adapters** with a pure domain core, and one requirement forced that choice.
The evaluation harness runs the Rule Engine, the date parser, and the list selectors as a **Node
command**, while the same logic serves the browser. Code that has to execute in two runtimes cannot
depend on either — so `src/core/` touches no DOM, no React, no `fetch`, and never reads the clock.

```
src/ui/        React, the surfaces            ─┐
src/app/       policy, store, routing         ─┤
src/adapters/  localStorage, Anthropic, clock ─┼──► src/core/   pure, shared, runtime-agnostic
src/ports/     the interfaces                 ─┤
harness/       the Node evaluation command    ─┘
```

Everything points inward. The payoff is that the accuracy figures the project publishes are measured
against **the same code the application runs** — not a copy written for the test, which would make
the headline number a statement about nothing.

Three decisions inside that shape are worth a grader's attention.

#### Time is injected, never read

Every date is a plain `YYYY-MM-DD` local calendar date, and the one clock operation — "what is
today" — arrives through a port. The harness supplies a fixed reference date recorded in the fixture
file. The result is that every date-dependent test gives the same answer on any machine, in any time
zone, on any day of the week. A single stray `Date.now()` would quietly destroy that, so a lint rule
forbids it, instead of a convention merely discouraging it.

#### Derived data is computed; user decisions are recorded

Smart Lists have no stored membership — they are recomputed from the task set on every render, so
they cannot drift. Archive is the same: instead of storing an "archived" flag and sweeping for
expiry, the app stores the completion date and derives everything from it, which is why changing the
retention window re-evaluates existing tasks for free. But the opposite applies to review state:
whether you accepted, edited, or rejected a suggestion is a *decision you made*, and it is recorded
explicitly — never inferred by comparing values, which would be wrong for an edit to the same value
and for accepting the default priority.

#### One service owns the suggestion policy

Consent, engine selection, the timeout, failure classification, and the switch back to rules all live
in a single service. No part of the interface can reach an engine directly. This is what makes "every
failure produces a suggestion and no error" a property of one service instead of a convention several
files are trusted to honor.

### How this is tested

The whole suite runs with no API key and no network, in continuous integration (CI) and on a grader's
machine. The Anthropic API is deliberately mocked at two levels: at the HTTP boundary, where the real
shape of failure responses proves the adapter classifies them correctly, and at the interface, where
simple fakes drive the service's behavior. Every failure mode has a test asserting that a Rule Engine
suggestion is produced and no user-facing error appears.

CI runs typechecking, linting, unit tests, end-to-end tests at both 360 px and 1280 px with an
automated accessibility check, and the evaluation harness. The harness **exits non-zero** when
accuracy falls below the committed floor, so the quality bar is a gate, not a paragraph — see
[What is still open](#what-is-still-open) for how that floor is set.

### Keys and environment variables

There are two keys, in two runtimes, and only one of them is ever read by the application.

| Variable                | Type             | Where it lives                                       | Notes                                                                                                                                                                         |
| ----------------------- | ---------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app's Anthropic key | secret, optional | entered in Settings at runtime, stored on the device | Never a build-time variable, never in the bundle, never committed, and never the project's own key. The app works fully without it, with the Rule Engine serving suggestions. |
| `ANTHROPIC_API_KEY`   | secret, optional | a Node environment variable, git-ignored             | **Used only by the evaluation harness.** The application never reads it.                                                                                                |

`.env.example` documents the second row only. That is the whole of the project's build-time
configuration: there is no server, so there is no server-side place for a secret, and nothing else
needs configuring.

### What is still open

Two things are deliberately unresolved at hand-in, and pretending otherwise would be the wrong kind
of tidy.

**Model latency has not been measured.** Published sources disagree by an order of magnitude on how
long a call takes to return a parsed result, and the model's effort setting moves it further still.
A separate latency spike — distinct from the evaluation harness above — is written but **has not been
run**, and its pass bar was fixed *before* it runs: median at or under 2.5 s, 95th percentile at or
under 6 s, precisely so the result can falsify the plan instead of rationalizing it. The number
decides the timeout value and confirms the provider. It cannot decide whether the app ships, because
capture is never gated on it. Meanwhile the code carries a **provisional 10-second timeout** — the
conservative of the two candidate values, marked provisional at the one constant that holds it. It is
a placeholder, not a measurement, and nothing here claims otherwise.

**The accuracy comparison has not been run yet.** The fixture and the evaluation harness are
specified; the figures come from the first run, and we commit a written minimum per field alongside
them, each with a justification, so that a weak first measurement cannot approve itself.

### Where the detail lives

The full set of architectural decisions, each recording what it constrains and the divergence it
prevents, is in [`ARCHITECTURE-SPINE.md`](.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md).
