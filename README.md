# To-Do-List

Try my To-Do-List Application here:

[g16-shyam-59ar.vercel.app](https://g16-shyam-59ar.vercel.app)

One typed sentence becomes a Task. A responsive PWA, browser-local, with a rule-based and a

model-based Suggestion Engine behind one port. No backend.

Course: IBE160 Programmering med KI, Høgskolen i Molde, høsten 2026. Author: Shyam Chandra K C.

## Features overview

- **Capture** — type one sentence and press Add. The Task is filed immediately; nothing waits on
  a Suggestion (FR-8, capture latency under 100 ms).
- **Suggestions, reviewed one field at a time** — the course panel proposes Tags, Priority, and a
  Summary. Each of the three has its own Punch (accept), Edit, or Strike (reject) control, plus
  Punch all / Strike all shortcuts and a one-step Undo beside whichever control you just acted on.
  Nothing is applied until you act.
- **Two Suggestion Engines behind one chip** — the Rule Engine (deterministic, no key, no network,
  always on) and an optional Model Engine (your own Anthropic API key, Cloud Suggestions turned on).
  The chip beside every Suggestion says which one produced it.
- **Today** — three Smart Lists computed fresh on every render: Due this week, Need Attention, and
  High priority, above the reference date and how many Tasks are on file.
- **Lists** — one list per Tag, plus All tasks and Untagged, so every Task is reachable by its
  category.
- **Task detail** — every field (Task text, Due date, Tags, Priority, Summary, Notes, Project) is
  readable and editable in one place, with Suggest again to re-run the Suggestion Engines and a
  two-step Delete / Confirm delete.
- **Legend** — a published key explaining every mark and colour the app uses, so nothing is
  conveyed by colour alone.
- **Archive** — completed Tasks move out of the ordinary lists automatically once they have been
  completed for longer than a retention window you control in Settings.
- **Settings** — save or clear your own API key, turn Cloud Suggestions on with an explicit
  disclosure of what that sends and where, see the engine's status in plain language (including why
  it might not be working), set the retention window, and install the app.
- **Installable PWA, fully offline** — no backend, no account, and (for the Rule Engine path) no
  network required at any point.
- **Accessibility** — built to a WCAG 2.2 AA floor, checked with `axe-core` at both 360 px and
  1280 px.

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

## Testing

### Unit tests

