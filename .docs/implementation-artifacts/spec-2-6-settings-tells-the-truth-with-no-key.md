---
title: 'Settings tells the truth with no key'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'cf69a95b8e9074f6e560e0233f1f01dbc394e7a8'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - 'C:/Users/sabis/Documents/IBE160/To-Do-List/.docs/implementation-artifacts/epic-2-context.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** The product has no Settings surface yet. With no API Key configured there is nowhere that says the Rule Engine is the one serving Suggestions, nowhere that reports a storage failure, and no in-app way to install the PWA — Story 1.8 deliberately left the in-app install offer for this story.

**Approach:** Add Settings as a fourth hash route and a fourth shell destination (Today's existing pattern, extended rather than replaced — AD-16's slicing contract). The surface itself is a minimal, read-only status page: engine disclosure (no key → Rule Engine serving, stated as fact), storage status (read/write failure, if any, from the store's existing `readFailure`/`writeFailure` state), and an install button driven by a new `beforeinstallprompt`-capturing hook that suppresses the browser's own automatic prompt everywhere so the only offer is the one in Settings.

## Boundaries & Constraints

**Always:**
- Settings is a hash route (`#/settings`), added to `Route`'s union, `router.ts`'s parse/format pair, and `Shell.tsx`'s `DESTINATIONS` array — the same extension pattern Task detail and Today already establish, never a second shell or a second router (AD-16, AC 5).
- With no API Key configured (true for every Task in this build — Story 6.1 adds the key field later), Settings states plainly that no API Key is configured **and** that the Rule Engine is serving Suggestions on this device, worded as two facts, never as an error or a warning (AC 1, UX-DR18).
- Settings is the **only** surface in the whole product that ever renders engine/key state or a storage-failure state (AC 2, AC 4) — no other component gains a new status string.
- `StoreState.readFailure`/`writeFailure` (already in `src/app/store.tsx`, unused by any surface today) are read here for the first time, through two new exported hooks mirroring `useTasks`'s own shape. Each, when non-null, is rendered as a plain stated fact (never "error"), using one shared mapping from `StorageFailure` to a sentence.
- The `beforeinstallprompt` event is captured exactly once, at the composition root (so the event is never missed while the user is on a different route), with `event.preventDefault()` called synchronously inside the listener — this is what keeps the browser's own install interstitial from ever appearing outside Settings (AC 3, UX-DR24 "never interrupted into the flow"). The captured event is exposed through props/hook down to Settings' own button; calling it fires `event.prompt()`.
- When no `beforeinstallprompt` has fired (unsupported browser, already installed, not eligible), Settings renders no install control at all — there is nothing to offer, and offering a button that does nothing would violate AD-17's "no control that does nothing."
- `axe-core` reports zero violations on Settings at 360px and 1280px, no horizontal scroll (AC 6, NFR-4) — same assertion shape `tests/e2e/first-run.spec.ts`/`course-panel.spec.ts` already use.
- Every string Settings renders lives in `src/ui/labels.ts` (AD-9), under a new `settings` key plus a `shell.settings` entry for the destination's own tab/rail/title words.

**Never:**
- No API Key field, no consent control, no persistent-failure status beyond read/write storage — those are Epic 6's (Story 6.1, 6.2, 6.5), extending this same surface later, not built now.
- No change to `Record.tsx`, `CoursePanel.tsx`, `EngineChip.tsx` or any other surface's rendering — engine state becomes visible in exactly one new place, not two.
- No custom `beforeinstallprompt` UI anywhere outside Settings, and no re-introduction of the browser's own automatic install banner (that is what `preventDefault()` suppresses, globally, for the life of the session).
- No new shell component and no duplicated header/nav markup — Settings reuses `Shell` exactly as Today and Task detail do.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No key, no storage failure | `readFailure: null`, `writeFailure: null` | Engine status renders "no key configured" + "Rule Engine serving"; no storage status line at all | N/A |
| Read failure present | `readFailure: 'unreadable'` | A plain sentence naming that a previous document could not be read and was preserved, is rendered; engine status unchanged | N/A |
| Write failure present | `writeFailure: 'quota-exceeded'` | A plain sentence naming that the last save did not fit is rendered | N/A |
| `localStorage` unavailable | `readFailure: 'unavailable'` (and/or `writeFailure: 'unavailable'`) | A plain sentence naming that storage is unavailable this session is rendered | N/A |
| `beforeinstallprompt` fired | hook's `available` becomes `true` | Settings renders an Install button | N/A |
| `beforeinstallprompt` never fired | hook's `available` stays `false` | No install button rendered at all | N/A |
| Install tapped | user activates the Install button | `event.prompt()` is called once; button is not offered again once the event has been consumed or `appinstalled` fires | N/A |
| Unknown hash | `#/nonsense` | Resolves to Today, as every unknown hash already does (unchanged `parseRoute` default) | N/A |

</intent-contract>

## Code Map

- `src/app/router.ts` -- add `export const SETTINGS_ROUTE = { kind: 'settings' } as const;`, widen `Route` to `typeof TODAY_ROUTE | typeof SETTINGS_ROUTE | { readonly kind: 'task'; readonly id: string }`, add `const SETTINGS_HASH = '#/settings';`, extend `formatRoute`'s switch with a `'settings'` case returning `SETTINGS_HASH`, extend `parseRoute` with `if (hash === SETTINGS_HASH) return SETTINGS_ROUTE;` before the `TASK_PREFIX` check (mirrors the existing two-branch shape; still total, still falls back to Today for anything else).
- `src/app/use-install-prompt.ts` -- new file. A `BeforeInstallPromptEvent` interface (`prompt(): Promise<void>`, not otherwise typed by DOM lib) and a hook `useInstallPrompt(): { readonly available: boolean; readonly promptInstall: () => void }`: one `useState<BeforeInstallPromptEvent | null>`, one `useEffect` (mount-once, empty deps) adding a `beforeinstallprompt` listener that calls `event.preventDefault()` then stores the event, and an `appinstalled` listener that clears it back to `null`; cleanup removes both. `promptInstall` is a `useCallback` that no-ops when the stored event is `null`, otherwise calls `.prompt()` and clears the stored event back to `null` (so the button disappears once used, matching the matrix row). This file is under `src/app/`, not `src/core/`, so touching `window` is allowed (AD-1 only restricts `core/`).
- `src/app/store.tsx` -- add two one-line exported hooks mirroring `useTasks` (~line 831): `useReadFailure(): StorageFailure | null` and `useWriteFailure(): StorageFailure | null`, each returning `useStore().state.readFailure` / `.writeFailure`. No reducer change — both fields already exist and are already maintained by existing code (Story 1.1/1.2's `createPersistingReducer`).
- `src/ui/settings/Settings.tsx` -- new component, no props beyond the install hook's return value (`{ available, promptInstall }`, passed down rather than imported, so the composition root stays the only place the hook is instantiated — mirrors how `today`/`ids` already reach surfaces as props, not module reads). Renders, inside the existing page layout convention (`APPARATUS`-styled heading + body-type rows, following `TaskDetail.tsx`'s field-row pattern): (1) an engine-status section always showing the two-fact no-key sentence; (2) a storage-status section, present only when `useReadFailure()`/`useWriteFailure()` is non-null, mapping each `StorageFailure` to its sentence via one shared `storageFailureMessage(failure)` helper (switch over the three members, exhaustive); (3) an install section, present only when `available`, with a single native `button` (reuse `TaskDetail.tsx`'s `ACTION`-style button class or `CoursePanel.tsx`'s `ACTION_BUTTON` — pick whichever this file already imports without a new cross-module dependency; if neither fits cleanly, a minimal same-token button is fine) whose `onClick` calls `promptInstall`.
- `src/ui/shell/Shell.tsx` -- add a `SettingsGlyph` function beside `TodayGlyph` (same inline-`<svg>`, stroke-based style — e.g. a simple gear or three-dot glyph, `aria-hidden`, `focusable="false"`, vendored per AD-11); add one entry to `DESTINATIONS`: `{ route: SETTINGS_ROUTE, tab: labels.shell.settings.tab, rail: labels.shell.settings.rail, glyph: SettingsGlyph }`; extend `surfaceTitle`'s switch with `case 'settings': return labels.shell.settings.title;` (the exhaustive switch already forces this edit the moment `Route` widens). Update the stale doc comment above `DESTINATIONS` that currently says "Settings arrives in Epic 3 and Epic 8" to reflect that Settings lands here, in Epic 2 — Lists and Archive remain the later epics' additions.
- `src/main.tsx` -- `App()` calls `const install = useInstallPrompt();` once and passes it to `RoutedSurface`. Rework `RoutedSurface`: resolve `task` only when `route.kind === 'task'`; compute `effectiveRoute` as `TODAY_ROUTE` only when `route.kind === 'task' && task === null` (unresolved id), otherwise `route` unchanged (this is what stops a Settings/Today route from being incorrectly folded into Today by the old `task === null` check, which assumed every non-task route had no task — true before this story, not after); render `Today`, `Settings`, or `TaskDetail` by `effectiveRoute.kind`, each inside its own keyed `ErrorBoundary` as today. Import `Settings` from `./ui/settings/Settings` and `useInstallPrompt` from `./app/use-install-prompt`.
- `src/ui/labels.ts` -- add `shell.settings: { tab: 'SETTINGS', rail: 'Settings', title: 'SETTINGS' }` beside `shell.today`/`shell.task`; add a top-level `settings` block: `engineStatus: { noKeyConfigured: '...', ruleEngineServing: '...' }`, `storageStatus: { unavailable: '...', quotaExceeded: '...', unreadable: '...' }`, `install: { heading: '...', action: 'INSTALL' }` — wording in the product's plain, never-alarming voice (`labels.ts`'s own doc comment), each a fact followed by what is still true, per `recovery`'s precedent.
- `tests/unit/router.test.ts` (or wherever `parseRoute`/`formatRoute` are already tested) -- add cases for `#/settings` round-tripping and for `SETTINGS_ROUTE`'s format.
- `tests/unit/store.test.ts` -- trivial cases for the two new hooks are covered implicitly by existing reducer tests already setting `readFailure`/`writeFailure`; add direct hook-level assertions only if the existing suite has no coverage of these fields being readable.
- `tests/e2e/settings.spec.ts` -- new file: navigate to Settings (via the rail/tab), see the no-key sentence; simulate a storage failure (inject a failing storage adapter the same way an existing first-run/storage e2e test already does, if one exists — otherwise a unit-level check of `storageFailureMessage` is sufficient and the e2e file covers only the reachable no-failure + navigation + axe-core cases); confirm no install button when `beforeinstallprompt` has not fired (the normal case in a headless Playwright run); `axe-core` clean at 360px and 1280px.

