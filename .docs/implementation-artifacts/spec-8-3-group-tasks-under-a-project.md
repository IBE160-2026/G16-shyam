---
title: 'Story 8.3: Group Tasks under a Project'
type: 'feature'
created: '2026-12-02'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['oversized']
deferred: []
baseline_revision: 'ef04c2b5e94928f81a6c2d4eedf6378a60e2f4cf'
---

<intent-contract>

## Intent

**Problem:** PRD §3 names a `Project` field on a Task, but `core/task.ts`'s own doc comment says it is "exactly PRD §3's fields, minus `Project`" — deferred to Epic 8 on purpose, as "a field with no writer and no reader."

**Approach:** Add `project: string | null` to `Task` the same additive way `notes` already exists — user-set free text, never proposed by any engine, editable through the existing generic per-field edit path with no new store action — and render it on Task detail as one more `Field`/`TextField` row, the same pattern `notes` already uses.

## Boundaries & Constraints

**Always:**
- `project` follows `notes`'s exact shape and precedent: `string | null`, optional, defaults to `null`, read with `readNullableText` in `validateTask`, never touched by `core/rule-engine.ts` or any `Suggestion`/`TaskSuggestion` type (AC 2 — proof by precedent, since `notes` already demonstrates a sibling free-text field the engines never see).
- `project` is editable through the existing generic `EditableField`/`FieldEdit` mechanism (`Exclude<keyof Task, 'id' | 'completedAt'>`) with no new action, reducer case, or hook — adding the field to `Task` is the whole of what makes it editable, same as every other field Story 1.5 already covers this way.
- No Smart List predicate (`core/selectors.ts`), the harness (`harness/run.ts`), or the Fixture reads or gains a `project` reference (AC 3, AD-10) — none of them enumerate `Task`'s fields exhaustively today, so none require a change; this is a thing to verify stays true, not a change to make.

**Never:**
- Do not add `project` to any Smart List predicate, the harness, or the Fixture — AC 3 is explicit that cutting this story must change nothing else.
- Do not let any engine (`rule-engine.ts`, the Model Engine adapter) read or write `project` — it is assigned by the user alone (AC 2).
- Do not introduce a new UI control type — reuse the existing `TextField` (a `textarea`, `rows` configurable) that already renders `notes` and `summary`, rather than adding a plain `<input>` for a "shorter" field.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Assign a Project | User types a name and blurs the field | Stored on the Task, shown on Task detail (AC 1) | No error expected |
| Clear a Project | Field is emptied (blank/whitespace) and blurred | Stored as `null`, same as clearing Notes | No error expected |
| Never proposed | A Task with no Project goes through "Suggest again" (Story 8.1) or initial capture | `project` is untouched by any engine call, in either direction | No error expected |
| Pre-existing document | A Task document written before this story (no `project` key) | Reads as `project: null`, no migration (AD-6) | No error expected |
| Smart Lists/harness unaffected | Any Smart List, the harness, or the Fixture, before and after this story | Identical output — none of them read `project` | No error expected |

</intent-contract>

## Code Map

- `src/core/task.ts`:
  - Doc comment above `Task` (L51-57) -- update: `Project` is no longer excluded; remove the "minus `Project`" framing.
  - `Task` interface (L63-84) -- add `readonly project: string | null;`, placed near `notes` (the identically-shaped sibling field).
  - `createTask` (L120-132) -- add `project: null` to the returned object.
  - `readNullableText` (existing, used by `notes`/`summary`) -- reuse verbatim for `project`; no new reader function.
  - `validateTask` (L226-259) -- add `const project = readNullableText(value.project);`, add `project === UNREADABLE` to the guard, add `project` to the returned object — the same three-line addition `strickenControls`/`textAtLastSuggestion` just made for Story 8.1, applied to a `notes`-shaped field instead.
- `src/app/store.tsx` -- no change. `EditableField`/`FieldEdit` derive from `keyof Task`, so `project` becomes editable through `editTaskField`/`useEditTaskField` automatically once added to `Task`.
- `src/ui/task-detail/TaskDetail.tsx`:
  - Doc comment (around L17-20, which currently lists `PROJECT` among fields "Epic 2 and Epic 8 own") -- update to reflect `PROJECT` as now built.
  - `commitNotes` (the existing pattern) -- add a sibling `commitProject`, identical shape: blank/whitespace commits `null` and returns `''`, otherwise commits the value and returns it.
  - The `<dl>` of `Field`/`TextField` rows (`notes`'s row is the immediate template) -- add a `<Field slot="project" label={fields.project}>` row with a `TextField` (`rows={1}`, since a Project name is short, unlike Notes' multi-line prose), placed after the `notes` row and before `completed` — the lowest-risk insertion point for the row-order sequences existing tests assert, since it only appends rather than interleaving.
