---
title: 'Story 3.2: A list per Tag, and every list in one place'
type: 'feature'
created: '2026-12-01'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true
context: []
warnings: [oversized]
deferred: []
baseline_revision: '1edc898196004da53cf70db6e1670f48c18b09a1'
---

<intent-contract>

## Intent

**Problem:** There is no single place that lists everything derivable from a Task's Tags. Today
only shows the three Smart Lists plus an unbanded remainder; a Tag's own list, "All tasks" and
"Untagged" do not exist anywhere, and the Record's tag patch has never actually rendered a tag's
name — it always shows "NO TAG" regardless of `task.tags.length`.

**Approach:** Add a new "Lists" destination (a new hash route, a new `DESTINATIONS` entry) with two
views: an index enumerating every list (the three Smart Lists, one per Tag in use, All tasks,
Untagged) as clickable `Band` rows with live counts, and a detail view — opened by clicking one —
showing that list's `Record`s. Add the membership predicates (`isUntagged`, `hasTag`) and the
`tagsInUse` enumeration to `core/selectors.ts`; extract Today's ad-hoc high-priority-minus-completed
composition into a shared `isActiveHighPriority` predicate so both surfaces use one definition.
Finish the tag patch on `Record.tsx` so it actually names a Task's Tags instead of always reading
"NO TAG".

## Boundaries & Constraints

**Always:**
- Membership for every list (Smart Lists, Tag lists, Untagged) is a predicate in
  `core/selectors.ts` (AD-9); "All tasks" is the unfiltered `listed` array itself, needing no new
  predicate. `tagsInUse` is a derived enumeration, not itself a membership predicate.
- A Tag is "in use" when at least one Task in `listed` (non-archived) carries it (epics.md AC 1).
  Tag comparison is exact-string, case-sensitive — the existing convention (`readTags` in
  `core/task.ts` does no normalization); do not add normalization here.
- The Lists index and every list's detail view read the live, reactive `useTasks()` store exactly
  like `Today.tsx` — no caching, so a newly-accepted Tag's list appears with no reload (AC 3).
- Route state lives only in the URL hash (AD-16), following `src/app/router.ts`'s existing
  `{kind:'task', id}` pattern exactly: add `LISTS_ROUTE = {kind:'lists'}` for the index and
  `{kind:'list', id: string}` for one opened list — same percent-encoding, same
  "can't-decode-falls-back" handling as `decodeId`.
- Reserve five fixed, un-prefixed list ids for the five non-Tag lists: `due-this-week`,
  `need-attention`, `high-priority`, `all`, `untagged`. Every Tag-derived list id carries a
  `tag:` prefix (`tag:${tagName}`, percent-encoded as part of the whole id by `formatRoute`'s
  existing `encodeURIComponent` call) — this is what keeps a Tag literally named `all` or
  `untagged` from ever colliding with a fixed list.
- An unresolvable `{kind:'list', id}` (unknown fixed id, or a `tag:` id naming a Tag no longer in
  use) renders the Lists **index**, not Today and not a rewritten address — the same
  "nothing to report, fall back to the nearest sensible default" rule `router.ts` already states,
  scoped to this destination rather than to the whole app. Do not rewrite the address bar.
- `Shell.tsx`'s `surfaceTitle` stays a pure function of `route.kind` alone (no task/list data), by
  the same precedent `case 'task'` already sets (it shows the generic word "TASK", never the
  Task's own sentence) — both `'lists'` and `'list'` map to one static `labels.shell.lists.title`.
  The specific list's own name is shown inside the content area (the opened list's own `Band`
  label), never duplicated into the shell header.