## Tasks & Acceptance

**Execution:**
- `src/app/router.ts` -- add `SETTINGS_ROUTE`, widen `Route`, extend parse/format -- AC 5.
- `src/app/use-install-prompt.ts` -- new hook capturing and suppressing `beforeinstallprompt` -- AC 3.
- `src/app/store.tsx` -- `useReadFailure`/`useWriteFailure` hooks -- AC 4.
- `src/ui/settings/Settings.tsx` -- new surface: engine status, storage status, install button -- AC 1, 2, 3, 4.
- `src/ui/shell/Shell.tsx` -- `SettingsGlyph`, `DESTINATIONS` entry, `surfaceTitle` case -- AC 5.
- `src/main.tsx` -- wire the install hook and the new route branch into `RoutedSurface` -- AC 3, 5.
- `src/ui/labels.ts` -- the new strings -- AD-9.
- `tests/unit/router.test.ts` -- `#/settings` round-trip.
- `tests/e2e/settings.spec.ts` -- reachability, no-key wording, axe-core at both widths.

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.6, 6 items.)
1. Given no API Key is configured, when I open Settings, then it states that no API Key is configured and that the Rule Engine is serving Suggestions on this device, and nothing frames either as an error (FR-11, UJ-3 step 4, UX-DR18) — Settings' engine-status section + e2e wording check.
2. Given Settings, when it renders, then it is the only place any engine state is visible anywhere in the product (UX-DR16, FR-11) — no other component gains a status string (Boundaries, "Never").
3. Given the app is installable, when I open Settings, then an install option is offered there, never interrupted into the flow (UX-DR24) — `useInstallPrompt`'s global `preventDefault`, button present only when `available`.
4. Given `localStorage` was unavailable, over quota, or held a document that failed validation, when I open Settings, then it says so plainly, and that is the only place it is said (AD-6) -- storage-status section, `storageFailureMessage` matrix.
5. Given Settings, when it is reached, then it is a hash route added to the existing shell rather than a new shell (AD-16, slicing and reuse contract) -- `router.ts` + `Shell.tsx` DESTINATIONS extension, no new shell component.
6. Given Settings at 360 px and 1280 px, when `axe-core` runs, then it reports no violations and there is no horizontal scrolling (NFR-4, UX-DR20) -- e2e axe-core assertions at both bound widths.

