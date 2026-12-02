---
title: 'The comparison is committed'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
baseline_commit: '2dbcee3c5da2c8490203a393b157be5c4c1813ac'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 7's primary success metric (SM-3) and NFR-9's measured half require a committed, written comparison of the Rule Engine and Model Engine's accuracy on the Fixture. Story 7.1 built the harness that measures both; no comparison document exists yet.

**Approach:** Write `.docs/results/engine-comparison.md` in English, one subsection per field (Tags, Priority, Due date, Smart List placement), each stating both engines' score and naming every Fixture entry where they disagree, plus a closing analysis explaining each disagreement from the Rule Engine's actual keyword tables (`src/core/rule-engine.ts`) and the Model Engine's actual proposed values below — never a guessed cause. Call out by name which disagreements reflect genuine ambiguity in human judgment (SM-3, SM-C2) versus a plain Model Engine miss. State explicitly that neither Model Engine usage share nor Suggestion acceptance rate is scored as success (SM-C1, SM-C3) — this document is about per-field accuracy only.

**Measured results** (captured 2026-12-02 via `npm run harness` with a real key, then a one-off direct `engine.propose` call per entry to see actual values; Fixture `referenceDate` 2026-11-16, 13 entries, never re-measure to get a different number — amend this spec first if the Fixture or either engine changes):

- Tags: Rule 13/13 (100%); Model 8/13 (61.5%). Mismatches (expected → actual): "Team meeting today" `[group]`→`[group,work]`; "Group presentation Wednesday" `[group]`→`[school,group]`; "Study for exam next week" `[school]`→`[school,personal]`; "Water the plants" `[]`→`[personal]`; "Team sync fri afternoon" `[group]`→`[group,work]`.
- Priority: Rule 13/13 (100%); Model 8/13 (61.5%). Mismatches (expected → actual): "Team meeting today" high→medium; "Buy birthday gift tomorrow" high→medium; "Pay the rent Tuesday" medium→high; "Doctor appointment Thursday" medium→high; "Call the gym today or tomorrow" high→medium.
- Due date: Rule 13/13 (100%); Model 13/13 (100%) — but the Model Engine never produces a date field (`ModelSuggestionSchema` has none, Story 7.1 Boundaries); this 100% is the same Rule-Engine-parsed date reused for both passes, not a Model Engine measurement. State this plainly so a reader does not misread it as the Model Engine "winning" on dates.
- Smart List placement: Rule 13/13 (100%); Model 8/13 (61.5%) — the identical 5 entries as the Priority mismatches above (placement depends only on priority and due date; due date always matches, so placement mismatches track priority mismatches exactly).

**Root causes to explain in the document, each grounded in the cited source:**
- Priority split is mechanistically explainable: `src/core/rule-engine.ts`'s `HIGH_KEYWORDS` literally includes `today`/`tomorrow`, so the Rule Engine rates anything phrased that way `high` regardless of the task's content. The Model Engine instead judges urgency from the task's substance (a financial deadline or health appointment reads as `high` to it) and does not treat "due today/tomorrow" phrasing alone as a strong urgency signal. The two engines diverge in opposite directions for a legible reason, not random noise.
- Tags split: the Rule Engine only adds a tag on a literal keyword hit from FR-7's fixed table (precise, brittle outside that list); the Model Engine infers a plausible category even without a matching keyword (e.g. "water the plants" → `personal`), and sometimes adds a second defensible tag the Fixture's single-tag convention does not capture (e.g. "Group presentation Wednesday" → also `school`).

**Ambiguous entries to name explicitly (SM-3, SM-C2 — these have diagnostic value, they are not just misses):** "Pay the rent Tuesday" and "Doctor appointment Thursday" (whether a financial deadline or a multi-day-out appointment deserves `high` over `medium` is a legitimate judgment call); "Water the plants" (whether an untagged chore is `personal` is a modeling choice in the Fixture, not a ground truth); "Group presentation Wednesday" (adding `school` is arguably more complete, not wrong).

**Plain misses to name separately (not ambiguous):** "Team meeting today", "Buy birthday gift tomorrow", "Call the gym today or tomorrow" (Priority) — the Model Engine systematically does not elevate priority for "today"/"tomorrow" phrasing the way intuition and the Rule Engine's literal keyword both would; "Study for exam next week" (Tags) — adding `personal` to a school task is a less defensible overreach.

**Always:** Commit the document at exactly `.docs/results/engine-comparison.md` (AC1). Write only from the measured results and root causes above — do not re-run the harness or re-query the Model Engine to get different numbers for this story. Write in English (AC5).