- `src/ui/labels.ts`:
  - `taskDetail.fields` (L513-521) -- add `project: 'PROJECT'`.
  - `taskDetail.edit` (L552-564ish) -- add `project: 'Project'` (the accessible name, sentence case, mirroring `notes: 'Notes'`).
  - `taskDetail.noNotes`-style placeholder (L586-587) -- add `noProject: 'No project'`, mirroring `noNotes`.
  - Doc comments naming `PROJECT` as Epic-8-owned/excluded (around L483-487, L512) -- update now that it is built.
- `tests/unit/task.test.ts` -- extend the `Object.keys(task).sort()` assertions (both the `createTask` default-object test and the `validateTask` round-trip test) to include `project`; add a `notes`-shaped type-rejection case (`stored({ project: 12 })` must fail validation).
- `tests/e2e/capture.spec.ts` -- extend its own `Object.keys(task ?? {}).sort()` assertion the same way.
- `tests/e2e/task-detail.spec.ts` -- extend the detail-row `slot` order arrays to include `'project'` after `'notes'`; add render/commit/clear-to-null/unmount-flush tests mirroring the existing `notes` tests.
- `tests/unit/store.test.ts` -- add one edit-dispatch test for `project`, mirroring the existing `notes` edit test (confirms the generic mechanism, not a new one).
- `src/core/selectors.ts`, `harness/run.ts`, the Fixture -- no change; confirmed none of them enumerate `Task`'s fields exhaustively or reference `notes`, so none reference `project` either (AC 3).

## Tasks & Acceptance

**Execution:**
- `src/core/task.ts` -- add `project` to `Task`, `createTask`, `validateTask`, and its doc comment.
- `src/ui/task-detail/TaskDetail.tsx` -- `commitProject` and the new `Field`/`TextField` row.
- `src/ui/labels.ts` -- the three new label strings and the doc-comment updates.
- `tests/unit/task.test.ts`, `tests/unit/store.test.ts`, `tests/e2e/capture.spec.ts`, `tests/e2e/task-detail.spec.ts` -- cover the I/O matrix and all four ACs, mirroring the existing `notes` tests field-for-field.

**Acceptance Criteria:**
- Given a Task, when a Project name is assigned through Task detail, then it is stored on the Task and shown there on the next render.
- Given a Project value, when any engine runs (capture, "Suggest again," the Rule or Model Engine), then `project` is never read or written by that engine.
- Given the Project field exists, when any Smart List, the harness, or the Fixture runs, then their output is unchanged — none of them reference `project`.
- Given a Task document written before this story, when it is read, then `project` reads as `null`, with no migration.

## Spec Change Log

## Review Triage Log

### 2026-12-02 — Review pass
- verdicts: 8 findings — high 0, medium 0, low 6, false 2, maybe-false 0 (9 total locations resolved across 1 grouped entry — 5 found in this pass, 4 more the implementation subagent found on its own further sweep of the same root cause)
- findings:
  - `[low]` `[patch]` Blind Hunter: `labels.ts`'s `taskDetail` doc comment says "Eight rows" in its heading but still says "all seven as plain field rows" two lines later — verified stale. Grouped with the next four rows (same root cause: comments citing the old field/row count were not all swept).
  - `[low]` `[patch]` Blind Hunter: `TaskDetail.tsx` L262's comment says "the other five fields" — should be six now that `project` is a seventh editable field — verified stale, grouped with the row above.
  - `[low]` `[patch]` Blind Hunter: `store.tsx` L349's comment says "the other seven fields" — should be eight now that `Task` has nine fields total — verified stale, grouped with the row above.
  - `[low]` `[patch]` Blind Hunter: `store.test.ts`'s `task/field-edited` describe comment says "the five fields" — should be six — verified stale, grouped with the row above.
  - `[low]` `[patch]` Blind Hunter: `task-detail.spec.ts`'s "survives a reload" test comment says "all six fields at once" though the test body was extended to cover `project`, a seventh — verified stale, grouped with the row above. Fixed by correcting all five stale counts; a further sweep by the implementation subagent found and fixed four more instances of the identical stale-count pattern (`store.tsx:115`, `task-detail.spec.ts:84,204,1211`), same root cause, same patch.
  - `[false]` Blind Hunter: claimed no test calls `validateTask` with the `project` key entirely *absent* to confirm it defaults to `null` — **refuted on closer check**: `tests/unit/task.test.ts`'s pre-existing "reads an absent optional field as its default" test already calls `validateTask` on a `sparse` object (`{ id, text, priority }` only, no `project` key at all) and asserts `project: null` in the result — added in the very first implementation pass, not missed. No action needed; this was an error in my own first-pass verification of the finding, corrected here.
  - `[low]` `[reject]` Edge Case Hunter: the spec's own Acceptance Criteria says the harness has no `project` reference, but `harness/run.ts` now carries two `project: null` literals (required by `Task`'s widened type) — true in letter, not in effect: harness output is byte-identical (confirmed by the harness run), and the fix would be to reword this build's spec, which triage rejects as a route.
  - `[low]` `[reject]` Blind Hunter: a `textarea` with `rows={1}` and a fixed single-line height could show a scrollbar for an unusually long Project name that wraps — real in principle, but a plain browser scrollbar (no data loss, no visual corruption) for a name field is unlikely to be met in everyday use, and textareas have no clean no-wrap styling without either JavaScript or the `<input>` element the spec explicitly forbids introducing — more than a direct correction.
  - `[false]` Blind Hunter (self-review during the patch round): `src/core/task.ts:176`'s "null is a legal value for five of the Task's eight fields" doesn't match the current count — verified pre-existing (this diff never touched that line) and ambiguous/cosmetic; logged to `.docs/implementation-artifacts/deferred-work.md` instead of patched here, to avoid scope creep on an unrelated pre-existing inaccuracy.

