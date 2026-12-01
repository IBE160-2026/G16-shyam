# Epic 3 Context: Views you never built

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A user opens the app cold and offline and finds the derived views already populated: Due this week, Need Attention, High priority, and one Smart List per Tag actually in use, plus a legend that explains every mark and ink on screen. Completed work disappears from active lists immediately and, after a retention window, moves into Archive without ever being deleted. Nothing here is hand-maintained — every list is a predicate over existing Task data, computed on render, never stored as membership. This epic turns the raw Task store from Epic 1 into the "already built for you" views the product promises, with no Fixture and no engine involved.

## Stories

- Story 3.1: Today shows the three derived lists (Due this week, Need Attention, High priority)
- Story 3.2: A list per Tag, and every list in one place (Lists destination)
- Story 3.3: The legend publishes what every mark means
- Story 3.4: Completed work leaves the list and lands in Archive

## Requirements & Constraints

- Due-window lists: "Due this week" (current week = Monday–Sunday inclusive, device local time) and "Need Attention" (past due, not completed). A completed Task or one with no due date appears in neither due-window list.
- "High priority" list membership updates immediately on accept/edit/completion.
- One Smart List per Tag actually in use; a Tag with no non-archived Task produces no list; a newly accepted Tag's list appears without a reload.
- Archiving: a completed Task moves out of default views after a retention window, default 30 days (fixed in this epic; user-configurable window is Tier 3 / Epic 8). Archiving is reversible — an archived Task is retrievable, not deleted; restoring clears the completion date (accepted data loss).
- "Need Attention" is deliberately not asserted against the Fixture (Epic 4) — it is covered here by selector unit tests against an injected reference date.
- The canonical label is "Need Attention" (singular) — "Needs Attention" must never appear in code, UI strings, or test selectors.
- Offline correctness re-asserted: every list must render from storage with no error, spinner, or empty state attributable to a missing network; a zero-member list reports a count of zero rather than an empty state.
- All date-dependent logic/tests must use the injected reference date through the Clock port, never the system clock.

## Technical Decisions

- Membership is computed by predicates in `core/selectors.ts` (e.g. `isPastDue`, `isDueThisWeek`, `isHighPriority`), never stored as a flag; this epic adds the Smart List predicates on top of the `isCompleted`/`isArchived`/week-definition groundwork Epic 1 already owns.
- Archive status is derived, not stored: `completedAt !== null && dayDiff(today, completedAt) > retentionDays`, computed on render, never written by a time-triggered sweep. This makes a future configurable retention window free to re-evaluate.
- Predicates own membership, labels own words (AD-9): display strings live only in `src/ui/labels.ts`, separate from the selector that decides membership.
- Time enters only through the Clock port (`today(): LocalDate`); no `Date.now()` or ambient time anywhere in `core/` or in a selector/component — reference dates are injected for every test.
- The Lists and Archive destinations are hash routes added to the existing shell (AD-16); they reuse the Record and Band components already built in Epic 1 rather than introducing new ones.
- Due pill year rule (added to UX-DR12 by sprint-change-proposal-2026-11-27, landing here rather than in Epic 1): the due pill carries the year only when the due date falls outside the current year (`FRI 20 NOV` this year, `FRI 20 NOV 2027` beyond it). This uses the existing `formatFullDate` from `core/localdate.ts`; `formatHeaderDate` (shared by the mobile header) stays unchanged and never carries a year. The comparison must use the Clock port's reference date, never a clock read in `core/` or a component. Three existing tests (`capture.spec.ts:273,283,656`) assert the in-year, no-year rendering exactly and must keep passing unchanged once this lands.
- No raw hex colours outside `src/ui/theme.css`; band colouring (yellow tint, olive, archive blue, none) must resolve from the declared design tokens.

## UX & Interaction Patterns

- Band component: 22 px section header, colour naming the list (yellow tint for Due this week, olive for Need Attention, none for High priority, archive blue for the Archive destination), label left in condensed caps, live count right (computed on render, never stored), 1.2 px `rule-strong` beneath.
- Lists destination enumerates: the three Smart Lists, one list per Tag in use, "All tasks", and "Untagged"; opening one shows its records via the shared Record component.
- A Tag renders on a record as a terrain-patch tag rectangle naming its context — never colour alone.
- Legend: closes every long surface, as content rather than chrome; names every ink and mark in use (course purple, due-window yellow, Need Attention olive, archive blue, control states, start triangle, priority ladder, engine chip). Every state must be conveyed by a mark and an ink together, never colour alone. At 1280 px the legend is its own module in the mosaic.
- Archive destination uses the archive-blue ink and reuses the Record component; a restored Task returns to active lists keeping its punched controls.
- Only empty state in the whole product is first run (Epic 1); every list here, including a Tag list with zero members, shows a count of zero instead.

## Cross-Story Dependencies

- Story 3.1 depends on Story 1.4 (selectors module and shell), Story 1.5 (user-settable due date — this is what makes the UX-DR12 year rule necessary and adds AC 11 to this story), and Story 1.6 (completion).
- Story 3.2 and Story 3.3 both depend on Story 3.1 (the band/list substrate and window predicates).
- Story 3.4 depends on Story 1.6 (completion) and Story 3.1.
- Downstream: Epic 4's harness asserts Smart List placement against the Fixture using the selectors this epic builds (except "Need Attention", which stays covered by this epic's own unit tests, not the Fixture). Epic 8's Story 8.2 later adds the control that makes the retention window configurable, building on this epic's derived-archive-status design.
