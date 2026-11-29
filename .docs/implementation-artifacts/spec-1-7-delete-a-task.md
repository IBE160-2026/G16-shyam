---
title: 'Story 1.7 — Delete a Task'
type: 'feature'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '27c73a8a65d019332072a24f4ed57d467cfb603e'
context: ['{project-root}/.docs/implementation-artifacts/epic-1-context.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing in the app can remove a Task. A sentence typed by mistake is on file for good:
Story 1.5 can empty every field of it and Story 1.6 can tick it off, but neither takes it off the
list, and completion deliberately keeps it for the whole retention window. FR-4 is the one act the
product calls destructive, and it does not exist yet.

**Approach:** Task detail grows the `ACTIONS` block `m6` and `d5` both draw, carrying its one Epic 1
control — `DELETE` — which removes the Task through a new named store action. The record is not
touched: deletion must not be reachable from the checkbox or the row.

## Decisions

**The control confirms itself in place — decided 2026-11-28.** The first press turns `DELETE` into
`CONFIRM DELETE`; the second press removes the Task. Any blur, or leaving the surface, resets it to
`DELETE`. One control, no second button, no dialog, and the frame's geometry survives because only
the word inside the button changes. The frames draw a single plain button, and FR-4's testable list
asks only that deletion be permanent and distinct — but deletion is permanent with no undo anywhere
in Epic 1, and AC 3 asks for a control that is "never reachable by accident", which one press on an
ordinary-looking outlined button does not deliver as plainly as two.

**The address follows the act — decided 2026-11-28.** Deleting the Task you are reading replaces the
hash with `#/today` through `history.replaceState`, in `src/app/router.ts`, the only module allowed
to touch `history`. No history entry is added, so Back still behaves as Story 1.4 built it. The
router's standing rule — leave the address exactly as the user asked for it — was written about an
address the *user* typed; here the app itself made the address stale, so it has something truer to
replace it with.

**Deleting the last Task brings first run back, and that is accepted — decided 2026-11-28.** Today
renders `FirstRun` whenever the listed count is zero, which `deferred-work.md` routes to this story
as a conflict with UX-DR22's claim that first run is the product's only empty state. The accepted
reading: `NOTHING ON FILE YET` / `0 TASKS` is literally true of a list the user emptied, so no copy
is lying and no locked document needs correcting. No persisted "has had a Task" flag is introduced —
the task document's schema has deliberately avoided one since Story 1.2. The `deferred-work.md`
entry is closed by this decision.

## Boundaries & Constraints

**Always:**
- One new named action on the store, removing one Task by id. The store stays the only writer
  (AD-6); the deletion is persisted by the same reducer that performs it.
- Deletion is permanent and total: the Task is gone from state and from the stored document, not
  flagged, not moved, not retained under a second key (AC 1). It is absent after a reload.
- `DELETE` lives on Task detail only, inside the `ACTIONS` block, drawn exactly as `m6` and `d5`
  draw it: a `surface` fill, one 1 px `ink-secondary` hairline, `ink` apparatus text, 26 px high.
  Never filled, never primary, and never a colour of its own — there is no destructive ink in this
  world and none is being invented (UX-DR20, DESIGN.md token set).
- The block is opened by an `ACTIONS` heading and a 1.2 px `rule-strong` line — `DESIGN.md`:
  "blocks are bounded by a 1.2px `rule-strong`", and both shipped surfaces already draw their
  block rules that way. `m6` strokes this particular line in `rule` instead; DESIGN.md wins over a
  frame by its own rule, and matching the block directly above it on the same surface matters more
  than matching one SVG stroke. Do not "correct" it to `rule`.
- Deletion is distinct from completion and from Archive in both wording and reach: the two acts sit
  on different surfaces, the delete control names itself, and no other control implies it (AC 2,
  AC 3, UX-DR18).
- The control is two-step: `DELETE`, then `CONFIRM DELETE`. The armed state is carried by the
  **word**, never by a colour or a change of shape (UX-DR20), and both words come from
  `src/ui/labels.ts`. It is one `button` throughout, so its accessible name changes rather than a
  second control appearing beneath the first.
- The armed state is local, transient and never persisted: it resets on blur and cannot survive
  leaving the surface. Nothing about arming reaches the store or the document.
- Deleting the Task on screen replaces the hash with `#/today`. `replaceState` fires no
  `hashchange`, so the route hook must be re-synced rather than left holding the old hash.
- Every display string comes from `src/ui/labels.ts` (AD-9).
- `src/app/store.tsx` is on `CAPTURE_PATH` (`tests/unit/store.test.ts`): no `async`, no `await`, no
  `Promise`, no timer may appear in it.
- `src/core/**` stays pure and unchanged. Deletion needs no domain function: it is the absence of a
  Task, not a property of one.

**Never:**
- No delete control on the record — not on the checkbox, not on the row, not behind a swipe, a
  long-press or a context menu (AC 3). The record keeps exactly the two controls Story 1.6 left it.
- No soft delete, no trash, no restore, no `deletedAt`, and no second storage key. Archive is for
  completed Tasks and is not where a deleted one goes (AC 2).
- No `window.confirm`, no `alert`, and no modal dialog: this world draws no box inside a box, and
  the product has no overlay component (DESIGN.md geometry). The confirmation is the control's own
  second press and nothing else — no confirm row, no prose line, no second button.
- No `pushState` and no history entry for the post-delete address, and no navigation on any other
  mutation: this is the one act in the product that writes the URL.
- No persisted first-run flag, and no new copy for an emptied list.
- No Suggestion Engine, no network, no re-proposal (FR-3, AD-15).
- No change to `core/selectors.ts`, to the archive filter, or to what Today's predicate contains.
- No new design token and no purple.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Arm the control | Task detail, first press | the word becomes `CONFIRM DELETE`; nothing is deleted and nothing is written | N/A |
| Abandon the arming | armed, then blur or leave the surface | the word is `DELETE` again; the Task is untouched | N/A |
| Delete a Task | 3 Tasks, Task detail open, armed | that Task is gone from state and from the document; Today lists the other two | N/A |
| Delete, then reload | deleted Task | it is still absent; nothing restores it | N/A |
| Delete one of several | 3 records | the other two are untouched, byte for byte, and keep their order | N/A |
| Delete a completed Task | ticked Task | deleted like any other; completion is not a precondition and not a shield | N/A |
| Delete from the detail surface | Task detail open | the surface is Today, the Task absent from the list, and the hash is `#/today` | N/A |
| Delete the only Task | 1 Task | the document holds zero Tasks and the first-run surface returns, as decided | N/A |
| The record | any Task | offers no delete: exactly two controls, the open overlay and the checkbox | N/A |
| Deleted id in the hash | `#/task/<deleted id>` reloaded | Today renders; no empty detail surface, nothing thrown | N/A |
| Delete | any | no network request of any kind | N/A |
| Keyboard only | Tab to `DELETE`, press Enter twice | the control arms, then deletes; the ring is visible throughout | N/A |
| Keyboard, abandoned | armed, then Tab away | the word is `DELETE` again | N/A |
| Task detail, both widths | 360 / 1280 px | `axe-core` clean, every target >= 24 px, no horizontal scroll | N/A |

</frozen-after-approval>

## Code Map

**Reuse as-is — do not change:**
- `src/main.tsx:98` `RoutedSurface` and `:128` `findRoutedTask` — **a task route whose id matches no
  Task already renders Today**, with the shell following the surface rather than the hash. Its doc
  comment names "a link kept after the Task was deleted" as the case it exists for. Deletion
  therefore needs no navigation code and no router change; Question 2 is only about the address bar.
- `src/app/router.ts:131` `canonicalHash` — the existing `window.history.replaceState` call and the
  precedent for how this module writes the address. `useRoute`'s listener re-reads
  `window.location.hash`, which is what makes a synthetic `hashchange` enough to re-sync it.
- `src/ui/task-detail/TaskDetail.tsx:463` — the `CLEAR DATE` button is the surface's existing button
  idiom: `type="button"`, a `data-action` hook, `border-ink bg-surface`, apparatus type, and
  `outline-offset-2 outline-ink focus-visible:outline-2`. `DELETE` reuses the shape with the
  frame's `ink-secondary` hairline. Do not restyle `CLEAR DATE` to match.
- `src/core/selectors.ts`, `src/core/task.ts` — untouched. Deletion is an absence, not a field.
- `tests/e2e/helpers.ts` — `seed`, `taskDocument`, `fixtureTask`, `storedItems`,
  `accessibilityViolations`, `expectTargetFloor`, `expectNoHorizontalScroll` all exist. No new
  helper should be needed.

**Changed by this story:**
- `src/app/store.tsx` — add `task/deleted` to `Action`, its reducer case, and the dispatching hook.
  `mergeOneTask` (added in Story 1.6) does not fit — removal is a `filter`, not a merge — so write
  the case beside it and keep its contract: **return the identical state object when the id matches
  nothing**, or `createPersistingReducer` will write a document that did not move.
- `src/app/router.ts` — add the one exported function that replaces the current address with a
  route and re-syncs the hook. It stays here because `location` and `history` are on AD-1's ban
  list and this module is the only place in the product that names either.
- `src/ui/task-detail/TaskDetail.tsx` — the `ACTIONS` block after the `<dl>`, carrying `DELETE`
  alone, plus the one piece of local state in the file that is not a field draft: whether the
  control is armed. `m6` draws three controls there; the other two are not Epic 1's. `COMPLETE` would be a
  second completion control, which Story 1.6's frozen Never list forbids outright, and
  `SUGGEST AGAIN` is Epic 2's (FR-11). The two caption lines beneath them in `m6`/`d5` belong to
  those two controls and are omitted with them.
- `src/ui/labels.ts` — the `ACTIONS` heading and both of the control's words, in a new `actions`
  block under `taskDetail`.
- `tests/unit/store.test.ts` — reducer cases for the new action. **Two existing gates live here:**
  `CAPTURE_PATH` (already lists `app/store.tsx`) and the `src/`-wide sweeps for a second storage
  writer.
- `tests/unit/router.test.ts` — one case for the new function if it is unit-testable without a DOM;
  the suite runs on `environment: 'node'`, so a function touching `history` is proved in e2e
  instead. Do not add a DOM test environment for it.
- `tests/e2e/deletion.spec.ts` — new: the matrix above, at both widths.

**Gates that fail loudly if disturbed:** `tests/unit/core-purity.test.ts`,
`tests/unit/theme-tokens.test.ts` and `scripts/check-hex.mjs` — the control's hairline must be the
`ink-secondary` token, never a hex literal. `axe-core` runs un-tagged at both widths; it does **not**
enforce 24 px (`target-size` ships disabled), which is why `expectTargetFloor` exists and is already
called on Task detail by `tests/e2e/task-detail.spec.ts:1113` — so the new button is measured by an
existing gate the moment it exists. Console silence is asserted on the built artifact.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/store.tsx` -- one named action carrying the id, its reducer case as a `filter` that
      returns the identical state for an unknown id, and the dispatching hook; keep the file free of
      `async`/`Promise`/timers -- AC 1, AD-6
- [x] `src/ui/labels.ts` -- the `ACTIONS` heading and both control words -- AD-9, UX-DR18
- [x] `src/app/router.ts` -- one exported function replacing the current address with a route, with
      the re-sync `replaceState` does not give for free -- AC 1
- [x] `src/ui/task-detail/TaskDetail.tsx` -- the `ACTIONS` block with its heading and rule; the
      two-step `DELETE` / `CONFIRM DELETE` button at the frame's treatment and >= 24 px, resetting
      on blur, wired to the hook and to the address replacement -- AC 2, AC 3, AD-17
- [x] `tests/unit/store.test.ts` -- the action: the named Task is removed, the others are identical
      by reference and keep their order, an unknown id returns the identical state object, the
      write goes through the reducer, and the Task stays deleted when the write is refused -- AC 1
- [x] `tests/e2e/deletion.spec.ts` -- every matrix row at both widths, including the two-step arming
      and its reset, reload survival, the untouched neighbours, the record offering no delete, the
      address after deleting, the first-run return, keyboard operation, no network,
      `expectTargetFloor` and `axe-core` clean -- AC 1, AC 2, AC 3

**Acceptance Criteria:** the three from `epics.md`:

1. **Given** a Task **When** I delete it **Then** it is absent from every view and from storage
   after a reload (FR-4).
2. **Given** deletion **When** it is offered **Then** it is distinct from completion and from
   Archive, and no other action implies it (FR-4, UX-DR18).
3. **Given** the delete control **When** it is used **Then** it is the only destructive act in the
   product and is never reachable by accident from the checkbox or the record body (UX-DR18).

## Implementation Notes

**`removeOneTask` sits beside `mergeOneTask`, not inside it.** Deletion is a
`filter`, not a merge with an emptying patch — there is no field to write, the
Task simply stops being in the array — but it keeps `mergeOneTask`'s one
load-bearing contract: an id matching nothing returns the **identical** state
object, so `createPersistingReducer`'s reference comparison on `tasks` still
decides correctly whether to write.

**No unit test was added for `replaceRoute`.** `tests/unit/router.test.ts` runs
with `environment: 'node'` and `replaceRoute` touches `window.history` and
dispatches a `HashChangeEvent`, so it is proved in
`tests/e2e/deletion.spec.ts` ("takes the address with it, and adds no history
entry") instead, per the Code Map's own instruction not to add a DOM test
environment for one function.

**The two-step control is one `<button>` whose accessible name changes.**
`DeleteControl` in `src/ui/task-detail/TaskDetail.tsx` holds the arming as a
single `useState<boolean>`, reset in `onBlur`; the second press calls
`deleteTask(task.id)` then `replaceRoute(TODAY_ROUTE)` in that order, so the
write lands before the address changes. No confirm row, no second element, no
colour change — only the word (`DELETE` / `CONFIRM DELETE`) moves, matching the
frames' quiet, outlined, `ink-secondary`-hairline treatment exactly.

**`m6`'s `ACTIONS` rule stays `rule-strong`, not `rule`** — the deliberate
divergence from the frame recorded in the Decisions above, so a reviewer
diffing against `m6` pixel-for-pixel will find this one line disagrees on
purpose.

**Verification.** `npm run typecheck`, `npm run lint` (eslint + the hex
scanner), `npm test` (309 unit tests, including the ten new
`task/deleted` cases), `npm run build`, `npm run test:e2e` (255 Playwright
cases across the `mobile-360`, `desktop-1280` and `dev-server` projects,
`deletion.spec.ts`'s full matrix included) and
`node scripts/check-bundle-key.mjs dist` were all run clean, in that order,
against the working tree as handed over.

## Spec Change Log

## Review Triage Log

- [blind-hunter] Implementation Notes' Verification paragraph claims "309 unit tests, including
  the fourteen new `task/deleted` cases." **low** — `tests/unit/store.test.ts`'s
  `describe('task/deleted', ...)` block contains exactly 10 `it(...)` cases, not 14; the stated
  count is wrong. -> patch
- [blind-hunter] `deferred-work.md`'s resolution and the session log lean on Story 1.7's frozen
  Decisions as the authority closing the UX-DR22 conflict, but that text isn't part of this diff.
  **false** — the frozen Decisions section (committed at baseline, untouched by this diff) does
  contain "Deleting the last Task brings first run back, and that is accepted," with the exact
  reasoning `deferred-work.md` cites; fully checkable in the repo, just not from the diff hunk
  alone. -> reject
- [blind-hunter] Spec frontmatter status (`in-review`) and `sprint-status.yaml` (`review`) use
  different words for what should be the same state. **false** — the two files track
  independently-documented status vocabularies (spec: draft/ready-for-dev/in-progress/in-review/
  done; sprint-status.yaml's own header comment: backlog/ready-for-dev/in-progress/review/done);
  not drift, by design. -> reject
- [blind-hunter] + [verification-gap] `data-armed` on the delete button is never read by CSS or
  asserted by any test. **low** — confirmed by grep: the only occurrence of `data-armed` in the
  repo is the write site at `TaskDetail.tsx:477`; dead markup. -> patch
- [blind-hunter] Armed state could survive onto a different Task's control when switching detail
  routes directly. **false** — `src/main.tsx:109` keys the detail surface's `ErrorBoundary` by
  `` task/${task.id} ``, remounting `TaskDetail` (and `DeleteControl`'s local `useState`) on every
  task-id change, so armed state cannot carry over. -> reject
- [blind-hunter] "renders Today for a deleted id left in the hash" only listens for `pageerror`,
  not `console`, so a console warning specific to that reload path would pass silently. **low** —
  confirmed in `tests/e2e/deletion.spec.ts:296-316`: only `page.on('pageerror', ...)` is wired; the
  separate console-silence test at `:334` exercises a different flow (arm/blur/delete from an
  already-open detail) and never re-navigates to a stale hash, so this specific path has no
  console assertion anywhere in the suite. -> patch
- [blind-hunter] The `h2`-vs-`h3` comment assumes the field block's own heading is removed from the
  accessibility tree ("hidden"); if only visually hidden, `axe-core`'s `heading-order` would still
  flag it. **false** — `TaskDetail.tsx:316-317` hides that `h2` with Tailwind's `hidden xl:block`
  (`display:none` below the `xl` breakpoint — true removal, not `sr-only`). Above `xl` it is
  visible alongside the new `ACTIONS` `h2`, but two sibling `h2`s at the same level is not a
  `heading-order` violation either way. -> reject
- [blind-hunter] `DeleteControl` takes the whole `task: Task` prop but reads only `task.id`; a
  narrower `id: string` prop would be more honest. **false** — no concrete caller divergence or
  runtime harm named; a stylistic preference, not a defect. -> reject
- [blind-hunter] Neither the resolution nor the tests address a second tab left open on the Today
  list when the last Task is deleted in another tab. **low**, real but pre-existing — no
  cross-tab `storage` listener exists anywhere in `src/` (confirmed by grep), so every mutation in
  this app already has this characteristic; not caused by Story 1.7. -> defer
- [blind-hunter] `task-detail.spec.ts` pins the two buttons' DOM order via `data-action` array
  equality rather than independent per-control assertions. **false** — the asserted order
  (`clear-due-date` then `delete-task`) matches the spec's own Code Map instruction that the
  `ACTIONS` block sits "after the `<dl>`"; the test encodes the intended, spec'd render order, not
  an arbitrary coupling. -> reject
- [blind-hunter] Session log states "no production code was changed in this session" while the
  reviewed diff bundles substantial production changes. **false** — the same log entry explains,
  in the same paragraph, that the working tree already held all six Code Map files uncommitted
  before the session began; accurate in its own stated context. -> reject
- [blind-hunter] `issues.md` closes three Story 1.7 items without one flagging that merge-to-main
  depends on code review. **false** — the one new open item logged already states both tracking
  files stay below `done` until `bmad-code-review` runs, which is the merge gate per `CLAUDE.md`.
  -> reject
- [edge-case-hunter] Escape while `DeleteControl` is armed/focused has no handler; the control
  stays on `CONFIRM DELETE` with no keyboard way to cancel short of changing focus. **false, out
  of scope** — the frozen Decisions enumerate the reset conditions exhaustively ("Any blur, or
  leaving the surface, resets it to `DELETE`"), and the frozen Boundaries repeat only "blur" and
  "leaving the surface." Tab-away (blur) is the one keyboard-abandonment path the frozen I/O
  matrix tests ("Keyboard, abandoned"); Escape-to-cancel is intent the frozen spec excludes, not a
  gap in it. -> reject
- [verification-gap] No verification gaps found across `removeOneTask`/`task/deleted`,
  `replaceRoute`, `DeleteControl`'s arm/confirm/disarm cycle, and the updated button-count/order
  assertions. -> no action

## Design Notes

**The frames settle the treatment, and they are emphatic about it.** `m6` draws the `ACTIONS` block
at x=14 y=451: the heading in 10.5 px apparatus `ink`, a 1.2 px `rule` beneath it, then three 26 px
controls — `COMPLETE` filled `ink` with `surface` text, then `SUGGEST AGAIN` and `DELETE` both
outlined in `surface` with a 1 px `#5C5345` (`ink-secondary`) hairline and `ink` text. `d5` repeats
it in the right column at y=420 with the same three widths and the same inks. **Delete is the
quietest of the three**, identical to the benign control beside it: this product does not shout at
you before you remove your own sentence, and it has no red to shout with.

**Why the two-step is one button and not two.** A confirm row with its own controls is the modal
this world forbids, drawn flat. Changing the word inside the control the user already pressed keeps
the frame's geometry exactly, keeps the tab order at one stop, and makes the armed state something a
screen reader announces for free: the accessible name of the focused button changes, which is the
same mark-and-word discipline UX-DR20 asks for everywhere else. The reset on blur is what keeps an
armed control from waiting silently for a press the user has forgotten about.

**The hazard in the address replacement.** `history.replaceState` fires no `hashchange`, so
`useRoute` would keep the hash it last read and the route hook would quietly disagree with the
address bar. Today still renders either way — `findRoutedTask` answers `null` for a deleted id — so
the bug would not show up as a broken surface, which is exactly why it has to be handled on purpose:
dispatch the event the browser does not, and the one subscription in the product re-reads the address
the way it does for every other change.

**Why no domain change.** Deletion is the only mutation with nothing to validate: there is no value
to parse, no field to narrow, no date to resolve. The reducer drops one element and the adapter
writes the shorter array.

**Why the e2e spec must capture rather than seed for the reload rows.** `seed` registers an init
script that re-runs on every navigation, so a seeded Task reappears after `page.reload()` and the
test would assert the init script rather than the product — the same trap Story 1.6's spec records.

## Verification

**Commands:**
- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0, eslint and the hex scanner
- `npm test` -- expected: the new store cases pass alongside the existing suites
- `npm run build && npm run test:e2e` -- expected: every matrix row passes at 360 px and 1280 px;
  `expectTargetFloor` clean on Task detail with the button live; `axe-core` clean; no console output
- `node scripts/check-bundle-key.mjs dist` -- expected: exit 0

**Manual checks:**
- Press `DELETE` once: the word becomes `CONFIRM DELETE` and nothing else moves. Click elsewhere:
  it is `DELETE` again.
- Press it twice: Today appears with the Task gone and the address reads `#/today`.
- Reload: it is still gone, and the count is one lower.
- Tab to `DELETE`: the ring is visible and Enter operates it.
- On Today, confirm no record offers a delete anywhere: not the checkbox, not the row.
