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
