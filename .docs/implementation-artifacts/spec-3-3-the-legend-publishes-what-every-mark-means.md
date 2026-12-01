---
title: 'Story 3.3: The legend publishes what every mark means'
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

**Problem:** Every ink and mark the product uses (course purple, due-window yellow, Need
Attention olive, archive blue, control states, the start triangle, the priority ladder, the engine
chip) is explained nowhere on screen; a reader who has not learnt the colours has no way in.

**Approach:** Add one `Legend` component — a published key, content not chrome — rendered as the
closing block of every long surface (`Today`'s populated work area, `Lists`' index and detail
views). It reuses the exact components it is explaining (`PriorityLadder`, `EngineChip`, the
Numeral/struck shapes already in `CoursePanel.tsx`) rather than redrawing them, and adds small ink
swatches for the three list tints and the archive ink, each paired with its name as a word — never
colour alone.

## Boundaries & Constraints

**Always:**
- Legend text lives in `labels.ts` (`labels.legend`), never a literal in the component (AD-9).
- Every entry pairs a mark with a word; no entry conveys state by colour/shape alone (UX-DR20, SC 1.4.1).
- At 1280 px the legend is its own module (`xl:` block), not folded into another one.
- No raw hex colour in the component — only the existing `theme.css` tokens via Tailwind utility classes.
- Legend renders on `Today`'s populated view and on both `Lists` modes (index and an opened list) — the two existing "long surfaces." It does not render on `FirstRun` (the product's one empty state, UX-DR22).
- Reuse `PriorityLadder` and `EngineChip` as-is (representative prop values) rather than hand-drawing new ladder/chip art; export `Numeral` from `CoursePanel.tsx` for the control-state entries rather than duplicating its markup.
- `proposed` purple is reserved absolutely (`DESIGN.md` Do's and Don'ts; mechanically enforced by `tests/e2e/capture.spec.ts`'s "reserves purple for the course panel alone"): the `course purple` and `start triangle` legend entries are drawn in `ink-secondary` outline, never `text-proposed`/`bg-proposed` — naming the convention in words rather than reproducing its reserved ink.

**Never:**
- No new design tokens — only `chrome`, `ground`, `ink`, `ink-secondary`, `rule`, `rule-strong`, `due-week`, `attention`, `inert`/`inert-ink` already in `theme.css`. (`proposed` is a named token but never applied in this component — see the reservation rule above.)
- No interactive controls inside the legend (it is a key, not a settings surface) — nothing here needs `expectTargetFloor`.
- Archive destination is not built yet (Story 3.4); the legend still names "archive blue" per epics.md AC 2 as a published fact about the system, independent of whether the Archive surface exists yet.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Today, populated | `listed.length > 0` | `Legend` renders once, after the remainder list | No error expected |
| Today, first run | `listed.length === 0` | `FirstRun` renders; no `Legend` | No error expected |
| Lists index | `listId === null` | `Legend` renders once, after `ListsIndex` | No error expected |
| Lists, one list opened | `listId` resolves | `Legend` renders once, after `ListDetail` | No error expected |
| 1280 px | any of the above | legend is a distinct block (`xl:` styling), not merged into the preceding list | No error expected |

</intent-contract>

## Code Map

- `src/ui/components/Legend.tsx` -- NEW. Exports `Legend` (no props). Renders a `data-slot="legend"` `<section>` with `aria-label={labels.legend.heading}`, a heading, then one row per entry from `labels.legend.entries`, each pairing a small swatch/reused component with its name.
- `src/ui/components/CoursePanel.tsx:136` (`Numeral`) -- module-private; exported unchanged so `Legend.tsx` can render the identical punched/struck numeral rather than new markup. No behavioural change.
- `src/ui/components/Record.tsx:248` (`StartTriangle`) -- read-only reference, **not reused**: it is hardcoded `text-proposed` (purple), and `tests/e2e/capture.spec.ts` ("reserves purple for the course panel alone") mechanically forbids `proposed` purple anywhere outside `[data-slot="course-panel"]`/`[data-slot="start-triangle"]`. `Legend.tsx` redraws the same triangle shape locally in `ink-secondary` instead (`OutlineTriangle`).
- `src/ui/components/PriorityLadder.tsx`, `src/ui/components/EngineChip.tsx` -- reused as-is; `Legend.tsx` renders `<PriorityLadder priority="high" />` and `<EngineChip engine="rule" />` as the ladder/chip entries (representative values — the components are already generic over `Priority`/`Engine`).
- `src/ui/labels.ts` -- add a `legend` block: `heading`, and `entries` with one name string per: `coursePurple`, `dueWeekYellow`, `needAttentionOlive`, `archiveBlue`, `controlPunched`, `controlStruck`, `startTriangle`, `priorityLadder`, `engineChip`. Plain prose, product voice, following the file's existing style and doc-comment conventions.
- `src/ui/theme.css:66-81` -- read-only reference for the exact token names (`due-week`, `attention`, `inert`, `inert-ink`, `proposed`, `ink`) the swatches must use; no edits here.
- `src/ui/today/Today.tsx:127-211` (`TodayWorkArea`) -- add `<Legend />` after the closing `</ul>` of the remainder list, inside the same returned fragment, before the function's closing `</>`.
- `src/ui/lists/Lists.tsx:115-132` (`Lists`) -- change the two-branch `return` into a fragment that renders the resolved branch (`ListsIndex` or `ListDetail`) followed by `<Legend />`, so both modes close with it.
- `src/ui/components/Band.tsx` -- read-only reference for the hairline/label-left/count-right shape the legend's own heading row should echo loosely (no `Band` reuse required — the legend is not a counted list).
- `tests/e2e/today-lists.spec.ts`, `tests/e2e/lists.spec.ts` -- existing suites for the two surfaces; add legend assertions here rather than a new spec file, following the project's one-file-per-surface convention.
- `tests/e2e/helpers.ts` (`runAxe`) -- existing axe-core helper; run it on a surface with the legend present to confirm no new violations (mark+word pairing, colour contrast on `inert`/`inert-ink`).

## Tasks & Acceptance

**Execution:**
- `src/ui/components/CoursePanel.tsx` -- export `Numeral` (add `export`; no signature change) -- lets the legend reuse the exact punched/struck markup instead of redrawing it.
- `src/ui/labels.ts` -- add `legend: { heading, entries: {...} }` with the nine entries above -- AD-9: every displayed string lives here.
- `src/ui/components/Legend.tsx` -- new component: heading, then a row per entry pairing a small `aria-hidden` ink swatch, an outline triangle, or the reused `Numeral`/`PriorityLadder`/`EngineChip`, with its visible name from `labels.legend.entries` -- AC 2, AC 3.
- `src/ui/today/Today.tsx` -- render `<Legend />` once, at the end of `TodayWorkArea`, never inside `FirstRun` -- AC 1, AC 4.
- `src/ui/lists/Lists.tsx` -- render `<Legend />` once after whichever of `ListsIndex`/`ListDetail` is chosen -- AC 1, AC 4.
- `tests/e2e/today-lists.spec.ts` -- add a test asserting `[data-slot="legend"]` is present on the populated Today view and absent on first run, and that it names all nine entries by text -- AC 1, AC 2.
- `tests/e2e/lists.spec.ts` -- add a test asserting `[data-slot="legend"]` is present on the Lists index and on an opened list -- AC 1.
- `tests/e2e/today-lists.spec.ts` or `lists.spec.ts` -- extend an existing `runAxe` assertion to cover a legend-bearing view, confirming no new accessibility violations -- AC 3.

**Acceptance Criteria:**
- Given the populated Today surface, when it renders, then the legend appears once as its closing block, never inside `FirstRun`.
- Given the legend, when it renders, then it names all nine entries: course purple, due-window yellow, Need Attention olive, archive blue, control states (punched, struck), the start triangle, the priority ladder, and the engine chip.
- Given any legend entry, when it is read, then the mark (swatch, numeral, triangle, ladder, or chip) and the word are both present — `axe-core` reports no new violation and no entry relies on colour alone.
- Given 1280 px, when the mosaic renders, then the legend is a distinct block (not absorbed visually into the preceding list), via `xl:`-scoped styling consistent with `DESIGN.md`'s "own module" requirement.
- Given the Lists destination, when either the index or an opened list renders, then the legend closes it the same way Today's does.

## Spec Change Log

- 2026-12-01: Discovered during implementation that a literal `bg-proposed`/`text-proposed` legend swatch (course purple) and reusing `StartTriangle` as-is both trip `tests/e2e/capture.spec.ts`'s "reserves purple for the course panel alone" — `proposed` is enforced as reserved to `[data-slot="course-panel"]`/`[data-slot="start-triangle"]` only. Amended (first pass): both entries redrawn in `ink-secondary` outline instead of `proposed`; `StartTriangle` is not exported or reused, `Legend.tsx` draws a local `OutlineTriangle`. KEEP: the rest of the reuse plan (`Numeral`, `PriorityLadder`, `EngineChip`) is unaffected and verified against the full e2e suite.
- 2026-12-01 (superseding the above, found while building Story 3.4): `d6-archive.svg`'s "WHAT THE INKS MEAN" module is the one approved mockup frame that draws the legend — missed during this story because it lives on the Archive frame, read only once Story 3.4 started. It draws real `proposed` purple for its "Course" and "Start triangle" entries, and uses DESIGN.md's own terrain ink names throughout (Open land/Thicket/Marsh/Course/Runnable) rather than the invented wording this spec shipped with. Re-amended: `labels.legend` rewritten verbatim from the frame (heading "WHAT THE INKS MEAN", ten entries including the previously-missing "Runnable"); `Legend.tsx` now reuses the real `StartTriangle` and a `bg-proposed` swatch for Course; `tests/e2e/capture.spec.ts`'s purple-reservation test extended to also exclude `[data-slot="legend"]`, with a comment naming the mockup as the reason. KEEP: `Numeral`/`PriorityLadder`/`EngineChip` reuse, the render points in `Today.tsx`/`Lists.tsx`, and the e2e presence/absence tests (which assert generically over `Object.values(labels.legend.entries)` and needed no change). Re-verified against the full e2e suite after rebuild.

## Review Triage Log

## Design Notes

No approved mockup frame (`mockups/kurs/*.svg`) draws the legend — the chosen "Kurs" concept's nine frames have no legend module, unlike an earlier, unchosen exploration round. `DESIGN.md` fixes the legend's *content* and *constraints* ("published key for every ink and every mark," "closes every long surface," "content, not chrome," "its own module" at 1280 px) but not its pixel layout. Precedent (`deferred-work.md`, Story 1.1's undrawn desktop first-run composition) is to build a composition consistent with the token system and the written constraints when no frame exists, rather than treating the gap as blocking. Keep the legend visually plain: a heading in apparatus type, then rows — label left, swatch/mark right or beside the name — separated by the same `rule` hairlines everything else in this system uses. No card, no box.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: eslint and `check-hex.mjs` both clean
- `npm run test` -- expected: all existing unit tests still pass (no unit tests added — this is UI-only, following `PriorityLadder`/`EngineChip`/`Band`'s own precedent of e2e-only coverage)
- `npm run test:e2e` -- expected: all existing e2e specs pass plus the new legend assertions
- `npm run build` -- expected: production build succeeds
