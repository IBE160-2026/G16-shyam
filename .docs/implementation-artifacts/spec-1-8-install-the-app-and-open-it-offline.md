---
title: 'Story 1.8 — Install the app and open it offline'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c312a650cb1abc9ad4db028adade3a89458fbda2'
context: ['{project-root}/.docs/implementation-artifacts/epic-1-context.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The app has no manifest, no service worker and no icons, so it is not installable and
a cold offline open after install has nothing to serve. `vite-plugin-pwa`, `workbox-build` and
`workbox-window` are already pinned dependencies but unused. AC 6's secure-context id fallback, AC 7's
error boundary and AC 4's CSP shipped already in Stories 1.1/1.4; what remains is the manifest,
icons, the service worker, and a CSP fix the worker needs to run at all.

**Approach:** Configure `vite-plugin-pwa` (`generateSW`, `registerType: 'autoUpdate'`) in
`vite.config.ts`, register it from `src/main.tsx` via the `virtual:pwa-register` module (never an
inline script — `script-src 'self'` forbids that), add two committed PNG icons, widen `connect-src`
to admit `'self'` alongside the Anthropic host — already flagged in `deferred-work.md` as a Story 1.1
CSP gap that would otherwise fail the worker's own precache fetches — and add a scanner mirroring
`check-bundle-key.mjs` that fails the build if the generated worker ever names the Anthropic host.

## Boundaries & Constraints

**Always:**
- `registerType: 'autoUpdate'`, strategy `generateSW`; no `injectManifest`.
- The worker is registered only by importing `registerSW` from `virtual:pwa-register` in
  `src/main.tsx`, with `injectRegister: false` in the plugin config — the only path consistent with
  `script-src 'self'`.
- `connect-src` becomes exactly `'self'` plus the Anthropic host; every other directive is unchanged.
  `tests/e2e/first-run.spec.ts`'s exact-equality `EXPECTED_CSP` is updated in the same commit.
- Every colour the manifest or the icons need (`theme_color`, `background_color`, pixel fills) is
  parsed out of `src/ui/theme.css`'s custom properties at generation time — never retyped as a hex
  literal anywhere else. `check-hex.mjs` scans `.ts`, `.mjs`, `.webmanifest` and `.svg`, exempting only
  that one file, and does not exempt `public/` (AD-18).
- Icons are committed as PNG (`public/icons/icon-192.png`, `icon-512.png`) — binary, outside
  `check-hex`'s scanned extensions — produced once by `scripts/generate-icons.mjs` using only
  `node:zlib` (no new dependency).
- `manifest.webmanifest` is generated into the build output by the plugin's `manifest` option, never
  hand-authored under `public/` — a committed `.webmanifest` with a literal hex `theme_color` would
  fail `check-hex.mjs`.
- `scripts/check-sw-host.mjs`, modeled on `check-bundle-key.mjs`, scans the built worker file for the
  Anthropic host and fails if found; it runs appended to CI's existing "Check 5" line, keeping the
  gate's five named checks at five.
- `name`/`short_name`/`description` come from `src/ui/labels.ts` (AD-9); `start_url`/`scope` are `/`;
  `display` is `standalone`.

**Never:**
- No `runtimeCaching` rule of any kind. Its absence is what keeps the worker from ever touching
  `api.anthropic.com` (AD-11) — do not add one "for completeness" or to be explicit.
- No custom install button, no `beforeinstallprompt` listener, no in-app install UI. The browser's
  own affordance only; the in-app offer is Settings', which is Epic 2's (epics.md Story 1.8 Notes).
- No maskable icon, no `apple-touch-icon`, no favicon — not required by any AC here.
- No change to `ErrorBoundary.tsx`, `adapters/id.ts`, or any already-shipped AD-11/AD-20 behaviour.
- No README change (Epic 5 owns it) and no new CI job or step — fold into the existing five.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Fresh install | built artifact, secure context | browser's install affordance available; installing uses the manifest's name and icons | N/A |
| Cold offline open | opened once online (worker installed+active), then offline, reload | shell renders from precache, existing Tasks render from storage, nothing admits the missing network | N/A |
| Worker vs. Anthropic host | built `dist/`, worker file inspected | the host string never appears in it | `check-sw-host.mjs` exits non-zero, naming the hit |
| `npm run dev` | dev server | still carries no CSP meta tag; unaffected by this story | existing `dev-server.spec.ts` |
| connect-src drift | built `index.html` | directive is exactly `'self'` and the Anthropic host | `first-run.spec.ts`'s exact-equality check fails first |

</frozen-after-approval>

## Code Map

- `vite.config.ts` — add the `VitePWA` plugin: `registerType:'autoUpdate'`, `injectRegister:false`,
  a `manifest` object (colours parsed from `src/ui/theme.css`; name/description from `labels.ts`),
  `workbox.globPatterns` widened to include `woff2`/`png`. Widen `CONTENT_SECURITY_POLICY`'s
  `connect-src` line to `"connect-src 'self' https://api.anthropic.com"`.
- `src/main.tsx` — `import { registerSW } from 'virtual:pwa-register'` and call it once at module
  scope beside the other composition-root wiring; no UI, no store interaction.
- `src/vite-env.d.ts` — add `/// <reference types="vite-plugin-pwa/client" />` so the virtual
  module typechecks.
- `public/icons/icon-192.png`, `public/icons/icon-512.png` — new, binary, committed.
- `scripts/generate-icons.mjs` — new, one-off generator (not part of `build`/`lint`): reads
  `theme.css`'s `--color-ink`/`--color-surface`, draws the three-bar motif UX-DR10 already uses for
  the priority ladder, encodes PNG by hand with `node:zlib` only, writes the two files above.
- `scripts/check-sw-host.mjs` — new, shaped like `scripts/check-bundle-key.mjs`: plain Node,
  `argv[2]` root, non-zero exit naming every hit.
- `.github/workflows/ci.yml` — append `&& node scripts/check-sw-host.mjs dist` to the Check 5 line.
- `tests/e2e/first-run.spec.ts:45` — `EXPECTED_CSP['connect-src']` becomes `["'self'",
  'https://api.anthropic.com']`.
- New `tests/unit/check-sw-host.test.ts` — same synthetic-temp-dir pattern as the existing scanner
  tests in `tests/unit/ci-checks.test.ts`.
- New `tests/e2e/offline-install.spec.ts` — manifest link and fields, icon files reachable, and the
  offline-reload-still-renders-Tasks flow via `context.setOffline(true)` after a first online visit.
- Reuse as-is, no change: `src/ui/components/ErrorBoundary.tsx` (AC 7, done in Story 1.4),
  `src/adapters/id.ts` (AC 6, done in Story 1.1), `index.html` (unaffected — the plugin injects the
  manifest link itself), `src/ui/labels.ts` (no new strings — browser's own affordance only).
- `tests/unit/ci-checks.test.ts`'s `STACK` table already pins `vite-plugin-pwa`/`workbox-build`/
  `workbox-window` — no change needed there.

## Tasks & Acceptance

**Execution:**
- [x] `vite.config.ts` -- add `VitePWA`, the colour-parsing helper, widen `connect-src` -- AC 1, 3, 4
- [x] `src/main.tsx`, `src/vite-env.d.ts` -- register the worker, add the client types reference -- AC 2, 3
- [x] `scripts/generate-icons.mjs` -- write and run once to produce the two committed PNGs -- AC 1, 5
- [x] `scripts/check-sw-host.mjs` + `.github/workflows/ci.yml` -- the mechanical host guard -- AC 3
- [x] `tests/e2e/first-run.spec.ts` -- update `EXPECTED_CSP` -- AC 4
- [x] `tests/unit/check-sw-host.test.ts` -- scanner unit cases -- AC 3
- [x] `tests/e2e/offline-install.spec.ts` -- the matrix above, both widths -- AC 1, 2, 5

**Acceptance Criteria:** the seven from `epics.md` Story 1.8 — installs as a PWA with manifest and
icons from a secure context (AC 1); a cold offline open after install serves the shell from precache
with Tasks rendering and nothing admitting the missing network (AC 2); the worker precaches the shell
with `registerType:'autoUpdate'` and never intercepts or caches `api.anthropic.com` (AC 3); the built
`index.html` carries the `connect-src` CSP limited to `'self'` and the Anthropic host (AC 4); every
asset is vendored, no CDN (AC 5); id generation falls back without a secure context — already shipped
(AC 6); a routed render error shows the recovery panel — already shipped (AC 7).

## Implementation Notes

**`workbox.navigateFallback` is explicitly turned off.** Nothing in the Code Map says to set it, but
`vite-plugin-pwa` defaults it to `'index.html'` regardless — a build with only `globPatterns` set
still generated a `NavigationRoute` answering every un-precached navigation. That is exactly the
machinery this spec's own Design Notes argue against ("Why no `navigateFallback`"), so
`workbox.navigateFallback: null` was added to `vite.config.ts` to make the built worker match the
documented decision rather than silently carry the plugin's own default. Confirmed by inspecting the
built `dist/sw.js` before and after: the `registerRoute(new NavigationRoute(...))` call disappeared
once the option was set, and the two reachability tests (manifest + offline reload) still pass —
nothing depended on it.

**`theme_color`/`background_color` map to `--color-chrome`/`--color-ground`.** Neither DESIGN.md nor
the epics/spine text pins which two tokens the manifest should read, so this was a judgment call:
`chrome` is the header/chrome fill a browser's own UI chrome would plausibly echo, and `ground` is
the app's base background a splash screen would show. `short_name` uses `labels.wordmark`
(`'TO-DO-LIST'`) rather than repeating `labels.appName`, since it is already the shorter, stylised
form of the name and no new string was needed.

**The service-worker activation-to-control race, in `tests/e2e/offline-install.spec.ts`.** A reload
issued the instant `registration.active.state === 'activated'` is observed sometimes still goes to
the network and fails with `net::ERR_INTERNET_DISCONNECTED` once offline — `navigator.serviceWorker
.controller` on that same reload was empirically `null` immediately after activation and non-null a
moment later with no event to await in between. `waitForActiveWorker` closes it with a fixed 500 ms
wait after the `activated` state is observed, documented in place as a pragmatic close on a timing
race rather than a principled wait.

**`scripts/check-sw-host.mjs` walks the whole `dist/` tree for a file named `sw.js`**, rather than
reading a single hardcoded path, so it still finds the worker if `vite-plugin-pwa`'s output layout
ever nests it — and reports "no such file" (via the same empty-scan-proves-nothing reasoning
`check-bundle-key.mjs` uses) if none is found at all, rather than passing on an empty search.

**Verification run (local):** `npm run typecheck` (clean), `npm run lint` (clean, hex scanner
included), `npm test` (15 files, 315 tests, including the 6 new `check-sw-host.test.ts` cases),
`npm run build && node scripts/check-sw-host.mjs dist && node scripts/check-bundle-key.mjs dist`
(both exit 0), `npm run test:e2e` (259 tests across `mobile-360`/`desktop-1280`/`dev-server`,
including the 4 new `offline-install.spec.ts` cases at both bound widths). The manual checks in the
spec's Verification section (install affordance in Chrome's address bar, install-open-go-offline-
reload by hand) were not run in this environment, which has no interactive browser chrome to observe
an install prompt in; the manifest's correctness and reachability, and the offline-reload behaviour
itself, are covered mechanically instead.

## Spec Change Log

## Review Triage Log

| # | Verdict | Finding | Evidence / Routing |
|---|---|---|---|
| 1 | false | `sprint-status.yaml` says `in-progress` while the spec frontmatter says `in-review` in the same diff. | Expected transient state: sprint-status tracks the coarse story status and is synced only at defined transition points, while the spec's frontmatter tracks the finer dev/review-loop state. No code defect. |
| 2 | low | `themeColor()` is duplicated almost verbatim in `vite.config.ts` and `scripts/generate-icons.mjs` (flagged independently by blind-hunter and verification-gap). | Real duplication, but divergence needs a future `theme.css` edit hitting an edge case neither copy currently exercises. Rejected: unlikely to be met, and the fix (extract a shared module) is more than a direct correction. |
| 3 | low/out-of-scope | No CI check that the committed icon PNGs still match `theme.css` if the palette changes later. | The frozen Code Map explicitly scopes icon generation as a one-off script "run once," not a build-time sync — excluded by the intent itself. |
| 4 | false | `check-sw-host.mjs` relies on `vite-plugin-pwa`'s default `sw.js` filename without pinning it in config. | The scanner already fails closed (`no "sw.js" found`) if the plugin ever produced a differently named file — a filename-default change would be caught loudly, not silently. |
| 5 | low | `offline-install.spec.ts` checks icon reachability/content-type but not actual pixel dimensions against the declared manifest `sizes`. | `generate-icons.mjs` uses the same `size` variable for both the IHDR header and the bitmap, so drift would require the two hardcoded size lists (manifest vs. generator) to diverge, which a text diff would already show. Rejected: unlikely, and decoding a PNG header in the test is more than a trivial addition. |
| 6 | low | No test asserts the manifest's `theme_color`/`background_color` equal `theme.css`'s parsed values. | Cosmetic-only (splash-screen colour). Rejected as unlikely to be hit and more than a trivial fix. |
| 7 | false | The `connect-src 'self'` widening is justified by a claim that a document's `<meta>` CSP constrains the service worker's own precache fetches. | The change is harmless regardless (same-origin, no new egress) and is locked in the frozen Boundaries & Constraints ("connect-src becomes exactly 'self' plus the Anthropic host" — Always); the real-Chromium e2e run proves current behaviour correct independent of the stated rationale's technical nuance. |
| 8 | maybe-false | `waitForActiveWorker`'s fixed 500 ms wait before going offline (documented pragmatic close on a controller-activation race) has no retry/backoff. | Ran green across mobile-360/desktop-1280 in this verification pass; a slower CI runner could still flake. What would settle it: repeated CI runs, or a poll-until-controller-non-null wait if one is ever found. Would be medium if true — routed to `defer`, logged in `deferred-work.md`. |
| 9 | low | The `navigateFallback`/PNG-vs-SVG rationale is repeated near-verbatim across an inline comment, Implementation Notes, and Design Notes. | Purely textual redundancy, zero runtime effect. Rejected: unlikely to cause real harm and the fix spans three locations. |
| 10 | low | No npm script wraps `scripts/generate-icons.mjs`, even though the Code Map names it the regeneration entry point. | Discoverability-only gap, but the fix is one trivial, risk-free `package.json` line — kept. Routed to `patch`. |
| 11 | false | `src/main.tsx` calls `registerSW()` unconditionally with no unit test importing it outside a browser context. | Grepped `tests/` — nothing imports `src/main.tsx` under Vitest, so there is no exercised path where this could fail silently. The only real exercise is e2e (real Chromium, which has `navigator.serviceWorker`) and `vite build`, both of which pass. |
| 12 | low | The spec's own manual Verification checks (Chrome install affordance, manual offline toggle) were not run. | Already disclosed in the spec's Implementation Notes as an environment limitation (no interactive browser chrome here). Mechanical proxies (manifest validity, icon reachability, offline-reload behaviour) are the strongest available substitute. Rejected as not independently actionable within this review. |
| 13 | false | `scripts/check-sw-host.mjs`'s directory walk has no guard against a symlink cycle or unreadable entry, which would throw instead of a clean CI failure. | `dist/` is exclusively `vite build`'s own output in this pipeline (CI checkout + `npm run build`), never user-supplied or symlinked — the trigger condition cannot occur in the only context this script runs in. |
| 14 | low | `themeColor()`'s regex accepts 3- or 8-digit hex (`{3,8}`) but both consumers (the manifest colour literal, and `generate-icons.mjs`'s `rgb()` byte-slicing) assume exactly 6 digits — a future non-6-digit `theme.css` value would silently miscolour the manifest/icons. | Unreachable today (all four relevant tokens are 6-digit), but the regex is new in this diff and the fix (tighten to `{6}`) is trivial and risk-free in both copies. Routed to `patch`. |
| 15 | low | `scripts/check-sw-host.mjs`'s host-string scan (`line.includes(HOST)`) is case-sensitive, so a differently-cased host string would evade detection. | No current code path produces a non-lowercase host string, but the fix (case-insensitive compare) is trivial and risk-free. Routed to `patch`. |