## Spec Change Log

## Review Triage Log

- **low-medium, patched** — `src/ui/shell/Shell.tsx`'s doc comment immediately above `DESTINATIONS` still said "one" destination and attributed Settings to a future Epic 8, contrary to the Code Map's explicit instruction to correct it. Fixed: now says "two" and names Story 2.6/Epic 2 as where Settings landed.
- **medium, patched** — AC 4's storage-status matrix rows (`unreadable`, `quota-exceeded`, `unavailable`) and `storageFailureMessage` itself had no test anywhere, despite `tests/e2e/settings.spec.ts`'s own doc comment claiming they were "exercised by inspecting `labels.ts` directly." Fixed: `storageFailureMessage` exported from `Settings.tsx`, new `tests/unit/settings.test.ts` asserts all three mappings directly; the misleading e2e comment corrected to point at it.
- **low, accepted (not fixed)** — `useInstallPrompt`'s `preventDefault`/`appinstalled`/consume-on-prompt behavior has no direct test; a headless Playwright run cannot fire `beforeinstallprompt`, and this project's existing precedent (`src/app/use-today.ts`, under the same `environment: 'node'` Vitest constraint) is to leave a browser-event hook covered by e2e reachability alone rather than add a DOM-less unit test that would not exercise the real listener. The e2e suite's "no button without the event" row remains the one automated guard.

