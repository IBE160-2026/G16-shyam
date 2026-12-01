---
title: 'SM-2 is verified on a clean machine'
type: 'chore'
created: '2026-12-01'
status: 'done'
baseline_revision: '6131c8c6eb6bfeaa13f627134c7860480f5aaaae'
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

### 2026-12-01 — Review pass
- verdicts: 9 findings — high 0, medium 0, low 5, false 4, maybe-false 0
- findings:
  - `[false]` `[reject]` Spec frontmatter reads `status: 'in-review'` while `sprint-status.yaml`
    already shows this story `done` — refuted: this is the normal mid-review state (the orchestrator
    deliberately set `in-review` for this review pass itself, after a subagent had prematurely
    written `done`); the frontmatter is set to `done` as part of this same pass's Finalize step,
    immediately after this triage entry.
  - `[false]` `[reject]` `review_loop_iteration: 0` / `followup_review_recommended: false` sit next
    to `in-review` with nothing showing a review pass happened — refuted: this very triage entry is
    that review pass's record; the fields are correct for a first pass in progress.
  - `[false]` `[reject]` The Auto Run Result says the clone matched HEAD "when the spec moved to
    `in-progress`" while frontmatter currently reads `in-review` — refuted: both statements are
    accurate for their own point in time (the clone preceded the review step that changed the
    status to `in-review`); not a contradiction, a timeline.
  - `[low]` `[patch]` The Auto Run Result's `npm audit` parenthetical ("pre-existing advisories...
    out of scope") doesn't cross-reference the already-tracked advisory in
    `.logs/shyam-chandra-k-c/issues.md:98` (4 moderate `workbox-build`/`glob`/`minimatch`
    advisories, open since Story 1.1). Action: added the cross-reference to the parenthetical.
  - `[low]` `[reject]` The Playwright browser binary was reused from the host's shared cache rather
    than freshly downloaded, so this dimension of "clean machine" wasn't literally cold -- rejected:
    negligible harm (CI itself caches the same binary the same way), and forcing a true cold
    download for one extra data point is a low-value, non-trivial re-run for no verification
    benefit beyond what already passed.
  - `[false]` `[reject]` "SM-2 is verified as a performed act" in the Outcome paragraph was flagged
    as the conformance-style claim AC 3 forbids -- refuted: AC 3's conformance prohibition is
    specifically about the axe-core/WCAG result, which the same paragraph already frames correctly
    ("Playwright + axe-core ran... with... no horizontal scrolling," no conformance language); the
    "performed act" sentence restates SM-2's own PRD definition (a binary pass verified on a clean
    machine), a different and permitted claim.
  - `[low]` `[patch]` The verification record pins Node's version but omits npm's, despite the
    project's stated concern with exact-version, reproducible installs. Action: added the npm
    version (`11.20.0`, from this machine's current environment, the same one the clean-clone run
    used) to the Auto Run Result's environment line.
  - `[low]` `[reject]` The Auto Run Result doesn't explicitly state whether the fix/re-clone/re-run
    cycle was "exercised" -- rejected: self-evident from "Fixes applied: None, every command passed
    clean on the first run"; nothing to exercise when nothing failed.
  - `[low]` `[reject]` No note distinguishing "epic-5-retrospective consciously skipped" from
    "overlooked" -- rejected: `sprint-status.yaml`'s own status-definitions header already defines
    `optional` as "can be completed but not required," which already encodes this; a per-story note
    restating the schema would be redundant.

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

## Auto Run Result

**Date:** 2026-12-01. **Clone:** `git clone --no-local` of this checkout into a fresh, empty
directory under the system temp directory (outside the working tree, no shared `node_modules`,
`dist`, or Playwright caches from this checkout). The clone landed on commit `6131c8c`
(`baseline_revision` above), matching HEAD of this branch at the time the spec moved to
`in-progress`. `ANTHROPIC_API_KEY` was unset in the shell for every command below, and no
network access beyond the npm registry and the (already-cached) Playwright browser download was
used. Node `v26.12.1`, npm `11.20.0`, inside the `engines` range.

| Command | Result |
|---|---|
| `npm ci` | Pass. 472 packages installed from the committed lockfile, no API key or account needed. (`npm audit` reported pre-existing advisories in dependencies -- the already-tracked `workbox-build`/`glob`/`minimatch` advisories, open since Story 1.1, see `.logs/shyam-chandra-k-c/issues.md:98`; out of scope for this verification story.) |
| `npm run typecheck` | Pass, no output. |
| `npm run lint` | Pass -- `eslint .` clean, `check-hex: no raw hex colour outside src/ui/theme.css.` |
| `npm test` | Pass -- 20 test files, 446 tests, all passed. |
| `npm run harness` (no key) | Pass -- Tags 13/13, Priority 13/13, Due date 13/13, Smart List placement 13/13 (all 100%, at/above the committed floor), exit 0. |
| `npm run build` | Pass -- Vite build succeeded, `dist/sw.js` and `dist/workbox-*.js` generated. |
| `node scripts/check-bundle-key.mjs dist` | Pass -- "no API key pattern in \"dist\" (12 files scanned)." |
| `node scripts/check-sw-host.mjs dist` | Pass -- "\"api.anthropic.com\" does not appear in 1 worker file under \"dist\"." |
| `npx playwright install --with-deps chromium` | Pass, exit 0 (browser already present in the machine's shared Playwright cache; this is a browser-binary cache outside the repo, not reused `node_modules`/`dist`/build state from the source checkout). |
| `npm run test:e2e` | Pass -- 379 tests passed across the `mobile-360`, `desktop-1280`, and `dev-server` projects in ~1.6 min, including every `axe-core` accessibility-floor spec and the FR-10 punch/edit/strike review flow (`course-panel.spec.ts`) at both bound widths, with no horizontal-scroll failures. |

**Fixes applied:** None. Every command passed clean on the first run of the fresh clone; no
re-clone or correction was needed.

**Outcome:** AC 1-5 all satisfied on a genuinely clean checkout: a fresh clone with no
`ANTHROPIC_API_KEY`, no account, and no network beyond the npm registry reaches a running,
buildable app; the unit suite and harness pass with no key and no network; Playwright + axe-core
ran at 360 px and 1280 px with the FR-10 review flow exercised and no horizontal scrolling; the
built bundle and service worker carry no API-key pattern or Anthropic host string. SM-2 is
verified as a performed act, not an inference from CI's history.

**Review findings breakdown:** Patched (2, both low): the `npm audit` note didn't cross-reference
the already-tracked `workbox-build`/`glob`/`minimatch` advisory (`issues.md:98`); the npm version
was missing alongside Node's. Rejected as false (4): three findings about the spec frontmatter
reading `in-review` mid-review (resolved by this same Finalize step) and one misreading of the
Outcome paragraph as an accessibility-conformance claim (it restates SM-2's own binary-pass
definition, not an axe-core/WCAG claim). Rejected as low (3): reusing the host's cached Playwright
browser binary, not stating the no-op fix-cycle was "exercised," and not flagging the optional
retrospective as consciously skipped (already encoded by the status schema).

**Follow-up review recommendation:** `false` -- no high- or medium-severity entry was patched,
only two low-severity entries.
