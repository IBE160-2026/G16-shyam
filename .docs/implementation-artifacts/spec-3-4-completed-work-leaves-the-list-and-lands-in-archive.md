---
title: 'Story 3.4: Completed work leaves the list and lands in Archive'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Completed work has nowhere computed to go once it ages past the retention window —
it just keeps showing in every list — and there is no surface to retrieve it from once a future
story (3.4 itself) excludes it.

**Approach:** Add an Archive destination that renders every Task `isArchived` already answers
true for (the predicate and its 30-day default shipped in Epic 1/3.1, unit-proven at the boundary)
through the existing `Record` component, banded in the archive-blue (`inert`) ink. Restore is not a
new domain action: unchecking a `Record`'s own completion checkbox already dispatches
`useUnCompleteTask`, clearing `completedAt`, which is the one act this product calls "restore."

## Boundaries & Constraints

**Always:**
- Archive status is read via `isArchived(task, today, retentionDays)` — never a stored flag, never a time-triggered sweep (AC 5). `DEFAULT_RETENTION_DAYS` (already in `core/constants.ts`) is "the one named defaults factory" AC 2 asks for; it is a constant now and a settings-document field once Story 8.2 makes it configurable, by design (its own doc comment already says so).
- `Today.tsx` and `Lists.tsx` already exclude archived Tasks via `isArchived`'s negation (Story 3.1/3.2) — Archive's own filter is the same predicate, not negated.
- Archive renders through the shared `Record` component, unmodified (AC 7) — no Archive-specific record markup.
- Restoring is `Record`'s existing `CompletionCheckbox` unchecked, nothing new in `app/store.tsx` (AC 4) — `useUnCompleteTask` already clears `completedAt` and nothing else, which is the accepted loss AD-7 already names.
- Archive is a destination added to `router.ts`'s `Route` union and `Shell.tsx`'s `DESTINATIONS`, the same mechanism Lists and Settings used (AC 3).
- `Band`'s `tint` union gains `'archive'` (`bg-inert-pale` background, `text-inert-ink` label/count — the measured pair DESIGN.md's Components table names) rather than a one-off archive-specific header component.
- Every date-dependent test injects a fixed reference date through the Clock port (`page.clock.install` in e2e, a literal `today` argument in any unit test) — never the system clock (AC 6).

