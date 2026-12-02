# Measured engine comparison

Captured 2026-12-02 against the committed Fixture at `fixture/tasks.json` (reference date
2026-11-16, 13 entries). The per-field percentages below came from running `npm run harness` with a
real `ANTHROPIC_API_KEY`; the per-entry "Actual" values shown in the mismatch tables came from a
second, direct call to the same `createAnthropicEngine().propose(...)` the harness and the app both
use, one call per Fixture entry, since the harness's own report prints only each entry's text, not
its proposed values. Both steps go through the same adapter the app itself calls (FR-21, AD-12,
AD-14) and the same Clock-injected reference date. These are one-time measured numbers, not a live
benchmark: the Rule Engine is deterministic, but the Model Engine's call sets no `temperature` or
other sampling control (`src/core/constants.ts`'s `MODEL_ENGINE_CALL_SHAPE`), so a later re-run is
not guaranteed to reproduce every value shown here exactly, only to land in the same range. This
document is not re-generated automatically.

**What this document is not:** a ranking of which engine is "better" overall, a case for using the
Model Engine more often, or evidence that a high Suggestion acceptance rate would mean anything. A
high acceptance rate is equally consistent with a review UI that makes Accept the path of least
resistance (SM-C1), and the Rule Engine serving most Suggestions by default is itself a success, not
a shortfall, since it is the path that always works with no key and no network (SM-C3). Model Engine
usage share is not a goal here (SM-C2 guards the Fixture itself from drifting toward easy cases, for
the same reason).

## Tags

| Engine | Score |
|---|---|
| Rule Engine | 13/13 (100%) |
| Model Engine | 8/13 (61.5%) |

Mismatches (Fixture's expected tags → Model Engine's actual tags):

| Entry | Expected | Actual |
|---|---|---|
| "Team meeting today" | `[group]` | `[group, work]` |
| "Group presentation Wednesday" | `[group]` | `[school, group]` |
| "Study for exam next week" | `[school]` | `[school, personal]` |
| "Water the plants" | `[]` | `[personal]` |
| "Team sync fri afternoon" | `[group]` | `[group, work]` |

**Why:** the Rule Engine only adds a Tag when one of FR-7's fixed keyword list is present
(`src/core/rule-engine.ts`'s `TAG_KEYWORDS`) — precise by construction against this Fixture, but
blind to anything outside that literal list. The Model Engine instead infers a plausible category
from the task's meaning, even with no matching keyword, and sometimes adds a second tag the Fixture's
single-tag convention does not record.

**Ambiguous, not a plain miss (SM-3, SM-C2):** "Water the plants" has no keyword match for any Tag,
so the Rule Engine (and the Fixture, built from the same keyword table) leaves it untagged — but
`personal` is a defensible reading of an untagged household chore; this reflects the Fixture's own
tagging convention, not a ground truth about the task. "Group presentation Wednesday" similarly adds
`school` alongside `group`, which is arguably more complete rather than wrong — a class presentation
is both.

**Plain miss:** "Study for exam next week" adding `personal` is less defensible — studying for an
exam is already `school`, and `personal` in this Fixture's convention maps to personal errands and
chores (`buy`, `call`, `doctor`, `rent`, `gym`, `clean`, `pay`), not academic work. "Team meeting
today" and "Team sync fri afternoon" adding `work` alongside `group` are the same ambiguous case as
"Group presentation Wednesday" above — a team context plausibly belongs to both a course group and a
job, and the Fixture's single-tag convention cannot record that overlap either way.

## Priority

| Engine | Score |
|---|---|
| Rule Engine | 13/13 (100%) |
| Model Engine | 8/13 (61.5%) |

Mismatches (Fixture's expected priority → Model Engine's actual priority):

| Entry | Expected | Actual |
|---|---|---|
| "Team meeting today" | high | medium |
| "Buy birthday gift tomorrow" | high | medium |
| "Pay the rent Tuesday" | medium | high |
| "Doctor appointment Thursday" | medium | high |
| "Call the gym today or tomorrow" | high | medium |

**Why:** this is the clearest, most mechanistically explainable split in this document. The Rule
Engine's `HIGH_KEYWORDS` table (`src/core/rule-engine.ts`) literally includes the words `today` and
`tomorrow` — any task phrased that way is rated `high`, regardless of what the task actually is. The
Model Engine does not treat "due today/tomorrow" phrasing by itself as a strong urgency signal;
instead it judges urgency from the task's substance, rating a financial deadline (rent, due the next
day) or a health appointment (due in three days) `high` regardless of how near the due date is, and a
routine errand (a meeting, a gift, a gym call) only `medium` even when it is due today or tomorrow.
The two engines diverge in opposite
directions for a legible reason — a literal due-soon keyword versus a holistic read of the task's
stakes — not from random noise in either.

**Ambiguous, not a plain miss (SM-3, SM-C2):** "Pay the rent Tuesday" and "Doctor appointment
Thursday" — whether a financial deadline or a multi-day-out appointment deserves `high` over `medium`
is a legitimate judgment call a reasonable person could make either way; the Fixture's `medium` is one
defensible answer, not the only one.

**Plain miss:** "Team meeting today", "Buy birthday gift tomorrow", and "Call the gym today or
tomorrow" — the Model Engine systematically does not elevate priority for "today"/"tomorrow" phrasing
the way both intuition and the Rule Engine's literal keyword table do. This is a real, repeatable gap
in the Model Engine's handling of near-term due dates, not a defensible alternative reading.

## Due date

| Engine | Score |
|---|---|
| Rule Engine | 13/13 (100%) |
| Model Engine | 13/13 (100%) |

**This 100% is not a Model Engine measurement.** `ModelSuggestionSchema` has no date field at all
(Story 7.1 Boundaries) — the Model Engine never proposes a due date. The harness's Model Engine pass
reuses the exact same Rule-Engine-parsed date for this field in both passes, so this row shows that
date parsing (FR-23) works, not that the Model Engine agrees with it. There is nothing for the Model
Engine to beat or lose here.

## Smart List placement

| Engine | Score |
|---|---|
| Rule Engine | 13/13 (100%) |
| Model Engine | 8/13 (61.5%) |

Mismatches: the identical five entries as the Priority mismatches above — "Team meeting today", "Buy
birthday gift tomorrow", "Pay the rent Tuesday", "Doctor appointment Thursday", "Call the gym today or
tomorrow".

**Why:** placement (`isDueThisWeek`, `isActiveHighPriority`) depends only on due date and Priority.
Due date always matches (see above), so every placement mismatch here is just a Priority mismatch
propagating through — there is no separate placement failure mode to explain beyond the Priority
analysis above.

## Summary (not scored)

Both engine passes also produce a Summary, but `harness/run.ts` deliberately never scores it against
the Fixture (FR-20, SM-1) — a Summary is a deterministic truncation for the Rule Engine and free-form
text for the Model Engine, not a judgment call with one right answer to grade. Both passes print
`Summary: not scored against the Fixture`, and this document follows that same convention: Summary is
intentionally absent from every table above, not an oversight.

## Overall comparison

| Field | Rule Engine | Model Engine | Model Engine wins where |
|---|---|---|---|
| Tags | 100% | 61.5% | Never beats the Rule Engine on this Fixture; its misses split between four genuinely ambiguous cases and one overreach |
| Priority | 100% | 61.5% | Never beats the Rule Engine on this Fixture; its misses split between two ambiguous judgment calls and three repeatable gaps around "today"/"tomorrow" phrasing |
| Due date | 100% | not measured | The Model Engine does not propose dates — not applicable |
| Smart List placement | 100% | 61.5% | Fully explained by the Priority mismatches; no independent placement behavior |

On this 13-entry Fixture, the Rule Engine's deterministic keyword matching outperforms the Model
Engine on every field it is actually scored on. That is expected and intended: the Fixture was built
from the Rule Engine's own keyword tables (FR-19), so it measures how well the Model Engine's
free-form judgment reproduces one specific, literal rule set — not which engine understands tasks
better in general. The diagnostic value is in *where* and *why* they diverge: the Tags and Priority
mismatches above total 10 field-level mismatches across 9 distinct Fixture entries ("Team meeting
today" mismatches on both fields). Six of those 10 mismatches are genuinely ambiguous calls where the
Model Engine's answer is defensible; the other four are a repeatable pattern — the Model Engine
under-weighting literal "today"/"tomorrow" phrasing as an urgency signal in three cases, and
over-tagging beyond the Fixture's single-tag convention in one.
