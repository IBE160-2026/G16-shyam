---
title: 'The README takes a fresh clone to a running app'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: 'f8f500f2069286a7c13701a0730e719867d46b3f'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      No LICENSE file exists despite package.json declaring "license": "MIT".
    evidence: |-
      package.json:9 declares "license": "MIT" but no LICENSE file exists anywhere in the
      repository. Pre-existing gap, not caused by Story 5.1's README/`.env.example` changes.
    location: >-
      package.json:9
    severity: low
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

### 2026-12-01 — Review pass
- verdicts: 9 findings — high 0, medium 1, low 8, false 0, maybe-false 0
- findings:
  - `[low]` `[patch]` README drops all academic identification (course, institution, term, author, group id) with nothing put back — trivial fix: add back a short Course/Author line. Action: added a one-line "Course / Author" line near the top of `README.md`.
  - `[low]` `[reject]` README never documents `npm run lint`/`typecheck`/`test`/`test:e2e` — out of scope: AC 1 only requires reaching a running app, not a full test-suite walkthrough, and authoring that section is more than a trivial addition.
  - `[low]` `[reject]` "Measuring Rule Engine accuracy" section doesn't explain pass/fail semantics for the report — out of scope: AC 6 only requires naming the Fixture path and harness command, not interpreting output; explaining the floor is more than a trivial addition.
  - `[low]` `[reject]` `.env.example` doesn't document what changes when `ANTHROPIC_API_KEY` is set — rejected: nothing in committed code behaves differently when it is set today (see the medium finding below), so documenting an effect would be speculative, not true.
  - `[low]` `[reject]` No pointer to planning artifacts (PRD, architecture spine, epics) — out of scope: these are contributor-facing (`CLAUDE.md`'s domain), not part of AC 1–7's grader-facing setup path; authoring that section is more than a trivial addition.
  - `[low]` `[reject]` No explanation of how the Settings-entered key enables the model-based engine in the running app — out of scope by design: the spec's Never list and the epic context explicitly reserve Settings UI description for Epic 6 and the two-engine narrative for Story 5.2; describing it now would risk claiming unbuilt UI.
  - `[low]` `[defer]` No `LICENSE` file despite `package.json` declaring `"license": "MIT"` — pre-existing gap, not caused by this diff; not this story's problem.
  - `[low]` `[reject]` No Overview/Features section on the engine distinction, offline/PWA behavior, or browser-local storage for end users — out of scope: the spec's Never list and epic context explicitly assign the two-engine narrative to Story 5.2; adding it here would duplicate that story's content ahead of schedule.
  - `[medium]` `[patch]` README (`"read only by the harness process"`) and `.env.example` (`"Read by the measurement harness... alone"`) both claim `ANTHROPIC_API_KEY` is actively read by `harness/run.ts` today — verified false: `harness/run.ts` contains no reference to `process.env` or `ANTHROPIC_API_KEY` anywhere; the variable is currently unused by any committed code (confirmed by `tests/unit/harness.test.ts`, which only proves the harness runs without the key, never that it reads it). Action: reworded both files to state the variable is reserved for the harness's future use rather than claiming it is read today.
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

## Auto Run Result

**Summary:** Rewrote `README.md` wholesale in English (Prerequisites, Setup, Run, API keys,
Measuring Rule Engine accuracy) and added `.env.example`, giving a grader a clone-to-running path
with no key, account, or network, and separating the app's runtime Settings key from the harness's
`ANTHROPIC_API_KEY` env var.

**Files changed:**
- `README.md` -- rewritten in English with the sections above; replaces the prior 9-line Norwegian
  course-metadata-only content; a one-line Course/Author line was patched back in during review.
- `.env.example` -- created, documenting `ANTHROPIC_API_KEY` for the harness only.

**Review findings breakdown:**
- Patched (2): academic Course/Author identification was missing with nothing put back (low) --
  added back as a one-line note; both files overclaimed that `ANTHROPIC_API_KEY` is actively read
  by `harness/run.ts` today when no committed code references it (medium) -- reworded to "reserved
  for" rather than "read by."
- Deferred (1): no `LICENSE` file despite `package.json` declaring MIT -- pre-existing, not caused
  by this story.
- Rejected (6, all low, out of scope for this story's intent): missing lint/typecheck/test
  walkthrough; no accuracy-report pass/fail interpretation; `.env.example` not documenting an
  effect for the key that doesn't exist in code yet; no pointer to planning artifacts; no
  explanation of the (unbuilt) Settings-to-model-engine connection; no Overview/engine-distinction
  section (explicitly reserved for Story 5.2).

**Follow-up review recommendation:** `false` -- only one medium-severity entry was patched (not
two or more), and no high-severity entry was patched.

**Verification performed:**
- `npm ci` -- succeeded (pre-existing lockfile install, confirmed working).
- `npm run harness` with `ANTHROPIC_API_KEY` unset -- 13/13 (100.0%) on Tags, Priority, Due date,
  Smart List placement; re-run after the patch pass with identical results.
- `npm run build` -- succeeded before and after the patch pass.
- `npx vitest run tests/unit/ci-checks.test.ts` -- 15/15 passed, confirming the Node
  floor/recommended-version claims in the README still match `package.json`/`.nvmrc`/`.npmrc`.
- Manual read-through of the finished `README.md` and `.env.example`: English throughout, no
  Epic 6/7 content described as shipped, no Norwegian prose remaining.

**Residual risks:** None material. The README's Node-floor and harness-command wording has no
test tying it to `package.json`/`.nvmrc` word-for-word (only the underlying values are pinned by
`tests/unit/ci-checks.test.ts`), so a future rename of the harness script would go stale in prose
without failing CI -- acceptable for a documentation-only story.