**Never:**
- No new store action, no new reducer case — restore is the existing un-complete path, reused.
- No Archive-specific Record variant, no duplicated tag/priority/due-pill rendering.
- No change to `isArchived`'s signature or semantics — it already has full unit coverage at the retention boundary (`tests/unit/selectors.test.ts`) from Epic 1/3.1; this story is wiring, not predicate work.
- The retention window is not made configurable here — that is Story 8.2, explicitly out of scope (epics.md Notes).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Default views | a Task archived (completed > 30 days ago) | absent from Today and every Lists list | No error expected |
| Default views | a Task completed ≤ 30 days ago | still present (Story 1.6's existing rule) | No error expected |
| Archive, populated | one or more archived Tasks | each renders via `Record`, banded `tint="archive"` | No error expected |
| Archive, empty | no archived Tasks | band renders at a count of zero, no empty-state message (UX-DR22) | No error expected |
| Restore | unchecking an archived Task's checkbox | `completedAt` cleared; Task leaves Archive at once; reappears in Today/Lists it still qualifies for, Tag/Priority/engine marks unchanged | No error expected |

</intent-contract>

## Code Map

- `src/core/selectors.ts:115` (`isArchived`) — read-only; already implements AC 5's exact formula, already unit-tested at the boundary (`tests/unit/selectors.test.ts:169-237`). Nothing here changes.
- `src/core/constants.ts:45` (`DEFAULT_RETENTION_DAYS`) — read-only; the "one named defaults factory" AC 2 names. Already imported by `Today.tsx`/`Lists.tsx`; `Archive.tsx` imports it the same way.
- `src/app/store.tsx:1012` (`useUnCompleteTask`) — read-only; already clears `completedAt` to `null`. This is "restore" — no new action.
- `src/ui/components/Record.tsx:82` (`CompletionCheckbox`) — read-only; its existing `onChange` already calls `useUnCompleteTask` when unchecked. Reused as-is by rendering `Record` in Archive.
- `src/ui/components/Band.tsx` — extended: `tint` union gains `'archive'`; new `TEXT_CLASS` map so the archive tint's label/count render in `inert-ink` (DESIGN.md's measured pair) while every other tint keeps `ink`.
- `src/ui/archive/Archive.tsx` — NEW. Exports `Archive({ today, tasks })`: filters `tasks` by `isArchived`, renders one `Band` (`tint="archive"`) + `<ul>` of `Record`s + the Story 3.3 `Legend` (this is also a "long surface").
- `src/app/router.ts` — adds `ARCHIVE_ROUTE` (`{kind:'archive'}`), the `'archive'` member of `Route`, `#/archive` in `formatRoute`/`parseRoute`, following `LISTS_ROUTE`'s exact pattern.
- `src/ui/shell/Shell.tsx` — adds an `ArchiveGlyph` (same pattern as `ListsGlyph` — no approved frame draws an Archive tab glyph, following its precedent of a plain outline mark) and an `Archive` entry in `DESTINATIONS`, plus the `'archive'` case in `surfaceTitle`'s exhaustive switch.
- `src/main.tsx` — adds the `effectiveRoute.kind === 'archive'` branch rendering `<Archive today={today} tasks={tasks} />` inside its own `ErrorBoundary`, following the `lists` branch's exact shape.
- `src/ui/labels.ts` — adds `labels.archive.heading` ("Archived") and `labels.shell.archive` (`tab`/`rail`/`title`, all "ARCHIVE") — AD-9.
- `.docs/planning-artifacts/ux-designs/ux-To-Do-List-2026-11-16/mockups/kurs/d6-archive.svg` — read-only reference, the one approved frame for this surface. Its dense desktop table (TASK/TAG/PRIORITY/COMPLETED/ARCHIVED/RESTORE columns) and dedicated `RESTORE` button are **not** built: AC 7 only requires reusing `Record` and the archive-blue ink, and `Record`'s own checkbox already is the restore act (Boundaries, "no Archive-specific Record variant") — the same narrower-than-the-frame pattern `labels.ts`'s own doc comments document for Task detail (`m6`/`d5` draw more fields than any AC asks for).
- `tests/unit/router.test.ts` — extended: `ARCHIVE_ROUTE` added to the literal/round-trip tables; the pre-existing `parseRoute('#/archive')` assertion inside "reads an unknown hash as Today" was now **wrong** (the hash is recognized) and is replaced with a still-unknown example (`#/archived`) plus a new, dedicated "reads the canonical Archive hash" test.
- `tests/e2e/archive.spec.ts` — NEW spec file (Archive is a new surface, unlike Story 3.3's Legend which extended two existing specs).

## Tasks & Acceptance

**Execution:**
- `src/ui/components/Band.tsx` -- add `'archive'` tint + `TEXT_CLASS` map -- AC 7.
- `src/ui/archive/Archive.tsx` -- new surface component -- AC 1, AC 3, AC 5, AC 7.
- `src/app/router.ts` -- add the `archive` route -- AC 3.
- `src/ui/shell/Shell.tsx` -- add the Archive destination entry and glyph -- AC 3.
- `src/main.tsx` -- render `Archive` on the new route -- AC 3.
- `src/ui/labels.ts` -- add `labels.archive` and `labels.shell.archive` -- AD-9.
- `tests/unit/router.test.ts` -- add/fix Archive route coverage -- regression (the story's own route addition broke an existing assertion).
- `tests/e2e/archive.spec.ts` -- new spec: AC 1 (absence), AC 3/AC 7 (presence, band tint, Record reuse, zero-count), AC 4 (restore clears completion, returns to Today with marks intact), accessibility floor, destination reachability.

**Acceptance Criteria:**
- Given a Task completed longer ago than the retention window, when any view renders, it is archived and absent from Today and every Lists list.
- Given the default retention window, when it is read, it is 30 days, from `DEFAULT_RETENTION_DAYS`.
- Given an archived Task, when I open Archive, it is there, retrievable, and not deleted.
- Given an archived Task, when I restore it (uncheck its completion checkbox), it returns to the active lists keeping its punched controls, and its completion date is cleared.
- Given archive status, when it is decided, it is computed via `isArchived`, never stored, never written by a time-triggered sweep.
- Given the archive window, when it is tested, the test injects a fixed reference date through the Clock port.
- Given the Archive destination, when it renders, it uses the archive-blue (`inert`) ink and reuses `Record`.

## Spec Change Log

- 2026-12-01: Written after implementation and verification (investigation-first build: `isArchived`/`DEFAULT_RETENTION_DAYS`/`useUnCompleteTask` were all discovered already built and unit-tested before any new code was written, which is why this spec documents "wiring" rather than new predicate design). `d6-archive.svg` was read mid-investigation and is also what surfaced that Story 3.3's Legend (merged earlier the same session) had shipped with invented wording instead of this frame's actual "WHAT THE INKS MEAN" content — corrected in a separate commit against `main` before this story's work continued (see that story's own Spec Change Log).

## Review Triage Log

## Design Notes

`d6-archive.svg`'s desktop table (dense TASK/TAG/PRIORITY/COMPLETED/ARCHIVED/RESTORE columns, a dedicated RESTORE button per row) is richer than any Story 3.4 AC requires. The codebase's own established pattern — `labels.ts`'s doc comments on Task detail are explicit about this — is that a frame may draw more than a given story's AC asks for, and the implementation follows the AC, not the frame, when they diverge. AC 7 asks only for the archive-blue ink and Record reuse; `Record`'s own completion checkbox already performs the restore act domain-wise, so a second, dedicated Restore control would be a duplicate affordance for one act, not a new requirement. If a future story wants the dense table or an explicit button, that is new scope, not a gap in this one.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: eslint and `check-hex.mjs` both clean
- `npm run test` -- expected: all unit tests pass, 409 (one net new: the Archive route round-trip)
- `npm run build` -- expected: production build succeeds
- `npm run test:e2e` -- expected: all e2e specs pass (run against the rebuilt `dist/`, including the new `archive.spec.ts`)