No extra setup beyond [Setup](#setup) — unit tests run against source directly, with no build step.

```
npm test
```

Runs the Vitest suite (`vitest run`). No API key or network is required.

### End-to-end tests

Required setup, once per machine or CI runner:

```
npx playwright install --with-deps chromium
```

End-to-end tests run against the **built** artifact (`vite preview`), not the dev server, so build
first:

```
npm run build
```

Then run the suite:

```
npm run test:e2e
```

`playwright.config.ts` starts the two servers it needs itself (the built app on port 4173, the dev
server on port 5174 for the one spec that targets it) and tears them down afterwards — no manual
`npm run preview` or `npm run dev` beforehand. The suite runs each spec at both 360 px and 1280 px
with an automated `axe-core` accessibility check, and needs no API key or network beyond the
Playwright browser download above.

### Lint and typecheck

No extra setup beyond [Setup](#setup).

```
npm run typecheck
```

Runs `tsc --noEmit`.

```
npm run lint
```

Runs ESLint plus the project's raw-hex-colour scanner (`scripts/check-hex.mjs`).

### Testing offline functionality

The app is an installable PWA (`vite-plugin-pwa`, `registerType: 'autoUpdate'`); the service worker
that makes it work offline is only generated on a production build, so this needs the built artifact,
not `npm run dev`.

1. Build and serve the production artifact:
   ```
   npm run build
   npm run preview
   ```
2. Open the printed `http://localhost:4173` URL in a browser.
3. Let the page finish loading at least once, so the service worker installs and precaches the app
   shell. In Chrome DevTools, confirm this under **Application → Service Workers** (status
   "activated and is running") or **Application → Cache Storage**.
4. Simulate going offline: in DevTools, **Application → Service Workers → Offline** checkbox (or the
   **Network** tab's "Offline" throttling option). Disconnecting the machine's own network works too.
5. Reload the page. It should load fully with no network request reaching the server — the Rule
   Engine path (capture, suggestions, Today, Lists, Task detail, Settings) keeps working entirely
   offline, since it needs no network at any point. Only the optional Model Engine (Cloud
   Suggestions, under your own API key) would need the network back.
6. Turn the Offline checkbox back off (or reconnect) when done.

## User guide

A step-by-step walk through the app, in the order a new user meets each surface.

1. **First run.** The app opens on Today, with nothing on file and one instruction: type a Task
   the way you would say it out loud.
2. **Add a Task.** Type one sentence into the capture field and press ADD (ADD TASK on a wider
   screen). The Task is filed at once — you do not wait for a Suggestion.
3. **Review the Suggestion.** A course panel appears on the Task with three proposed values: Tags,
   Priority, and a Summary, each behind its own numbered control and labelled with the engine that
   produced it ("Rule Engine" or "Model Engine"). For each one you can:
   - **Punch** it to accept the proposed value as-is.
   - **Edit** it, change the value, then **Apply** (or **Cancel** to back out).
   - **Strike** it to reject it; nothing is filed for that field.
   - Use **Punch all** or **Strike all** below the three controls to apply the same act to
     whichever controls are still open, if you don't need to decide each one separately.
   - **Undo** appears beside a control right after you punch it or apply an edit, for one step back.
4. **Browse Today.** Tasks are grouped automatically into three bands — Due this week, Need
   Attention, and High priority — recomputed every time the screen renders, so they never drift out
   of sync with your Tasks.
5. **Open a Task.** Select any Task to see every field: Task text, Due date, Tags, Priority,
   Summary, Notes, and Project. Edit any field directly; use CLEAR DATE to remove a due date (an
   empty date field cannot otherwise mean "no date"). SUGGEST AGAIN re-runs the Suggestion Engines
   on this Task. DELETE arms a two-step confirmation — press it again, now reading CONFIRM DELETE,
   to actually remove the Task.
6. **Browse Lists.** Every Tag has its own list; All tasks and Untagged cover everything else.
7. **Complete a Task.** Tick the checkbox on its row. Unticking it un-completes the Task; nothing
   else about the Task changes.
8. **Check the legend.** Any long list ends with "WHAT THE INKS MEAN" — a plain-language key for
   every mark and colour used anywhere in the app.
9. **Archive.** A completed Task leaves the ordinary lists and appears in Archive once it has been
   completed for longer than the retention window set in Settings (30 days by default).
10. **Open Settings** to:
    - Save your own Anthropic API Key, or clear it. The app never has its own key built in.
    - Turn **Cloud Suggestions** on, after reading the disclosure that this sends your Task text to
      the Anthropic API under your own key, and that the Rule Engine remains the fallback. Turning
      it off stops all outbound requests immediately.
    - See the engine's status in plain language — whether a key is stored, whether the Rule Engine
      is serving, and, if the Model Engine has a persistent failure, which one (a rejected key, an
      exhausted quota, or an organisation that forbids browser calls).
    - Set how many days a completed Task stays in the ordinary lists before Archive.
    - Install the app from this screen for offline use.
11. **Install and use offline.** Once installed, the app opens and works fully offline — the Rule
    Engine needs no network at all; the Model Engine, if enabled, naturally needs one only for the
    calls it makes.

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

**The accuracy comparison has been run and committed.** `npm run harness`, plus one real call per
Fixture entry through the same adapter the app uses, produced the figures in
[Measured engine comparison](#measured-engine-comparison) above, captured 2026-12-02 and fully
broken down in [`.docs/results/engine-comparison.md`](.docs/results/engine-comparison.md). The Rule
Engine's 100%-per-field result is held as a CI gate — `npm run harness` exits non-zero if it drops
below that floor (`harness/run.ts`'s committed `FLOORS`). The Model Engine is measured on the same
Fixture but is deliberately never floor-gated: FR-21 and Story 7.1 treat it as a diagnostic
comparison, not a pass/fail bar, since the Fixture was built from the Rule Engine's own keyword
tables and a lower Model Engine score there is expected, not a regression.

### Where the detail lives

The full set of architectural decisions, each recording what it constrains and the divergence it
prevents, is in [`ARCHITECTURE-SPINE.md`](.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md).

## Development process: Claude Code and BMad

This project was planned and built with the BMad Method, a set of structured skills run through
Claude Code (Claude Sonnet 5), with the course's author directing and deciding at every step.

**Planning phase.** A product brief and a PRD (`bmad-prd`, 23 functional and 10 non-functional
requirements) came first, then an architecture pass (`bmad-architecture`, 20 named decisions,
AD-1 – AD-20) once requirements were settled, then UX (`bmad-ux`, `DESIGN.md` and `EXPERIENCE.md`),
then the breakdown into epics and stories (`bmad-create-epics-and-stories`: 8 epics, 38 stories,
each citing the requirement or decision it exists to satisfy). `bmad-sprint-planning` turned that
into the tracked status file at
[`.docs/implementation-artifacts/sprint-status.yaml`](.docs/implementation-artifacts/sprint-status.yaml).

**Build phase.** Each story went through `bmad-build`'s standard flow — clarify intent, plan,
implement, review, present — on its own `story/<epic>-<story>-<slug>` branch, merged to `main` only
once done. Claude Code made the edits and ran the checks; the author reviewed and decided what
merged. As of this writing, 173 of this repository's 268 commits carry a `Co-Authored-By: Claude
Sonnet 5` trailer, which is how a commit by the AI pair is distinguished from one written by hand.

**Mid-sprint correction.** When an assumption from planning turned out wrong once real code existed
— for example, the architecture's placeholder model name not existing as a callable model (see
[Provider and timeout](#provider-and-timeout-provisional) above) — `bmad-correct-course` recorded
the change instead of silently patching it. Six such proposals are committed under
[`.docs/planning-artifacts/`](.docs/planning-artifacts/) (`sprint-change-proposal-2026-11-25.md`
through `sprint-change-proposal-2026-12-02.md`), each naming what changed and why.

**Session logs.** Every work session is documented — task, plan, result, and open items — under
[`.logs/shyam-chandra-k-c/`](.logs/shyam-chandra-k-c/) (59 session logs at the time of writing), with
unresolved items tracked in that folder's `issues.md`. These logs are written in Norwegian and are
not a graded deliverable; every grader-facing document, including this one, is English.

## Quality assurance for AI-generated code

AI-written code in this project is held to the same gate as any other change, and nothing here is a
claim that the AI was trusted by default — every story's review is what caught the problems below.

**The automated gate.** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs six checks on
every push and pull request, with no secret and no network beyond the npm registry and a browser
download: typecheck, lint (plus a custom scanner that forbids a raw hex colour outside the one
token file), unit tests, the Rule Engine accuracy harness (a non-zero exit below its committed
floor fails the build), the production build, and an end-to-end suite run twice — at 360 px and at
1280 px — with an automated `axe-core` accessibility check. `main` is required to pass all six at
every commit (SM-2).

**Verified test results, run in this repository on 2026-12-03:**

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | Clean, no errors |
| Lint (ESLint + hex-colour scanner) | `npm run lint` | Clean, no errors |
| Unit tests | `npm test` | **559 tests passed**, 24 test files |
| Rule Engine accuracy harness | `npm run harness` | Rule Engine 100.0% on Tags, Priority, Due date, and Smart List placement |

The end-to-end suite (225 Playwright test cases across 13 spec files, e.g.
`tests/e2e/capture.spec.ts`, `tests/e2e/model-engine.spec.ts`, `tests/e2e/settings.spec.ts`) was not
re-run for this edit — it needs a browser install and is already asserted on every push by the CI
workflow linked above, which is the authoritative run.

**Real examples of AI-generated code caught and fixed by review**, each traceable to a commit:

- **A silently-wiped Undo slot.** `CoursePanel`'s Apply handler issued a second dispatch to
  normalize a blank Summary edit to `null`. `store.tsx`'s `reduce()` clears the Undo slot at the
  top of every action except `undo` itself, so that second dispatch quietly erased the Undo the
  first dispatch had just set. Fixed by folding the normalization into the single reducer case that
  sets it, so one control issues one dispatch like every other (commit `2f4399a`,
  "fix: preserve the one-step Undo on a blank Summary edit").
- **Story 1.7's three-layer review.** `bmad-build`'s review of the Delete-a-Task story found three
  low-severity issues (a stale test-count claim in the spec, a dead test attribute, a console-silence
  gap in one end-to-end test), fixed all three, deferred one pre-existing issue outside that story's
  scope (no cross-tab sync exists anywhere in the app), and rejected eight other candidate findings
  as non-issues — recorded in the session log and committed as `89b9d4e`.
- **A dependency vulnerability, not application logic.** `npm audit` flagged a Windows
  command-injection vulnerability (GHSA-ghv9-86vm-4v8m) in `cross-spawn`, a transitive dev
  dependency of `eslint` and `workbox-build`. Patched as a lockfile-only bump to 7.1.2, with four
  remaining moderate findings deliberately left open because clearing them needs a breaking
  downgrade of `workbox-build` (commit `29fc518`).
- **A planning assumption that didn't survive contact with the real API.** Architecture named
  "Claude Haiku 5.5" as the Model Engine's provider; implementing Story 6.3 found that model does
  not exist as a callable model, substituted the real `claude-haiku-4-5`, and the change went
  through `bmad-correct-course` rather than being patched quietly (commit `6374b02`).

**Mechanical enforcement, not just convention.** `src/core/` — the code the evaluation harness and
the browser both run — is forbidden from touching `window`, `document`, `fetch`, `Date.now()`, and
several other runtime globals (AD-1). This is checked by a dedicated unit test
(`tests/unit/core-purity.test.ts`) and is intended to become a lint failure as Story 1.1's AC 5
completes, so a violation is caught by a tool rather than relying on a reviewer noticing it.

## Documentation and evidence

| Document | What it is |
|---|---|
| [`prd.md`](.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md) | The PRD — 23 functional and 10 non-functional requirements |
| [`ARCHITECTURE-SPINE.md`](.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md) | The architecture decisions, AD-1 – AD-20 |
| [`DESIGN.md`](.docs/planning-artifacts/ux-designs/ux-To-Do-List-2026-11-16/DESIGN.md) | The visual design system |
| [`EXPERIENCE.md`](.docs/planning-artifacts/ux-designs/ux-To-Do-List-2026-11-16/EXPERIENCE.md) | How the app behaves, state by state |
| [`epics.md`](.docs/planning-artifacts/epics.md) | 8 epics, 38 stories, each with acceptance criteria and a traced requirement |
| [`sprint-status.yaml`](.docs/implementation-artifacts/sprint-status.yaml) | Live status of every epic and story |
| [`engine-comparison.md`](.docs/results/engine-comparison.md) | The full measured Rule Engine vs. Model Engine breakdown |
| [`ci.yml`](.github/workflows/ci.yml) | The six-check CI gate `main` is held to at every commit |
| [`.logs/shyam-chandra-k-c/`](.logs/shyam-chandra-k-c/) | Session-by-session development log (Norwegian, not a deliverable) |