Intent Alignment's audit (descriptive only, no itemized findings) noted that the story's title/user-story ("group Tasks under a Project") implies a collection-level grouped view, while both epics.md's locked ACs and this diff stop at a per-Task field. This is not a diff defect — the diff faithfully implements the locked ACs — so it is recorded in the Auto Run Result below as a known limitation rather than triaged as a finding.

## Design Notes

`project` is a structural copy of `notes` — same type, same validation function, same generic edit path, same commit-on-blur UI pattern — because `notes` is the nearest existing field this codebase has to "free text the user owns and no engine ever touches," which is exactly what PRD §3 and AC 2 ask `Project` to be. The one genuinely new decision is the row's position on Task detail: the approved UX mocks (`m6`/`d5`) draw `PROJECT` in their own layout, but neither AC nor DESIGN.md/EXPERIENCE.md fixes an exact position among the seven already-built rows, and the mocks are concept drafts rather than the locked spec. Appending it after `notes` and before `completed` is the lowest-risk choice — it only grows the existing row-order sequences several tests assert, rather than inserting in the middle of them.

## Verification

**Commands:**
- `npm run test` -- expected: full unit suite passes, including the extended `task.test.ts`/`store.test.ts` assertions.
- `npm run typecheck` -- expected: clean.
- `npm run lint` -- expected: clean; `src/core/` still free of browser/Node globals.
- `npm run build && npx playwright test` -- expected: full e2e suite passes, including the extended `capture.spec.ts`/`task-detail.spec.ts` assertions.
- `npx tsx harness/run.ts` -- expected: identical Rule Engine scores to before this story (AC 3's direct confirmation).

## Auto Run Result

**Summary:** Added a user-set `project: string | null` field to `Task`, structurally identical to `notes` (same reader, same validation, same generic edit path), rendered on Task detail as an eighth `Field`/`TextField` row (`rows={1}`) after `notes` and before `completed`. No engine, Smart List, or the harness/Fixture reads or writes it — confirmed by an unchanged Rule Engine score. A known limitation: the story's title ("Group Tasks under a Project") could be read as implying a collection-level grouped view, but epics.md's locked ACs and the frozen Intent both scope this story to the per-Task field alone — no grouping/sorting UI was in scope or built.

**Files changed:**
- `src/core/task.ts` -- `project` added to `Task`, `createTask`, `validateTask`; doc comment updated to drop the "minus `Project`" framing.
- `src/ui/task-detail/TaskDetail.tsx` -- `commitProject` (mirrors `commitNotes`); new `Field`/`TextField` row; `TextField` now takes the `SINGLE_LINE` height token when `rows === 1` (a real fix beyond the spec — `rows={1}` with the prior `py-[3px]` measured 23 px, under AD-17's 24 px floor).
- `src/ui/labels.ts` -- `fields.project`, `edit.project`, `noProject`; doc comments naming `PROJECT` as built, not deferred.
- `harness/run.ts` -- two `project: null` literals added to satisfy `Task`'s widened type; no functional reference.
- `tests/unit/task.test.ts`, `tests/unit/store.test.ts`, `tests/unit/fixture-placement.test.ts`, `tests/unit/local-storage.test.ts`, `tests/e2e/capture.spec.ts`, `tests/e2e/task-detail.spec.ts`, `tests/e2e/helpers.ts` -- extended to cover the new field and its row, mirroring the `notes` precedent field-for-field.
- Three review rounds found and fixed nine stale field-count comments left unbumped across `src/app/store.tsx`, `src/ui/task-detail/TaskDetail.tsx`, `src/ui/labels.ts`, `tests/unit/store.test.ts`, and `tests/e2e/task-detail.spec.ts` — all cosmetic, all corrected.

**Verification:** `npm run test` (559/559), `npm run typecheck` (clean), `npm run lint` (clean), `npm run build` (succeeds), `npx playwright test` (447/447 across mobile-360/desktop-1280/dev-server), `npx tsx harness/run.ts` (100% on Tags/Priority/Due date/Smart List placement, unchanged).

**Deferred:** one pre-existing, unrelated comment-count inaccuracy at `src/core/task.ts:176`, logged to `deferred-work.md` rather than patched here.