- Reuse `Band` and `Record` unchanged in shape (AD-16's reuse contract) — `Band`'s `tint` is
  `'none'` for every list this story adds (Tag lists, All tasks, Untagged); only the three existing
  Smart Lists keep their `due-week`/`attention` tints.
- A Tag renders on a Record as one `attention-pale` terrain-patch rectangle naming it (AC 6,
  DESIGN.md: "A tag is a terrain patch in `attention-pale` naming its context") — never colour
  alone. A Task with no Tags keeps the existing plain-text "NO TAG" treatment (no rectangle, UX-DR21:
  absence is a fact, not a prompt) — this asymmetry (rectangle for presence, bare apparatus text for
  absence) mirrors the due pill's own date/em-dash split.

**Never:**
- Do not add a Back control to the Lists detail view — hash history already provides it, the same
  precedent Task detail's own CHECKPOINT decision already set (no approved frame draws one).
- Do not normalize, trim-on-display, or dedupe-case-insensitively any Tag text — tags are exactly
  the strings `core/task.ts` already stores.
- Do not touch Story 3.1's three Smart List predicates' own signatures (`isDueThisWeek`, `isPastDue`,
  `isHighPriority` keep taking exactly what they take today); only wrap `isHighPriority` with the
  new `isActiveHighPriority`, do not edit `isHighPriority` itself.
- Do not build Story 3.3's legend or Story 3.4's Archive destination here.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Tag in use | A Tag carried by ≥1 non-archived Task | That Tag has its own list on the index, with a live count | No error |
| Tag not in use | No non-archived Task carries the Tag | No list exists for it | No error |
| New Tag appears live | A punch accepts a Suggestion adding a new Tag | That Tag's list appears on the index immediately, no reload | No error |
| All tasks | Any non-archived Tasks exist | "All tasks" lists every one of them, including completed-but-unarchived | No error |
| Untagged | A Task with `tags: []` | Appears only in "Untagged", never in any Tag list | No error |
| Tag collision guard | A Tag is literally named `all` or `untagged` | Its list id is `tag:all`/`tag:untagged`, routed and rendered distinctly from the fixed `All tasks`/`Untagged` lists | No error |
| Opening a list | A list row on the index is activated | Navigates to that list's own hash; its `Band` and `Record`s render | No error |
| Unknown list id | `#/lists/tag:nonexistent` or `#/lists/bogus` | Renders the Lists index, address bar left as typed | No error |
| Malformed list id | `#/lists/%` (undecodable) | Renders the Lists index (treated as unresolvable, not as a thrown error) | No error |
| Multiple Tags on one Task | `task.tags = ['school', 'group']` | The tag patch on its Record reads `SCHOOL, GROUP` in one rectangle | No error |
| Tag patch, no Tags | `task.tags = []` | Plain "NO TAG" text, no rectangle (unchanged from today) | No error |

</intent-contract>

## Code Map

- `src/app/router.ts` -- add `LISTS_ROUTE = { kind: 'lists' } as const`; extend `Route` with it and
  with `{ readonly kind: 'list'; readonly id: string }`; add `LISTS_HASH = '#/lists'` and
  `LISTS_PREFIX = '#/lists/'` beside `TASK_PREFIX` (line 58); extend `formatRoute` (67–76) and
  `parseRoute` (90–98) with the two new cases, mirroring the `task` case's `decodeId` use exactly
  (an empty id after the prefix resolves to `LISTS_ROUTE`, same as task's empty-id-to-Today rule).
- `src/ui/shell/Shell.tsx` -- add a `ListsGlyph` (pattern: `TodayGlyph`/`SettingsGlyph`, lines
  37–76); add a `DESTINATIONS` entry (101–114) for `LISTS_ROUTE`, positioned between Today and
  Settings (matches `EXPERIENCE.md`'s stated destination order: Today, Lists, Archive, Settings);
  fix `isCurrent` (116–119) so a destination whose own route is `LISTS_ROUTE` is also current when
  `route.kind === 'list'` (today's single `route.kind === destination.route.kind` check does not
  cover the sub-route); add `'lists'`/`'list'` cases to `surfaceTitle`'s switch (128–137), both
  returning one new `labels.shell.lists.title` (see Boundaries: no per-list title in the shell).
- `src/main.tsx` -- `RoutedSurface` (120–157): add two new render branches, `effectiveRoute.kind ===
  'lists'` and `effectiveRoute.kind === 'list'`, both rendering the new `Lists` component (passing
  `listId={null}` or `listId={effectiveRoute.id}` respectively) inside its own `ErrorBoundary`
  (same `key` pattern as the existing branches). No `effectiveRoute` rewrite needed for an
  unresolvable list id (unlike `task`'s `findRoutedTask` fallback) — `Lists.tsx` resolves that
  itself and renders its own index (see Boundaries).
- `src/core/selectors.ts` -- add `isUntagged(task): boolean` (`task.tags.length === 0`),
  `hasTag(task, tag): boolean` (`task.tags.includes(tag)`), `tagsInUse(tasks): readonly string[]`
  (distinct tags across `tasks`, sorted for a stable render/test order), and
  `isActiveHighPriority(task): boolean` (`isHighPriority(task) && !isCompleted(task)`) — extracted
  from the local lambda `Today.tsx` already has (Story 3.1), so both surfaces share one definition
  (AD-9) instead of drifting.
- `src/ui/today/Today.tsx` -- replace the local `isActiveHighPriority` lambda with the new import
  from `core/selectors.ts`; no other behavior change.
- `src/ui/lists/Lists.tsx` -- **new file**. `Lists({ today, tasks, listId }: { today: LocalDate;
  tasks: readonly Task[]; listId: string | null })`. Computes `listed` the same way `Today.tsx`
  does (`!isArchived`). Resolves the five fixed lists plus every Tag in `tagsInUse(listed)` into a
  small internal descriptor list (`{ id, label, tint, tasks }`); `listId === null` or unresolvable
  renders the index (one clickable `Band`-wrapped row per descriptor, linking to
  `formatRoute({kind:'list', id})`); a resolved `listId` renders that one descriptor's `Band` plus
  its `Record`s (reusing the same rendering shape `Today.tsx`'s `SmartList` already established,
  but local to this file since `Today.tsx`'s `SmartList` is private and its `name` union is closed
  to the three Smart Lists).
- `src/ui/components/Record.tsx` -- `RecordProps.listContext` (currently the closed union
  `'due-this-week'|'need-attention'|'high-priority'|'remainder'`, added in Story 3.1 purely to keep
  `sentenceId` unique when the same Task renders twice on one page) -- widen to `string` so the new
  Lists surface can supply its own distinct value without editing this type again; no behavior
  change for the four existing callers. Replace the tag-patch span's unconditional
  `{labels.record.noTag}` (lines ~405–411) with: `task.tags.length === 0` renders the existing
  plain text unchanged; otherwise renders `task.tags.join(labels.taskDetail.tagSeparator)` inside a
  `bg-attention-pale` rectangle (reuse the `DUE_SLOT`-style padding convention already on this file
  for the due pill, zero radius per DESIGN.md Shapes).
- `src/ui/labels.ts` -- add `shell.lists: { tab, rail, title }` (pattern: `shell.today`, lines
  37–44); add a `lists: { allTasks, untagged }` block (pattern: `today.bands`, lines 102–121) for
  the two fixed non-Smart-List labels.
- `tests/unit/selectors.test.ts` -- unit-test `isUntagged`, `hasTag`, `tagsInUse` (distinct, sorted,
  empty-input case) and `isActiveHighPriority` (true only when high priority and not completed).
- `tests/unit/router.test.ts` -- extend with `formatRoute`/`parseRoute` round-trips for
  `{kind:'lists'}` and `{kind:'list', id}`, including a `tag:` id, an empty-id-after-prefix case,
  and an undecodable id — mirror the existing `task` route's test shapes exactly.
- `tests/e2e/lists.spec.ts` -- **new file**. Covers AC 1–6: Tag-list presence/absence, the
  live-update-with-no-reload case, All tasks/Untagged membership, the `tag:all`/`tag:untagged`
  collision guard, index navigation into a detail view and the unknown/malformed-id fallback to
  the index, the tag patch naming its Tag(s) on a Record, and an axe-core pass on both the index
  and a detail view at both bound widths (matching `task-detail.spec.ts`'s own axe coverage
  pattern).

## Tasks & Acceptance

**Execution:**
- `src/app/router.ts` -- add the `lists`/`list` route kinds, hashes and parse/format cases -- AD-16,
  the one place route spelling lives.
- `src/core/selectors.ts` -- add `isUntagged`, `hasTag`, `tagsInUse`, `isActiveHighPriority` --
  FR-14's membership rules, plus Story 3.1's duplicated high-priority composition unified (AD-9).
- `tests/unit/selectors.test.ts` -- unit-test the four additions.
- `tests/unit/router.test.ts` -- unit-test the two new route kinds' round-trip and fallback paths.
- `src/ui/today/Today.tsx` -- switch to the shared `isActiveHighPriority` -- removes the drift risk.
- `src/ui/lists/Lists.tsx` -- new index + detail surface -- AC 1–4, implements the whole destination.
- `src/ui/shell/Shell.tsx` -- new destination entry, `isCurrent`/`surfaceTitle` extended -- AC 5.
- `src/main.tsx` -- two new routed branches -- wires the route to the surface.
- `src/ui/components/Record.tsx` -- tag patch actually names a Task's Tag(s) -- AC 6, and
  `listContext` widened to `string` for the new surface's own values.
- `src/ui/labels.ts` -- `shell.lists` and `lists.{allTasks,untagged}` labels -- AD-9, plain strings.
- `tests/e2e/lists.spec.ts` -- new e2e coverage for the whole destination, the collision guard, and
  the tag patch.

**Acceptance Criteria:** (verbatim from `epics.md`, Story 3.2 — all 6 apply; see that file for the
authoritative text.)
- AC 1–2: a Tag with ≥1 non-archived Task gets a list; a Tag with none gets no list.
- AC 3: a newly-accepted Tag's list is available without a reload.
- AC 4: the Lists destination enumerates the three Smart Lists, one per Tag in use, All tasks,
  Untagged; opening one shows its records.
- AC 5: Lists is a hash route added to the existing shell, reusing `Record`/`Band`.
- AC 6: a Tag on a record renders as a terrain tag patch naming its context, never colour alone.

## Design Notes

**Why the detail view is a second mode of one `Lists.tsx` rather than two separate components:**
both modes need the same five-fixed-lists-plus-every-Tag-in-use descriptor computation (membership,
label, tint, count), and splitting that computation across two files risks the two disagreeing
about what a list even is. One component, branching on whether `listId` resolves, keeps that
computation in one place — the same reasoning `Today.tsx`'s own `TodayWorkArea`/`SmartList` split
already follows (one shared shape, not two parallel reimplementations).

**Multi-Tag tag patch — one rectangle, names joined, not one patch per Tag:** no mockup or design
doc draws a Record carrying more than one Tag, and DESIGN.md's own phrasing is singular ("a tag is
a terrain patch… naming its context"). A dense 46 px row with a `shrink-0` tag-patch slot has no
drawn precedent for multiple side-by-side patches, and the Task detail surface already treats a
Task's Tags as one comma-joined value (`labels.taskDetail.tagSeparator`) rather than as separate
visual units — this story reuses that same joining convention for the Record's compact view rather
than inventing a second one. Called out here since no planning document settles it explicitly.

**The `tag:` id prefix:** without it, a Tag a user is free to type as literally `all` or `untagged`
(Tags are unvalidated free text, per `core/task.ts`'s `readTags`) would collide with this story's
own reserved ids for the two fixed lists of the same name. The prefix guarantees no Tag-derived id
can ever equal a fixed id, regardless of what text a user types.

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 14 findings — high 0, medium 3, low 9, false 2, maybe-false 0
- findings:
  - `[low]` `patch` `Lists.tsx`'s `buildDescriptors` orders the index as Smart Lists → All tasks →
    Untagged → Tags, but the spec's own Approach text and `epics.md` AC 4's literal wording both
    order it Smart Lists → Tags → All tasks → Untagged. No test pins the order, but the locked
    `epics.md` text is the authoritative sequence. Action: reordered to match.
  - `[low]` `reject` No unit test exists for `Lists.tsx`'s own `buildDescriptors` logic — only slow
    browser-level e2e covers it. The logic is already fully proven by 18 passing e2e cases;
    extracting it into a separately unit-tested pure function is more than a direct correction for
    a gap with no demonstrated defect.
  - `[medium]` `patch` The tag patch (`Record.tsx`) reuses `DUE_SLOT`'s `shrink-0` with no
    max-width or truncation. Traced the flex layout: the tag-patch/priority/due-pill row has no
    `flex-wrap`, and `shrink-0` explicitly forbids the patch from shrinking — a long or
    multi-Tag value (Tags are unvalidated free text, Boundaries) can overflow the 360 px row and
    break this app's otherwise strictly-enforced no-horizontal-scroll invariant, untested by
    `lists.spec.ts`'s only two-short-tags case. Action: added a max-width and truncation to the
    tag-patch span.
  - `[low]` `reject` Widening `listContext` from a closed union to `string` removes the
    compile-time guard against a future `sentenceId` collision. Real tradeoff, but the type
    cannot be re-narrowed without reintroducing the problem the widening was built to solve
    (Tag-derived ids are inherently dynamic strings) — not a fixable defect, an accepted cost.
  - `[low]` `reject` No shared constant names the five reserved fixed list ids — they exist as
    literals in `Lists.tsx` and as prose in `router.ts`'s comments. Real duplication, but nothing
    currently mismatches; introducing a shared constants module for no behavior change is more
    than a direct correction.
  - `[low]` `patch` A hand-edited or corrupted stored document can carry an empty-string Tag
    (`readTags` validates only "is a string", per Story 3.2's own investigation), which
    `tagsInUse` would surface as a blank, unlabeled list row with id `tag:`. Action: `tagsInUse`
    now filters empty strings.
  - `[low]` `reject` The AC 3 e2e test proves the new Tag's list appears after navigating
    Lists → Today → Lists, not with the Lists index still mounted while the punch happens on a
    Record rendered inside a Lists detail view itself (reachable if that Task's own Suggestion is
    still open). The underlying mechanism (live `useTasks()`, recomputed every render) is the same
    one already proven for `Today.tsx`; a second e2e case for an already-proven reactive pattern
    is more than a direct correction for the marginal risk.
  - `[false]` `reject` A list a user is viewing could allegedly "disappear" mid-session if its
    last Task stops qualifying — refuted: completing a Task on a rendered Record never removes
    its Tag (it stays in `listed` until archived after the retention window), and removing a Tag
    or deleting a Task both require navigating to Task detail first, where the user is no longer
    viewing that list. The scenario does not arise through any action available on the same page.
  - `[low]` `patch` The spec's own `warnings: [oversized]` isn't surfaced in the session log —
    fixed directly in this session's own log, same as Story 3.1's identical finding.
  - `[false]` `reject` `isActiveHighPriority`'s doc comment reads as if it pre-existed — refuted:
    it correctly distinguishes the *business rule* ("Story 3.1's completion exclusion" — the
    inline lambda `Today.tsx` already had) from the *function*, which it accurately calls
    "extracted," i.e. newly given a shared, named form in this story.
  - `[medium]` `patch` `sentenceId` (`Record.tsx`) interpolates `listContext` into a template
    literal unencoded. Now that `listContext` is a generic `string` carrying `tag:${tagName}` for
    arbitrary free-text Tags, a Tag containing whitespace (e.g. "school work") produces a
    `sentenceId` with a space in it, which `aria-labelledby` parses as two id tokens, neither of
    which exists — breaking the accessible name for every Record in that Tag's list. Verified by
    reading `Record.tsx:291` directly. Action: `listContext` is now percent-encoded into
    `sentenceId`, same as `task.id` already is.
  - `[low]` `patch` A Task with duplicate Tags (`tags: ['school', 'school']`, reachable via
    Task detail's unvalidated comma-split field) renders the same name twice in its tag patch.
    Action: the tag patch now dedupes before joining.
  - `[low]` `patch` (grouped with the empty-string-Tag finding above — same root cause: `readTags`
    validates only "is a string") — see that row's action.
  - `[medium]` `patch` No test asserts the Lists rail/tab entry's `aria-current` state or the
    shell's title/header while on `#/lists` or an opened list, despite `Shell.tsx`'s `isCurrent`
    and `surfaceTitle` both gaining new branches for exactly this. Verified: neither
    `task-detail.spec.ts`'s shell test nor `lists.spec.ts` asserts `aria-current`,
    `[data-shell="title"]`, or the wordmark/title swap anywhere, so reverting either new branch
    would ship silently. Action: added e2e assertions for both.

## Auto Run Result

**Summary:** Added a new "Lists" destination (hash routes `#/lists` and `#/lists/<id>`) enumerating
the three Smart Lists, one list per Tag in use, All tasks and Untagged, reusing `Band`/`Record`;
opening a list shows its records. Finished the Record's tag patch, which previously always read
"NO TAG" regardless of a Task's actual Tags.

**Files changed:**
- `src/app/router.ts` — `LISTS_ROUTE`, `{kind:'list', id}`, matching `formatRoute`/`parseRoute`.
- `src/core/selectors.ts` — `isActiveHighPriority`, `isUntagged`, `hasTag`, `tagsInUse` (post-review:
  filters empty-string tags).
- `src/ui/lists/Lists.tsx` (new) — index + detail surface (post-review: Tag lists reordered before
  All tasks/Untagged, matching epics.md AC 4's literal order).
- `src/ui/shell/Shell.tsx` — new `LISTS_ROUTE` destination, `isCurrent`/`surfaceTitle` extended.
- `src/main.tsx` — two new routed branches.
- `src/ui/components/Record.tsx` — tag patch now names actual Tags (post-review: deduped,
  max-width/truncated at 360px); `listContext` widened to `string` (post-review: percent-encoded
  into `sentenceId`, closing an `aria-labelledby` collision for a Tag containing whitespace).
- `src/ui/labels.ts` — `shell.lists`, `lists.{allTasks,untagged}`.
- `src/ui/today/Today.tsx` — uses the shared `isActiveHighPriority` instead of a local lambda.
- `tests/unit/selectors.test.ts`, `tests/unit/router.test.ts` — unit coverage for all additions.
- `tests/e2e/lists.spec.ts` (new) — AC 1–6 and the full I/O matrix, plus post-review cases (long/
  multi-Tag overflow, duplicate Tags, whitespace-in-Tag accessible-name).
- `tests/e2e/task-detail.spec.ts` — destination count 2→3; post-review: `aria-current`/title
  assertions for the Lists destination.
- `tests/e2e/course-panel.spec.ts` — stale comment corrected.

**Review findings breakdown** (14 findings, 4 review layers — see Review Triage Log above):
- Patched (8): index Tag-list ordering vs. epics.md AC 4 (low); tag-patch overflow risk at 360px
  (medium); empty-string-Tag blank row (low); duplicate-Tag double rendering (low); `sentenceId`
  `aria-labelledby` collision on a whitespace Tag (medium); missing `aria-current`/title assertions
  for the Lists destination (medium); the oversized-spec warning not surfaced in the session log
  (low, fixed directly in the log).
- Rejected (6): no unit test for `Lists.tsx`'s own logic (low — already proven by 18 e2e cases);
  `listContext` widened, losing a compile-time guard (low — not fixable without reintroducing the
  dynamic-id problem); no shared constant for the five reserved ids (low — no demonstrated
  mismatch); AC 3's "no reload" test not covering the mounted-while-punched-elsewhere case (low —
  same mechanism already proven for `Today.tsx`); a list allegedly disappearing mid-session (false
  — the one same-page action available, completion, never removes a Tag); `isActiveHighPriority`'s
  doc comment reading as misleading (false — accurately distinguishes the pre-existing rule from
  the newly-extracted function).

**Follow-up review recommendation:** `true`. Three `medium`-severity findings were patched this
pass (tag-patch overflow, the `sentenceId` collision, the missing shell-state assertions) — the
rule's "any patched `high`, or two-or-more `medium`" threshold on a first pass is exceeded. Named
unverified risk: the three fixes were verified by the full suite (359/359 e2e — one unrelated,
pre-existing, already-documented flake on first run, passed on rerun in isolation — and 408/408
unit), but a second pass specifically re-examining the tag-patch's new `max-w-[120px] truncate`
against very long real-world Tag text, and the three new accessibility-adjacent fixes together,
would add confidence beyond this run's own tests.

**Verification performed:** `npm run typecheck`, `npm run lint`, `npm run test` (408/408), `npm run
build`, `npx playwright test` (359/359 on rerun) — all run independently after the patch pass.

**Residual risks:** none assessed as blocking. The follow-up review recommendation above is the one
open item carried forward; the single flaky `offline-install.spec.ts` test is pre-existing and
already tracked in `deferred-work.md`, not new here.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean (includes the hex-colour scanner; the tag-patch rectangle must
  use the existing `attention-pale` Tailwind utility, no new raw colour).
- `npm run test` -- expected: all unit tests pass, including the new `selectors.test.ts` and
  `router.test.ts` cases.
- `npx playwright test` -- expected: all e2e tests pass, including the new `lists.spec.ts`.
- `npm run build` -- expected: clean production build.
