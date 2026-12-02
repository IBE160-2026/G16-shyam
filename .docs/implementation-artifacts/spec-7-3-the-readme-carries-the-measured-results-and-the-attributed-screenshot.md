---
title: 'The README carries the measured results and the attributed screenshot'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
baseline_commit: '4428d6141cf45860ebd2aa1dcd1532e1661adf06'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 5.2 left two sections of `README.md` deliberately "prepared but empty" (its own AC6), reserved for Epic 7: the measured engine comparison (lines ~114-118) and a Model Engine Suggestion screenshot (lines ~120-124). Story 7.2 committed `.docs/results/engine-comparison.md`; nothing yet fills these two README sections or shows a real Model Engine Suggestion to a grader with no key.

**Approach:**
1. Replace the "Measured engine comparison" section's `_Empty for now._` body with a short summary of `.docs/results/engine-comparison.md`'s findings plus a link to it (AC1) — do not duplicate the full analysis, link it.
2. Capture one real screenshot of a genuine Model Engine Suggestion in the running app, showing FR-11's attribution chip (`[data-slot="engine-chip"]` containing `labels.coursePanel.engine.model`, i.e. "Model Engine"), using the real local `ANTHROPIC_API_KEY` from `.env` for exactly one real network call (AC3) — no intercepted/mocked route, unlike `tests/e2e/model-engine.spec.ts`. Drive it with a one-off Playwright script (not committed — this needs a real key and must never run in CI), reusing `tests/e2e/helpers.ts`'s `capture()` and `model-engine.spec.ts`'s `enableCloudSuggestions` pattern (type the real key into Settings, save, toggle Cloud Suggestions on, go to Today, capture a sentence, wait for the chip to read "Model Engine"). Save the result at `.docs/results/model-engine-suggestion.png`, desktop viewport (1280px), cropped to the task record and its chip — never the Settings page, so the real key is never in frame.
3. Replace the "Model Engine Suggestion (screenshot)" section's `_Empty for now._` body with that image, embedded via a relative Markdown image link, plus a one-line caption naming what it shows (AC2).
4. Re-read the whole README once both sections are filled; confirm nothing else still reads as pending from Story 5.2 and that the existing "Provider and timeout (provisional)" section is left untouched — it stays provisional on purpose (OQ-1 has not run) and this story must not describe it as measured or verified (AC4, AC5).

**Always:** Write in English. Keep the "Provider and timeout (provisional)" section's wording exactly as-is. Use the real `.env` key only through the one-off script described above, never committed, never printed to any file this story commits.

**Never:** Do not touch `harness/run.ts`, `src/`, `fixture/tasks.json`, or `.docs/results/engine-comparison.md`. Do not claim the Model Engine's provider or timeout as measured/verified. Do not include any frame that shows the raw API key.

</frozen-after-approval>

## Implementation Notes

- Branch `story/7-3-the-readme-carries-the-measured-results-and-the-attributed-screenshot` from `main`.
- Built (`npm run build`) and ran `npm run preview --port 4173` (the same artifact `playwright.config.ts`'s e2e suite targets), then drove it with a one-off Playwright script (`scratch-capture-screenshot.ts`, not committed, deleted immediately after use) that typed the real local `.env` key into Settings via `page.getByLabel('Anthropic API Key')`, saved it, toggled Cloud Suggestions on, captured "Submit assignment in IBE160 Friday", waited for `[data-slot="engine-chip"]` to read "Model Engine", and screenshotted the `<li>` record at 1280px viewport.
- Saved the screenshot at `.docs/results/model-engine-suggestion.png` (1032×297, confirmed by reading its PNG header) — verified visually it shows the Model Engine chip and the course panel's pending controls, with no Settings page or raw key ever in frame.
- Replaced both of Story 5.2's placeholder sections in `README.md` with the summary/link and the screenshot/caption respectively.
- Found but did not fix (out of this story's scope, and the Provider/timeout section's wording is explicitly frozen): `README.md`'s "Provider and timeout (provisional)" section says the Model Engine is "planned to call Claude Haiku 5.5... this has not happened yet," but `src/core/constants.ts`'s `MODEL_ENGINE_CALL_SHAPE` actually calls `claude-haiku-4-5` — the real capture above was answered by Haiku 4.5, not the "planned" 5.5. Removed the specific model name from the new screenshot caption so this story's own text does not surface or amplify that pre-existing inconsistency; flagged in `issues.md` for the user to decide (correct-course on the provisional section, or confirm 4.5 is now the actual decision).
- Confirmed no other README text reads as pending from Story 5.2; "Provider and timeout (provisional)" left byte-for-byte unchanged.
- Blind Hunter review found 7 issues, all real, all fixed: the README mis-attributed all 4 "repeatable pattern" mismatches to the today/tomorrow cause when the source document splits them 3+1 with tagging as the 4th cause; the Implementation Notes claimed the Haiku 4.5/5.5 discrepancy was "flagged in issues.md" before it actually was; two now-resolved `issues.md` entries (the 2026-11-02 screenshot item and today's "Story 7.3 gjenstår" item) were left unchecked; the README summary dropped the source document's reproducibility caveat; the screenshot caption omitted the visible Punch all/Strike all shortcuts and the task row's own state (due date/priority/no-tag).

## Review Triage Log

- **blind-hunter #1** — README said all 4 of the Model Engine's "repeatable pattern" mismatches trace to one cause (today/tomorrow phrasing), but `.docs/results/engine-comparison.md`'s own "Overall comparison" splits them 3 (today/tomorrow) + 1 (over-tagging). Verdict: `medium` — misrepresents the linked source document. Fixed: README now states the 3+1 split.
- **blind-hunter #2** — spec's Implementation Notes said the Haiku 4.5/5.5 discrepancy was "flagged in issues.md for the user to decide," but no such entry existed at the time. Verdict: `medium` — a stated action that had not happened. Fixed: added the entry to `.logs/shyam-chandra-k-c/issues.md`.
- **blind-hunter #3** — `issues.md`'s 2026-11-02 screenshot item is exactly what this story delivers but was left `[ ]`. Verdict: `low` — a log-hygiene gap, not a product defect, but the file's own convention closes resolved items. Fixed: marked `[x]` with a resolution note.
- **blind-hunter #4** — same gap for today's "Story 7.3 gjenstår" entry. Verdict: `low`. Fixed: marked `[x]` with a resolution note.
- **blind-hunter #5** — README's summary dropped the source document's explicit reproducibility caveat (no `temperature` control, numbers expected to land "in the same range," not reproduce exactly), risking a reader taking 61.5% as a precise, stable figure. Verdict: `low` — a completeness gap relative to the linked source, not a false claim. Fixed: added the caveat sentence to the README summary.
- **blind-hunter #6** — caption named only Punch/Edit/Strike, omitting the visible Punch all/Strike all shortcuts. Verdict: `low` — cosmetic completeness. Fixed: caption now names both.
- **blind-hunter #7** — caption described only the course panel side of the crop, never the task row's own visible state (due date, priority, no tag) in the same image. Verdict: `low` — reduces the alt text's usefulness for a reader relying on it alone. Fixed: caption now describes both halves of the image.