## Design Notes

**Why no `navigateFallback`.** Routing is hash-based (`#/today`, `#/task/<id>`); a hash change never
issues a navigation request, so there is exactly one HTML document the browser ever asks for and the
default precache-and-route behaviour already serves it offline. An SPA fallback route would be solving
a problem this router doesn't have.

**Why PNG, not SVG, for the icons.** `check-hex.mjs` scans `.svg` and exempts only `theme.css`; a
committed SVG icon with a derived-but-literal hex fill would still fail it. PNG is binary and outside
the scanned extensions entirely, which is the simpler fix and needs no exemption list change.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: exit 0, including the new scanner's own check
- `npm test` -- expected: new `check-sw-host` cases pass alongside the existing suites
- `npm run build && node scripts/check-sw-host.mjs dist` -- expected: exit 0, no Anthropic host in
  the generated worker
- `npm run test:e2e` -- expected: `offline-install.spec.ts` passes at both widths; `first-run.spec.ts`
  passes with the updated CSP
- `node scripts/check-bundle-key.mjs dist` -- expected: exit 0 (unaffected by this story)

**Manual checks:**
- `npm run build && npm run preview`, open in Chrome on `localhost`: an install affordance appears in
  the address bar; installing shows the app's name and icon.
- Install it, open it, go offline (devtools), reload: Today renders with existing Tasks, no spinner.
