---
title: 'SM-2 is verified on a clean machine'
type: 'chore'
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

**Problem:** SM-2 ("a fresh clone reaches a working app, binary pass, verified on a clean machine")
has so far been supported by CI passing and by README text asserting the steps work — nobody has
actually performed a genuinely clean clone/checkout and walked the README from zero to confirm it.

**Approach:** Perform the clean-machine walkthrough for real: a fresh `git clone` of this
repository into an empty directory, with no reused `node_modules`/`dist`, following `README.md`
exactly, running the same commands CI runs (install, typecheck, lint, unit tests, harness, build,
bundle/service-worker secret checks, Playwright+axe-core at 360 px and 1280 px) with no API key and
no network beyond the npm registry — and fix anything that fails. This is a verification story: if
nothing is broken, no application code changes; if something is broken, the smallest fix that
makes the clean run pass.

## Boundaries & Constraints

**Always:** Perform the walkthrough from a location outside the existing working tree (a fresh
clone, not a reused checkout with leftover `node_modules`/`dist`/build caches). Follow `README.md`
literally, as a grader would — do not skip steps or substitute faster equivalents. Run with no
`ANTHROPIC_API_KEY` set and no network beyond what `npm ci`/Playwright's own browser download
needs. Exercise the FR-10 accept/edit/reject review flow at both 360 px and 1280 px (already
covered by the existing Playwright suite — confirm it runs clean, don't duplicate it by hand).
Record the verification itself (what was run, what passed, what if anything was fixed) in this
spec's Auto Run Result — that record is this story's primary deliverable alongside any fix.

**Never:** Do not weaken, skip, or disable any CI check, test, or the harness accuracy floor to
make the clean run pass. Do not add new product features — this story verifies SM-2, it does not
extend scope. Do not touch the locked planning documents. If a genuine defect is found, fix only
the smallest thing that makes the clean-machine path work; do not refactor around it.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Fresh clone, full command sequence | Empty directory, `git clone` of this repo, no API key, no account | `npm ci`, typecheck, lint, unit tests, harness (13/13 floor), build, bundle/SW secret checks, and the full Playwright+axe-core suite at 360 px and 1280 px all pass | A genuine failure is fixed with the smallest change, then the sequence is re-run clean |
| Review flow at both widths | The FR-10 accept/edit/reject flow, exercised by the existing e2e suite | Usable with no horizontal scrolling at 360 px and at 1280 px (already asserted by existing specs) | No error expected |

</intent-contract>

## Code Map

- `README.md` -- the exact instructions to follow verbatim for the clean-machine walkthrough
  (Setup, Run, Measuring Rule Engine accuracy sections from Stories 5.1-5.3). Read-only unless the
  walkthrough finds a step that does not work as written, in which case the smallest correction
  goes here.
- `.github/workflows/ci.yml` -- the six-check gate this story's manual walkthrough mirrors
  (typecheck, lint, unit, harness, build+bundle-key/sw-host checks, e2e+axe-core). Read-only
  reference for which commands constitute "every graded capability."
- `package-lock.json` -- must allow `npm ci` to succeed from zero in the fresh clone; read-only
  unless genuinely broken.
- `scripts/check-bundle-key.mjs`, `scripts/check-sw-host.mjs` -- the two bundle secret checks CI
  runs after `npm run build`; read-only reference, re-run against the fresh clone's own `dist/`.
- `tests/e2e/*.spec.ts` -- the existing Playwright suite already asserting 360 px/1280 px coverage,
  no horizontal scrolling, and `axe-core` violations; read-only, re-run against the fresh clone.
- `.docs/implementation-artifacts/sprint-status.yaml` -- updated to `done` for this story once the
  clean-machine run passes, per this project's established pattern for prior Epic 5 stories.

## Tasks & Acceptance

**Execution:**
- Clone this repository into a fresh, empty directory outside the current working tree (a local
  `git clone` of this checkout is sufficient; it does not need the GitHub remote).
- Run, in the fresh clone, with `ANTHROPIC_API_KEY` unset: `npm ci`, `npm run typecheck`,
  `npm run lint`, `npm test`, `npm run harness`, `npm run build`, `node scripts/check-bundle-key.mjs
  dist`, `node scripts/check-sw-host.mjs dist`, `npx playwright install --with-deps chromium`,
  `npm run test:e2e` -- mirrors `.github/workflows/ci.yml` exactly, on a genuinely clean checkout.
- If any command fails: diagnose the root cause, apply the smallest fix in the original working
  tree (not the throwaway clone), re-clone fresh, and re-run the failing command to confirm the fix
  holds on a clean checkout, not just in a working tree with leftover state.
- Record the full run (commands, pass/fail, any fix applied) in this spec's `## Auto Run Result`.

**Acceptance Criteria:**
- Given a fresh clone with no `ANTHROPIC_API_KEY`, no account, and no network beyond the npm
  registry, when `README.md` is followed exactly, then a running app is reached and every graded
  capability is exercised successfully (AC 1).
- Given the same fresh clone, when the test suite and the harness are run, then both run with no
  key and no network and pass (AC 2).
- Given the fresh clone, when Playwright plus `axe-core` run, then they run at 360 px and 1280 px
  across the surfaces built so far, and the result is recorded as evidence, not a conformance claim
  (AC 3).
- Given the FR-10 review flow, when it runs in the e2e suite, then it is exercised at both 360 px
  and 1280 px with no horizontal scrolling (AC 4).
- Given the fresh clone's built bundle, when it is grepped, then no API-key pattern is found (AC 5).

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `npm ci` (fresh clone) -- expected: succeeds with no API key, no account.
- `npm run typecheck && npm run lint && npm test` (fresh clone) -- expected: all pass.
- `npm run harness` (fresh clone, `ANTHROPIC_API_KEY` unset) -- expected: no field below its
  committed floor.
- `npm run build && node scripts/check-bundle-key.mjs dist && node scripts/check-sw-host.mjs dist`
  (fresh clone) -- expected: build succeeds, no API-key pattern, no Anthropic host in the service
  worker.
- `npx playwright install --with-deps chromium && npm run test:e2e` (fresh clone) -- expected: the
  full suite passes, including `axe-core` at 360 px and 1280 px.

**Manual checks (if no CLI):**
- None beyond the commands above -- this story's verification is the command sequence itself,
  performed on a genuinely clean checkout rather than assumed from CI's history.