## Design Notes

**Why the install hook lives at the composition root, not inside `Settings.tsx`.** `beforeinstallprompt` fires once, early, and only ever once per session before the app decides whether to show its own UI for it. If the hook were instantiated inside `Settings.tsx`, the event would fire (and be lost, since nothing called `preventDefault()` in time) while the user is still on Today, and the browser's own automatic mini-infobar would appear outside Settings — exactly what AC 3's "never interrupted into the flow" forbids. Mounting it once in `App()` and passing the result down is the same shape `today` already uses to reach every surface that needs it.

**Why `RoutedSurface`'s fallback logic needs to change, not just extend.** Before this story, every route besides `task` was `today`, so "`task` is `null`" and "`route.kind !== 'task'`" were equivalent conditions and the old code could use either. Adding `settings` as a second non-task route breaks that equivalence: the old code's `task === null ? TODAY_ROUTE : route` would silently fold a Settings visit into Today. The fix is narrow — route on `route.kind` directly, and only fall back to Today for the one genuinely ambiguous case (a `task` route naming an id nothing resolves).

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean.
- `npm run test` -- expected: all unit tests pass, including any new router/store cases.
- `npm run test:e2e` -- expected: new `settings.spec.ts` passes at 360px and 1280px, `axe-core` clean; existing suites (especially `tests/e2e/task-detail.spec.ts` and anything asserting Today is reached by default) still pass given the `RoutedSurface` rework.
- `npm run build` -- expected: succeeds.