**Never:** Do not change `harness/run.ts`, any file under `src/`, or `fixture/tasks.json` — this story is the written document only. Do not frame a higher Model Engine usage share or a high acceptance rate as success anywhere in the document (AC4, SM-C1, SM-C3).

</frozen-after-approval>

## Implementation Notes

- Branch `story/7-2-the-comparison-is-committed` created from `main` (project convention).
- Wrote `.docs/results/engine-comparison.md` exactly from the measured results and root-cause analysis captured in the frozen Intent above — no re-measurement, no code changes.
- Confirmed `README.md`'s existing "Measured engine comparison" placeholder (line ~114) explicitly defers filling itself in to Epic 7, and per `epics.md` that is Story 7.3's AC1, not this story's — left `README.md` untouched.
- Did not re-run or touch `harness/run.ts`, `src/`, or `fixture/tasks.json`.
- Blind Hunter review ran once against the full diff; 6 of 7 findings were real and fixed in place (methodology under-disclosed the per-entry probe step; overclaimed Model Engine determinism with no temperature control cited; two Tags mismatches — "Team meeting today", "Team sync fri afternoon" — left unclassified as ambiguous/plain-miss; "9 distinct entries" vs. "10 mismatched entries" conflated in the closing count; the harness's Summary line silently had no counterpart note in the document; "Pay the rent Tuesday" imprecisely grouped with "later in the week" when Tuesday is one day out). One finding (spec/sprint-status left at `in-progress` mid-review) was rejected as `false` — that is simply this step in the workflow, not a defect.

## Review Triage Log

- **blind-hunter #1** — methodology section said results came from "running `npm run harness`" alone, but the per-entry "Actual" values required an undocumented second step (a direct `engine.propose` call per entry), since the harness only ever reports pass/fail text, never the proposed value. Verdict: `medium` — misleads a reader about how to reproduce the document. Fixed: intro now names both steps explicitly.
- **blind-hunter #2** — intro claimed the Model Engine is "deterministic" and a re-run is "expected to reproduce" the numbers; `src/core/constants.ts`'s `MODEL_ENGINE_CALL_SHAPE` sets no `temperature`, so nothing backs that claim. Verdict: `medium` — overclaims confidence in a grader-facing document. Fixed: intro now says a re-run is not guaranteed to reproduce exact values, only the same range, and cites the missing `temperature` control.
- **blind-hunter #3** — "Team meeting today" and "Team sync fri afternoon" (both `[group]→[group,work]`) were listed as Tags mismatches but never classified ambiguous or plain-miss, unlike the other three. Verdict: `medium` — AC3 requires ambiguous entries named; leaving two unclassified is an AC-compliance gap, not cosmetic. Fixed: both added to the ambiguous paragraph (same reasoning as "Group presentation Wednesday" — a team context plausibly spans group and work).
- **blind-hunter #4** — closing paragraph said "4 of 10 mismatched entries" were ambiguous, but the 5 Tags + 5 Priority mismatches cover only 9 distinct entries ("Team meeting today" mismatches on both fields), and after fixing finding #3 the ambiguous count is 6, not 4. Verdict: `medium` — a factual arithmetic error in the document's own summary. Fixed: now states "10 field-level mismatches across 9 distinct entries," 6 ambiguous / 4 plain-miss, matching the per-field classifications above.
- **blind-hunter #5** — the harness prints a `Summary: not scored against the Fixture` line for both passes, but the document never mentioned Summary at all, unlike the explicit Due date caveat. Verdict: `low` — a completeness gap relative to the harness's own output and the epic's technical decision that "Summary is reported separately," but no behavioral risk. Fixed: added a short "Summary (not scored)" section.
- **blind-hunter #6** — spec frontmatter and `sprint-status.yaml` were at `in-progress` while the Implementation Notes already described the document as finished. Verdict: `false` — this is simply mid-workflow sequencing (Finalize Spec, which sets `review`/`done`, runs after the Review step this finding was raised during), not a defect.
- **blind-hunter #7** — the Priority "Why" paragraph grouped "Pay the rent Tuesday" with "Doctor appointment Thursday" as both "later in the week," but Tuesday is one day after the Monday reference date, as near-term as the "today/tomorrow" entries it was being contrasted against. Verdict: `low` — an analytical imprecision, not a factual error (the conclusion — Model Engine ignores due-date proximity for rent/doctor — still held), but worth tightening. Fixed: reworded to state each entry's actual day-offset instead of a relative "later in the week" claim.

