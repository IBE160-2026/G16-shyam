---
title: 'The README takes a fresh clone to a running app'
type: 'feature'
created: '2026-12-01'
status: 'ready-for-dev'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** `README.md` is nine lines of Norwegian project-metadata prose; a grader with a fresh
clone has no path from `git clone` to a running app, no stated Node version, and no `.env.example`.

**Approach:** Rewrite `README.md` in English with clone-to-running setup steps (Node floor,
`npm ci`, `npm run dev`/`build`+`preview`), add `.env.example` documenting `ANTHROPIC_API_KEY` for
the harness only, and name the Fixture path and harness command — all without touching the already
story-compliant `.gitignore`.

## Boundaries & Constraints

**Always:** Write in English. State the Node floor (`^22.13.0 || ^24.0.0 || >=26.0.0`) and the
recommended version (26, from `.nvmrc`) consistently with `package.json` `engines` and `.nvmrc`.
Keep the app's runtime key (Settings, browser-held) and the harness's key (`ANTHROPIC_API_KEY`
Node env var) described as two separate things, never conflated. State plainly that the app never
reads `ANTHROPIC_API_KEY` or any build-time variable for its key. Name `fixture/tasks.json` and
`npm run harness` as the measurement path. Keep every setup step runnable with no API key, no
account, and no network.

**Never:** Do not implement or describe the Settings key-entry UI (Epic 6 scope) as already built —
describe only the key-handling design. Do not add the AI-decision narrative, privacy/consent prose,
or the architecture section (Stories 5.2–5.3). Do not populate measured engine-comparison results or
a Model Engine screenshot (Epic 7 scope) — leave no placeholder for them in this story. Do not
modify `.gitignore` (already excludes `.env`/`.env.*` with `.env.example` kept). Do not change
`package.json` `engines`, `.nvmrc`, or any CI step.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Fresh clone, supported Node | `git clone` then follow README | `npm ci` → `npm run dev` (or `build`+`preview`) reaches a running app, no key/account/network | No error expected |
| Fresh clone, unsupported Node major | Node 23 or 25 active | `npm ci` fails fast with `engine-strict` message naming the required range | `.npmrc` `engine-strict=true` surfaces the mismatch; README names the floor so the message is expected, not surprising |
| Harness run | `npm run harness` with no `ANTHROPIC_API_KEY` set | Prints accuracy report against `fixture/tasks.json`, no network | No error expected |

</intent-contract>

## Code Map

- `README.md` -- currently 9 lines, Norwegian, course/member metadata only; replace wholesale with
  an English setup section. Leave room below for Story 5.2 (AI decision) and 5.3 (architecture) to
  append — do not add their content now.
- `.env.example` -- does not exist; create it. Document only `ANTHROPIC_API_KEY` (harness-only,
  optional, no default value committed) with a one-line comment that the app itself never reads it.
- `.gitignore` -- already excludes `.env`/`.env.*` and keeps `!.env.example`/`!.env.*.example`
  (lines under "Secrets and local environment"). Read-only reference, no change needed — AC 5 is
  already satisfied by the existing file.
- `.nvmrc` -- contains `26`, the recommended major. Read-only reference for the version line.
- `package.json` -- `engines.node` = `^22.13.0 || ^24.0.0 || >=26.0.0`; `scripts.dev`, `scripts.build`,
  `scripts.preview`, `scripts.harness` are the commands to name. Read-only reference.
- `harness/run.ts` -- the measurement command's target; reads `fixture/tasks.json` directly, no key,
  no network (confirmed by its own header comment). Read-only reference for AC 6's description.
- `fixture/tasks.json` -- the committed Fixture path to name verbatim in the README (AC 6).
- `src/adapters/local-storage.ts` -- confirms the app-side key is held in browser storage under the
  settings document, never a build-time variable (AD-8) — read-only evidence for AC 3's wording,
  not a file to change (the Settings key-entry UI itself ships in Epic 6).
- `tests/unit/harness.test.ts` -- confirms by test that the harness child process runs with
  `ANTHROPIC_API_KEY` deliberately deleted — read-only evidence that "no network, no key" for the
  harness command is already true today, not aspirational.
- `.github/workflows/ci.yml` -- confirms `node-version-file: .nvmrc`, `npm ci` against the committed
  lockfile, and the six-check gate, all with no secret referenced. Read-only reference; no change.

## Tasks & Acceptance

**Execution:**
- `README.md` -- rewrite in English: project one-line description, Prerequisites (Node floor +
  recommended version from `.nvmrc`), Setup (`npm ci`), Run (`npm run dev` for local dev; or
  `npm run build` + `npm run preview` for a production-like run), a short "API keys" subsection
  separating the app's runtime Settings key from the harness's `ANTHROPIC_API_KEY` env var, and a
  "Measuring Rule Engine accuracy" subsection naming `fixture/tasks.json` and `npm run harness` --
  gives a grader every step from clone to a running app with no key/account/network, and the Fixture
  path per AC 6.
- `.env.example` -- create with `ANTHROPIC_API_KEY=` plus a comment stating it is read by the
  measurement harness only and that the app never reads this variable for its own key -- satisfies
  AC 3 and AC 4 as a committed, grep-able artifact rather than prose alone.

**Acceptance Criteria:**
- Given a fresh clone with a supported Node major installed, when a reader runs `npm ci` then
  `npm run dev` (or `npm run build` + `npm run preview`) exactly as the README states, then the app
  runs with no API key, no account, and no network (AC 1).
- Given the README's Prerequisites section, when read, then it names the Node floor
  `^22.13.0 || ^24.0.0 || >=26.0.0` and the recommended version `26`, matching `package.json`
  `engines` and `.nvmrc` verbatim (AC 2).
- Given the README's API-keys section, when read, then it states the app's key is entered in
  Settings at runtime and never read from a build-time variable, and separately that the harness's
  key is the `ANTHROPIC_API_KEY` Node environment variable, with neither sentence conflating the two
  (AC 3).
- Given `.env.example`, when read, then it documents `ANTHROPIC_API_KEY` for the harness alone and
  states in as many words that the app never reads it (AC 4).
- Given `.gitignore` and the repository's committed files, when inspected, then `.env` and any real
  key file are excluded and no secret is present in any committed file (AC 5, already true —
  verified, not changed).
- Given the README's measurement subsection, when read, then it names `fixture/tasks.json` as the
  Fixture's committed path and `npm run harness` as the command (AC 6).
- Given every file this story adds or edits (`README.md`, `.env.example`), when read, then all
  prose is in English (AC 7).

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `npm ci` -- expected: succeeds on the recommended Node major, matching the README's own stated
  step.
- `npm run harness` -- expected: prints the accuracy report with no `ANTHROPIC_API_KEY` set and no
  network, matching the README's "Measuring Rule Engine accuracy" subsection.
- `npm run build` -- expected: succeeds (confirms the README's run instructions stay accurate).

**Manual checks (if no CLI):**
- Read the finished `README.md` top to bottom as a grader would: confirm no Norwegian prose remains,
  no mention of unbuilt Epic 6 UI as already shipped, and no placeholder for Epic 7's measured
  results or screenshot.
