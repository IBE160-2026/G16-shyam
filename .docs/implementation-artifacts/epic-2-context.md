# Epic 2 Context: Structure proposed, never imposed

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A Task arrives carrying a proposal — Tags, Priority and a one-line Summary — and the user punches, edits or strikes each part on its own, with one step of undo. Capture never waits for it. This is the product's central claim made operable: the app proposes, the user disposes, one control at a time.

## Stories

- Story 2.1: The Rule Engine proposes Tags, Priority and a Summary
- Story 2.2: Capture never waits for the proposal
- Story 2.3: Punch, edit or strike one control
- Story 2.4: Undo the punch I just made
- Story 2.5: Punch all and Strike all
- Story 2.6: Settings tells the truth with no key

## Requirements & Constraints

- The Rule Engine is a pure, deterministic function: same task text + reference date always produces the same Tags/Priority/Summary, with no ambient time or I/O (NFR-5).
- Tag vocabulary is fixed and exhaustive: `school`, `group`, `work`, `personal` — only these four, matched whole-word, case-insensitive, via the shared tokenizer. Text that matches nothing is a valid empty proposal (`[]`, `medium`), not a failure or empty state. Non-English text (e.g. Norwegian) is an explicit scope boundary, not a bug.
- Priority: any `high` keyword wins `high`; else any `low` keyword wins `low`; else `medium`. `high` beats `low` when both fire.
- Summary is a deterministic truncation of the task text (trimmed, trailing parsed date phrase stripped, capped on a word boundary) — never a model-style summarization.
- The Rule Engine is the guaranteed path: with no API key, no configuration and the device offline, a Suggestion is still produced and reviewable.
- Capture must never block on a Suggestion: the Task is saved and visible within 100 ms of submit (engine excluded), measured by Playwright against a Fixture-sized document (FR-8, NFR-1, SM-4).
- Review is per-control: punching one of Tags/Priority/Summary writes only that field; the other two keep their prior values until independently acted on. Editing a control writes the edited value, not the proposed one. Striking leaves the field untouched, records the strike, and that control is never re-proposed for this Task.
- Undo is a single step, available only immediately after a punch/accept, with no stack and no persistence across reload.
- "Punch all" / "Strike all" are composites of the per-control actions only — they must not introduce a separate code path.
- Settings is the only surface in the product where engine/key state is ever shown. With no key configured it must state plainly that the Rule Engine is serving Suggestions on this device, without framing that as an error.
- Pointer targets ≥24×24 CSS px; Punch and Strike controls must be identical in size, weight, row position, tab order and confirmation cost (neither has a confirmation) — this guards the product's acceptance-rate measurement (SM-C1).
- `axe-core` must report zero violations at 360px and 1280px, no horizontal scroll (NFR-4).
- The engine attribution chip (`R` + engine name spelled out) must be visible wherever any proposal is visible (FR-11).

## Technical Decisions

- **AD-1**: nothing under `src/core/` (including `core/rule-engine.ts`) may touch `window`, `document`, `localStorage`, `fetch`, `process`, `navigator`, `performance`, `crypto`, `Math.random`, React, a Vite-injected value, or read ambient time (`Date.now()`, zero-arg `new Date()`). Calendar arithmetic on an explicitly supplied value is fine and lives in `core/localdate.ts`. Enforced by ESLint.
- **AD-3**: `src/app/suggestion-service.ts` is the only route from the app to any engine. No module under `src/ui/` imports an engine directly. At most one request in flight per Task; a fresh Suggestion is filtered against that Task's struck set before becoming reviewable.
- **AD-7**: Suggestion review state is **recorded**, never derived. A Suggestion that has arrived is persisted with its Task as a review record: the three proposed values, the engine that produced them, and a per-control state of `open`/`punched`/`struck`. A request still in flight is not persisted (so reload shows Task defaults). The undo buffer is a single `lastReview` slot in the store's reducer state (not component state, not persisted) holding the set of field snapshots from the last accept action — any subsequent action clears it. The pending/"start triangle" indicator comes from **two** sources: the in-memory `pendingSuggestionTaskIds` set (added on capture/"Suggest again", removed on attach or terminal failure) **or** a Task carrying an unresolved control — implementing only one will look right in isolation and break on reload.
- **AD-15**: no code path writes a Task field from a Suggestion except a per-control accept or edit. Nothing re-runs the Suggestion Engine without an explicit user request — not editing task text, not reload, not navigation.
- **AD-17**: every control is a native focusable element (no headless component, no clickable `div`) with a visible focus ring from the ink token. Focus moves into the course panel when a Suggestion arrives, and returns to the record when all three controls resolve; the undo control takes focus immediately after a punch. `axe-core` runs in CI via Playwright at both bound viewports (360px, 1280px).
- The `Suggestion` shape and engine results are validated/bounded through a zod schema in `core/suggestion.ts` (AD-4, referenced for context — the adapter/validation side of this is Epic 6's Model Engine work, not in scope here, but the `Suggestion` type and engine attribution are shared).

## UX & Interaction Patterns

- Surfaces: `m2` (capture with course pending), `m3`/`d2` (review, three controls open), `m4`/`d3` (review, editing one control), `m5`/`d4` (review, partial with undo), minimal `m8`/`d7` (Settings).
- The course panel is a `proposed-wash` field bounded by a 1.4px purple rule, holding three numbered controls in the open state — below the record at 360px, beside it at 1280px. It overlaps rules and empty ground but never type.
- Punch all / Strike all render as plain outline controls below the rule, never primary — Strike all exactly as reachable as Punch all.

## Cross-Story Dependencies

- Story 2.1 depends on Story 1.2 (capture) and Story 1.3 (tokenizer, matched date span) from Epic 1.
- Stories 2.2, 2.3, 2.6 depend on Story 2.1 (the Rule Engine and Suggestion shape must exist first).
- Story 2.4 depends on Story 2.3 (undo acts on a punch).
- Story 2.5 depends on Stories 2.3 and 2.4 (Punch all / Strike all compose the per-control + undo mechanics).
- Epic 6 (Model Engine) extends the Settings surface Story 2.6 builds and the `SuggestionService` Story 2.1/2.2 establish — it does not rebuild either.
