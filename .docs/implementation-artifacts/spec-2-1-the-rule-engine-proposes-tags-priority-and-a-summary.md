---
title: 'The Rule Engine proposes Tags, Priority and a Summary'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
baseline_commit: '58566a5c67300589932f904ddbd1291601994e3e'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A captured Task has no Tags, default Priority and no Summary — the product's central claim ("the app proposes, you dispose") is not yet real; every Task just sits with its defaults forever.

**Approach:** Add a pure keyword-matching `core/rule-engine.ts` (FR-7's fixed tables) plus a shared `Suggestion` shape in `core/suggestion.ts`, route it through a new `app/suggestion-service.ts` (AD-3) that attaches a Suggestion to a Task right after capture, persist it as a per-control review record on the Task (AD-7, all three controls start `open`), and render it as a read-only three-control course panel with an engine chip. Punching, editing, striking and undo are Stories 2.3/2.4 — this story only makes the proposal appear and persist correctly.

## Boundaries & Constraints

**Always:**
- Tag table: `school` (assignment, exam, lecture, course, study, homework, submit, IBE160), `group` (group, meeting, team, presentation, classmate), `work` (shift, work, boss, invoice, timesheet, customer), `personal` (buy, call, doctor, rent, gym, birthday, clean, pay). Every Tag with ≥1 keyword match is proposed, in this table order.
- Priority table: `high` (urgent, asap, deadline, due, exam, submit, important, today, tomorrow) beats `low` (someday, maybe, eventually, sometime, whenever, later, optional) beats `medium` (no match).
- All matching is whole-word, case-insensitive, via `core/tokenize.ts`'s existing `findFirstPhrase`/`words` — do not re-implement word boundaries.
- `core/rule-engine.ts` and `core/suggestion.ts` are pure (AD-1): no clock, no I/O, same input → same output always.
- Summary = task text, trimmed; if a due-date word was parsed (`parseDateWord`'s returned `span`), strip that span's characters; then cap at `SUMMARY_MAX_LENGTH` (a new `core/constants.ts` constant) on a word boundary. Never a model-style summarization.
- The review record persists per-control state (`open`/`punched`/`struck`) with the Task; all three start `open` in this story (AD-7).
- No module under `src/ui/` imports `core/rule-engine.ts` directly — only `app/suggestion-service.ts` does (AD-3).
- Engine chip (`R` + "Rule Engine" spelled out) renders wherever the course panel renders (FR-11).
- Every control in the panel is a native focusable element, ≥24×24 CSS px target, visible focus ring (AD-17); focus moves to control 1 (Tags) when the panel first renders for a Task.
- With no API Key and offline, capture still produces a reviewable Suggestion (FR-7, NFR-3) — true by construction since only the Rule Engine exists.

**Never:**
- No `pendingSuggestionTaskIds` / in-flight indicator — Story 2.2.
- No Punch/Edit/Strike/Undo behavior — Stories 2.3/2.4. Controls render `open` only; nothing in this story can transition them.
- No Model Engine, no Settings surface, no API key handling — Epic 6 / Story 2.6.
- No new route. The panel renders in place, attached to the record it belongs to.
- **Decision (2026-11-29):** the course panel renders inline — directly below/beside the `Record` row wherever the Task appears (Today's list, Task detail) — using the `start-triangle` slot already reserved in `Record.tsx`. No `#/review/<id>` route; AD-16's six-route list is satisfied by a later story if ever needed, not this one.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Worked example | "Submit assignment in IBE160 Friday", ref 2026-11-16 (Mon) | Tags `[school]`, Priority `high`, dueDate 2026-11-20 (from existing date-word parse), Summary = trimmed text with "Friday" span stripped | N/A |
| No keyword match | "Figure out the thing" | Tags `[]`, Priority `medium`, panel still renders with 3 open controls — not an empty/failure state | N/A |
| Multi-tag | "group meeting with my boss for the invoice" | Tags `[group, work]`, in table order | N/A |
| high beats low | "deadline due someday" | Priority `high` | N/A |
| Non-English scope boundary | "Lever innlevering i IBE160" | Tags `[]`, Priority `medium` — no match is correct, not a bug | N/A |
| Determinism | Same text + same reference date, run twice | Byte-identical Suggestion both times | N/A |

</frozen-after-approval>

## Code Map

- `src/core/task.ts` -- `Task` interface gains an optional `readonly suggestion: TaskSuggestion | null` field (new type, see Design Notes); `validateTask` gains matching read/validate logic, defaulting absent to `null` (no schema bump — optional field, AD-6).
- `src/core/tokenize.ts` -- reuse `findFirstPhrase`, `words` as-is; no changes.
- `src/core/date-words.ts` -- reuse `parseDateWord`'s returned `span` to strip the date phrase from the Summary; no changes to this file.
- `src/core/constants.ts` -- add `SUMMARY_MAX_LENGTH` beside existing constants.
- `src/app/store.tsx` -- `captureTask` (line ~278) currently returns a bare `Task`; after creation, call the new suggestion service synchronously and attach its result before dispatching `task/created` (Rule Engine has no I/O, so this stays synchronous and inside FR-8's 100 ms budget without needing Story 2.2's async machinery).
- `src/ui/components/Record.tsx` -- the `start-triangle` span (line 298, currently `data-open="false"` dead) becomes live: `true` when any control on `task.suggestion.review` is `open`; mount the course panel component below the row when a Suggestion exists.
- `src/ui/labels.ts` -- add a `courseEngine` or similar block: engine chip text ("Rule Engine"), control numerals/names if any are spoken, panel heading if any.
- `.docs/planning-artifacts/ux-designs/ux-To-Do-List-2026-11-16/DESIGN.md` lines 219–230 -- visual spec for Control (open state: white fill, 1.8px `proposed` stroke, purple numeral) and Course panel (`proposed-wash` field, 1.4px purple rule) and Engine chip (10px box, `R` + name). Tokens: `proposed #8E2E7E`, `proposed-wash #F8EAF4`.
- `tests/unit/tokenize.test.ts`, `tests/unit/date-words.test.ts` -- existing pattern to follow for the new `tests/unit/rule-engine.test.ts`.
- `tests/unit/store.test.ts` -- existing reducer-test pattern to extend for the new suggestion-attach behavior.
- `tests/unit/core-purity.test.ts` -- scans all of `src/core/` for AD-1 violations; `rule-engine.ts` and `suggestion.ts` must pass it with no changes to the test itself.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/suggestion.ts` -- define `Tag` (`'school'|'group'|'work'|'personal'`), `TAGS`, `Suggestion { tags, priority, summary, engine }`, `ControlState ('open'|'punched'|'struck')`, `TaskSuggestion { engine, tags: {value, state}, priority: {value, state}, summary: {value, state} }` -- the shared shape both engines and the store use (AD-3, AD-7).
- [x] `src/core/rule-engine.ts` -- pure `proposeSuggestion(text: string, dueDateSpan: Span | null): Suggestion` implementing FR-7's tables and the Summary rule.
- [x] `src/core/constants.ts` -- add `SUMMARY_MAX_LENGTH`.
- [x] `src/core/task.ts` -- add `suggestion` field, extend `validateTask`.
- [x] `src/app/suggestion-service.ts` -- `proposeForTask(task: Task, dueDateSpan: Span | null): TaskSuggestion` (signature carries the due-date span too — see Spec Change Log), calling `rule-engine.ts` and wrapping the result with all-`open` review state (AD-3's described module, Rule-Engine-only for now).
- [x] `src/app/store.tsx` -- wire `captureTask` to call the service and attach the `TaskSuggestion` before the Task is first dispatched.
- [x] `src/ui/components/CoursePanel.tsx` (new) -- renders the `proposed-wash` field, 1.4px purple rule, three numbered controls in `open` state; focus moves to control 1 on mount. (The purple leg/dashed-leg connector lines are deferred — see Spec Change Log.)
- [x] `src/ui/components/EngineChip.tsx` (new) -- 10px `R` box + "Rule Engine" text, per DESIGN.md.
- [x] `src/ui/components/Record.tsx` -- wire the `start-triangle` slot live; mount `CoursePanel` (which renders `EngineChip` itself) when `task.suggestion` exists.
- [x] `src/ui/labels.ts` -- add the new user-visible strings (AD-9).
- [x] `tests/unit/rule-engine.test.ts` -- the I/O matrix above, plus the PRD's worked example as a literal runnable case.
- [x] `tests/unit/store.test.ts` -- capture attaches a Suggestion synchronously; determinism.
- [x] `tests/e2e/` -- extended `tests/e2e/capture.spec.ts` with a "the course panel (Story 2.1)" block asserting the panel renders, the chip reads "R Rule Engine", `axe-core` is clean at 360/1280px, and the panel never overlaps the sentence; also fixed pre-existing tests across `capture.spec.ts`, `completion.spec.ts` and `helpers.ts` that assumed no Task ever carries a Suggestion.

**Acceptance Criteria:** (verbatim from `epics.md` Story 2.1, 11 items — see the frozen Problem/Approach above for the shape; implementation must satisfy all 11, including determinism (AC 6), the course-panel layout contract (AC 8), the engine chip (AC 9), initial focus (AC 10), and the no-key/offline guarantee (AC 11).)

## Implementation Notes

Every capture now produces a Task whose `suggestion` is never `null` (even a no-keyword-match text gets Tags `[]`, Priority `medium`, all three controls `open`), so the course panel and the start triangle render after *every* capture, not only a keyword-matching one. This is correct per AC 1/AC 4, but it meant several pre-existing Story 1.x/1.6 e2e tests across `tests/e2e/capture.spec.ts`, `tests/e2e/completion.spec.ts` and `tests/e2e/helpers.ts` assumed no Task ever carried a Suggestion (an empty `start-triangle`, "nothing purple on Today", a stored Task's key list, `fixtureTask`'s default shape). Those were updated to the new, correct behaviour rather than left red; see the Spec Change Log for the two most consequential ones.

## Spec Change Log

- **`app/suggestion-service.ts`'s `proposeForTask` takes a second argument, `dueDateSpan: Span | null`**, where the Tasks list above described a one-argument `proposeForTask(task: Task): TaskSuggestion`. The Boundaries require the Summary to strip the parsed due-date phrase's own span, and that span (`parseDateWord(text, today)?.span`) is only available to the caller that already computed it — `captureTask` in `app/store.tsx`, which has `today` and `text` — not reconstructible from a bare `Task` (which stores only the resolved `dueDate`, not the span that produced it, and `core/` cannot re-derive it without being handed `today` again). `captureTask` now computes `parsed` once and passes `parsed?.span ?? null` through. KEEP: the one-engine-module boundary (AD-3, no `src/ui/` import of `rule-engine.ts`) and the all-controls-start-`open` wrapping are unchanged from the original description.

- **AC 10 ("focus moves into the panel when it appears") conflicts with Story 1.2's tested capture-field-focus-retention behaviour** for the ordinary case, since every capture produces a Suggestion and therefore a panel. Resolved in favour of AC 10 as written (it is the newer, explicit, locked requirement, and UJ-1's own narrative has the user reviewing the proposal right after capture, not typing a second sentence immediately) — focus now moves to the course panel's control 1 on every capture, and `tests/e2e/capture.spec.ts`'s "keeps focus in the field" test was rewritten to assert the thing it actually guards against (focus falling through to `document.body` on the first-run-to-populated remount) rather than the now-superseded "stays in the field" claim. Flagged for a human product decision; not re-litigated here. KEEP: the field itself is never unmounted, and a second capture works identically after clicking back into it.

- **Matrix row "Non-English scope boundary" (AC 5) names a sentence that is not actually keyword-free** — see Review Triage Log below; implemented per FR-7, not per the matrix's stated output for that one sentence.

## Review Triage Log

- **Matrix row "Non-English scope boundary" / `epics.md` Story 2.1 AC 5 contradicts FR-7's locked keyword table.** The example sentence `"Lever innlevering i IBE160"` contains `IBE160`, which is a literal `school` keyword in FR-7's table — so the Rule Engine correctly proposes Tags `[school]` for it, not `[]`. This is implemented strictly per FR-7 (locked); the matrix/AC's stated expectation for this one example sentence appears to be a carry-over oversight from the instructor's original Norwegian example (the PRD §6.2 separately explains why the Fixture translates that same sentence to English for exactly this reason, but the AC kept the untranslated form). Flagged to the human during implementation; resolved by implementing FR-7 as written and testing the genuine "no keyword overlap" case with a different Norwegian sentence (`tests/unit/rule-engine.test.ts`). A `bmad-correct-course` pass against `epics.md` AC 5 would be the formal fix, not done here (locked document).

## Design Notes

**`TaskSuggestion` shape** (a builder decision, not user-facing): each of `tags`/`priority`/`summary` is `{ value, state }` rather than three parallel arrays, so a control's proposed value and its review state travel together and can't drift out of sync. `engine` is one field on the whole record (`'rule' | 'model'`), not per-control, since one engine call produces all three parts together.

**`SUMMARY_MAX_LENGTH`**: no PRD number exists yet (FR-19's Fixture is hand-written against whatever this function does, not the reverse). Chosen: 80 characters, cut back to the preceding word boundary after trim + date-span strip. Revisit if Epic 4's Fixture authoring finds it awkward.

**Why `captureTask` can call the service synchronously**: the Rule Engine has no I/O (AD-1), so there is no actual delay to hide — Story 2.2's pending-indicator machinery exists for when the Model Engine (Epic 6) can be slow, not because this story needs it.

## Verification

**Commands:**
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean (ESLint + `check-hex.mjs`; no raw hex outside `theme.css`).
- `npm run test` -- expected: all unit tests pass, including new `rule-engine.test.ts` and `core-purity.test.ts` unchanged and passing.
- `npm run test:e2e` -- expected: new/extended Playwright spec passes at 360px and 1280px, `axe-core` clean.
- `npm run build` -- expected: succeeds.
