# Epic 8 Context: Refinements that may be cut

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Epic 8 delivers three independent, additive Tier 3 refinements that round out the core experience
but are not required for it to work: an explicit way to ask the Suggestion Engine for a fresh
proposal on a Task, a user-configurable retention window for completed Tasks (replacing the fixed
30-day default), and a Project field for grouping Tasks. All three are deliberately scoped so that
cutting the whole epic — or any one story in it — is a file deletion, never surgery across the rest
of the app. This is the first epic cut if the schedule tightens.

## Stories

- Story 8.1: Ask for a fresh proposal ("Suggest again")
- Story 8.2: Choose how long completed Tasks stay (configurable retention window)
- Story 8.3: Group Tasks under a Project

## Requirements & Constraints

- **Suggest again** is explicit and user-triggered only; nothing else re-runs the Suggestion Engine
  (not editing task text, not a reload, not navigation). It produces a new Suggestion that goes
  through the same per-control review flow as any other, replaces the pending Suggestion, obeys the
  existing gate/fallback rules, and never overwrites already-accepted values until the user accepts
  the new Suggestion's matching part. It becomes available after a Suggestion was rejected (in whole
  or in part) or the task text was edited.
- **Retention window** is user-configurable in Settings, defaulting to 30 days when unset. Changing
  it re-evaluates existing completed Tasks immediately — there is no migration and no background
  sweep, because archive status is a computed value, not a stored flag.
- **Project** is a user-named, user-assigned grouping on a Task (never derived). It is shown on Task
  detail and persists like any other Task field. It is an optional property that no Tier 1 selector
  or Smart List logic reads.
- All three capabilities are additive by construction: Tier 1 code must not come to depend on any of
  them, so that cutting this epic removes nothing Tier 1 needs.

## Technical Decisions

- **Additivity rule (AD-10):** Tier 1 may never depend on Tier 2/Tier 3 capabilities. The Project
  field and the configurable window are inert settings/properties Tier 1 ignores. "Suggest again" is
  the one stated exception: it adds a call path into `SuggestionService` and depends on the
  struck-set filter, so cutting it removes a path (unlike the other two, which only remove an unread
  property or a settings value). No feature-flag machinery is introduced for any of this — cutting
  means deleting the file.
- **Review discipline (AD-15):** no code path may write a Task field from a Suggestion except a
  per-control accept or edit. "Suggest again" must route through this same discipline — it produces
  a new reviewable Suggestion, it does not write fields itself.
- **Derived vs. recorded state (AD-7):** archive status is computed from `completedAt` and the
  retention window at render time (`completedAt !== null && dayDiff(today, completedAt) >
  retentionDays`), never stored as a flag. This is what makes Story 8.2's re-evaluation-on-change
  free rather than a migration.
- **Persistence (AD-6):** the retention window lives in the `todo.settings.v1` key, behind the
  single synchronous storage port, read/written only through the one named defaults factory (fail-safe
  default: 30 days). The Project field lives on the Task document in `todo.tasks.v1`.
- Date-dependent behavior (the retention window's day-diff math) must be tested against a fixed
  injected reference date, never the system clock.

## Cross-Story Dependencies

- Story 8.1 depends on Epic 2 (the `SuggestionService` path and the struck-set filter it reuses).
- Story 8.2 depends on Epic 3 (the fixed 30-day retention window it makes configurable) and on the
  Settings surface built in Epic 2.
- Story 8.3 depends on Epic 1's Task-editing surface (Project is added to the same per-field edit
  flow as every other Task field).
- No story inside Epic 8 depends on another story inside Epic 8; all three are independently
  cuttable. Cutting Epic 8 removes no prerequisite of any epic that remains.
