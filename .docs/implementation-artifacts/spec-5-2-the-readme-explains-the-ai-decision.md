---
title: 'The README explains the AI decision'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_revision: '50d530c1bd9b974ff4e65d5956cd13c825af083b'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** `README.md` (Story 5.1) gets a grader to a running app but says nothing about why the
product has two Suggestion Engines, why a local in-browser model was rejected, how privacy/consent
work, or how to read accessibility and timeout claims honestly.

**Approach:** Append an "AI decision" section (and a short "Accessibility" note) to `README.md`,
in prose, covering: both engines and their relationship (never a fallback framing), the
rules-only/local-model rejection, the privacy/consent trade-off, and the WCAG floor-not-conformance
wording — plus prepared-but-empty placeholders for the measured results and Model Engine
screenshot that Epic 7 fills in.

## Boundaries & Constraints

**Always:** Write in English, appended after Story 5.1's existing sections (Prerequisites through
Measuring Rule Engine accuracy) so the document stays one continuous read. Describe the Rule
Engine as the guaranteed path and the Model Engine as the opt-in upgrade — never as a fallback, a
degraded mode, or a missing feature. State the privacy/consent sequence exactly: nothing leaves the
device until Cloud Suggestions is turned on, the key is the user's own, and the disclosure precedes
the toggle. Use "built to WCAG 2.2 AA, checked with axe-core" verbatim or materially identical
wording — never a conformance claim. Leave the measured-results and screenshot placeholders
visibly present but explicitly empty/TBD, with a one-line reason (needs a real API key and call,
Epic 7).

**Never:** Do not describe the Model Engine's timeout value or provider as measured, verified, or
confirmed — it is provisional (NFR-2, OQ-1 unresolved). Do not fill the measured-results or
screenshot placeholders with real numbers or an image — no API key exists yet to produce them. Do
not claim a manual accessibility audit, screen-reader certification, or formal conformance. Do not
touch Story 5.1's existing sections or the architecture section (Story 5.3). Do not implement or
describe the Settings key-entry/consent-toggle UI as already built if it is not yet shipped —
describe the design FR-17/FR-18 commit to, not a feature tour of UI that may not exist until
Epic 6.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Reader checks engine framing | README's AI-decision section, read literally | Rule Engine described as guaranteed/default; Model Engine as opt-in upgrade; neither word "fallback" nor "degraded" applied to the Rule Engine | No error expected |
| Reader checks timeout/provider wording | README's AI-decision section | No verb "measured", "verified", or "confirmed" attached to the timeout value or provider name | No error expected |
| Reader checks the two emptied placeholders | Measured-results and screenshot subsections | Both present, both explicitly state they are empty pending Epic 7, neither contains a number or an image | No error expected |

</intent-contract>

## Code Map

- `README.md` -- append a new "AI decision" section (and a short "Accessibility" subsection) after
  the "Measuring Rule Engine accuracy" section Story 5.1 added. Append-only; no existing section is
  edited.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:199-221` (§4.2, "Why this shape is
  sanctioned") -- source for the two-engine rationale: instructor feedback sanctioned "one optional
  language model ... with the rule engine as automatic reserve"; rules-only stays a legitimate v1.
  Read-only reference, describe by purpose, never cite the section number in the README itself.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:569-574` (§6.2) -- source for the
  local-model rejection: a live, unfixed ONNX Runtime Web / Safari WebGPU crash found in research.
  Read-only reference.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:638-646` (§8 Privacy) -- source for
  the privacy trade-off: task data local by default, nothing leaves the device unless Cloud
  Suggestions is on, request goes to the provider under the user's own key, no analytics/telemetry.
  Read-only reference.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:465-481` (FR-18) -- source for the
  consent sequence: off by default even with a key present; the control states what will happen
  before being enabled; turning it off stops all outbound requests immediately. Read-only
  reference.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:684-688` (NFR-2) and
  `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:840` (§13 item 21) -- source for
  the timeout-wording discipline: provisionally 10 s, explicitly unverified; no document may call
  it measured or verified. Read-only reference.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:692-700` (NFR-4) -- source for the
  accessibility wording: WCAG 2.2 AA as a floor, `axe-core` mechanical check, never a conformance
  claim. Read-only reference.
- `.docs/planning-artifacts/prds/prd-To-Do-List-2026-10-31/prd.md:711-715` (NFR-9) -- names exactly
  what the README must carry: both implementations, the rules-only/local-model justification, the
  privacy trade-off and consent handling, the measured FR-21 results, and a Model Engine screenshot
  attributed as such. The last two are this story's prepared-but-empty placeholders (Epic 7 scope).
  Read-only reference.
- `.docs/implementation-artifacts/epic-5-context.md` -- confirms the measured-results and
  screenshot placeholders are explicitly out of this epic's scope to fill, and that Settings
  key-entry UI is Epic 6, not to be described as already built. Read-only reference.

## Tasks & Acceptance

**Execution:**
- `README.md` -- append an "## AI decision" section covering: (a) both implementations named and
  related correctly (Rule Engine guaranteed/default, Model Engine opt-in upgrade, never a fallback
  or degraded framing); (b) why two engines beat rules-only (the sanctioned shape: rules-only stays
  a legitimate, fully gradeable v1, the Model Engine is an uplift) and why a local in-browser model
  was rejected (a live, unfixed GPU/runtime crash found in research); (c) the privacy/consent
  trade-off in the exact sequence (nothing leaves the device until Cloud Suggestions is on, the key
  is the user's own, disclosure precedes the toggle); (d) a short "Accessibility" note using "built
  to WCAG 2.2 AA, checked with axe-core" and never claiming conformance; (e) the Model Engine's
  timeout and provider named without ever being called measured, verified, or confirmed; (f) two
  visibly-present, explicitly-empty placeholder subsections -- "Measured engine comparison" and
  "Model Engine Suggestion" (screenshot) -- each stating in one line it is filled once a real API
  key and call exist (Epic 7) -- gives the deliverable NFR-9's required prose per AC 1-6.

**Acceptance Criteria:**
- Given the README's AI-decision section, when it explains the product, then it describes both
  implementations with the Rule Engine as the guaranteed path and the Model Engine as the opt-in
  upgrade, and never calls the Rule Engine a fallback, a degraded mode, or a missing feature (AC 1).
- Given the README's AI-decision section, when it justifies the choice, then it states why the two
  engines beat a rules-only approach and why a local in-browser model was rejected (AC 2).
- Given the README's AI-decision section, when it covers privacy, then it states the trade-off and
  consent handling: nothing leaves the device until Cloud Suggestions is on, the key is the user's
  own, and the disclosure precedes the switch (AC 3).
- Given the README's Accessibility note, when it discusses accessibility, then it reads "built to
  WCAG 2.2 AA, checked with axe-core" (or materially identical wording) and never claims
  conformance (AC 4).
- Given the README's AI-decision section, when it discusses the Model Engine's timeout or provider,
  then neither is described as measured, verified, or confirmed (AC 5).
- Given the README, when this story is done, then the measured-FR-21-results and Model Engine
  screenshot placeholders are present but empty, each naming Epic 7 as where they are filled (AC 6).
- Given every passage this story adds, when read, then all of it is in English (§6.1, §13 item 23).

## Spec Change Log

## Review Triage Log

### 2026-12-01 — Review pass
- verdicts: 9 findings — high 0, medium 0, low 8, false 1, maybe-false 0
- findings:
  - `[low]` `[reject]` "Neither is a fallback or a degraded mode" followed two sentences later by a
    description of the Rule Engine serving when the Model Engine fails reads as tension to the
    reviewer — rejected: the text never applies the word "fallback" to the Rule Engine itself, only
    disclaims the framing; a clarifying sentence would be more than a trivial correction for a
    subjective readability concern, and no user-facing harm is named.
  - `[low]` `[reject]` "Why two engines..." gives only a process justification (course feedback
    sanctioned the lift), not a merit-based one — rejected: the spec's Code Map explicitly sources
    this passage from PRD §4.2, whose own justification is the same process reason; inventing an
    additional merit claim not in the source documents would violate the "never hallucinate"
    constraint.
  - `[low]` `[patch]` "OQ-1" (twice) and "FR-21" (once) appear with no gloss, leaving a README-only
    reader unable to tell what they mean. Action: added a short inline gloss on first use of OQ-1
    ("an open research question on provider latency") and tightened the FR-21 placeholder's
    parenthetical to describe its content in plain words.
  - `[low]` `[patch]` The two empty placeholder subsections repeated near-identical phrasing with an
    inconsistent trailing clause ("it is filled in Epic 7" vs. "...and is filled in Epic 7"). Action:
    tightened both to parallel, non-duplicated phrasing ("outside this epic's scope... it is filled
    in Epic 7" / "for the same reason as above, and is filled in Epic 7").
  - `[false]` `[reject]` "OpenAI's cheapest nano-tier model" flagged as an unsourced embellishment
    beyond the architecture spine's wording — refuted: the PRD (§4.2, prd.md:215) states verbatim
    "OpenAI's cheapest nano-tier model is the fallback behind the same interface"; the README's
    wording is sourced directly from the PRD, not invented.
  - `[low]` `[reject]` The two empty placeholders have no structural stub (table header, image
    markdown comment) for Epic 7 to fill in — rejected: AC 6 only requires the places be "prepared
    but empty," which prose satisfies; guessing at Epic 7's eventual structure is speculative and
    more than a trivial addition.
  - `[low]` `[patch]` "whatever key is used is the one the user entered themselves" duplicated the
    immediately preceding sentence's claim. Action: merged into one sentence ("The app never has its
    own key baked in — the key used is always the one the user entered themselves").
  - `[low]` `[patch]` "which this epic does not have" personifies the epic as possessing or lacking a
    key — awkward phrasing. Action: reworded to "outside this epic's scope" in the same edit that
    tightened the FR-21 placeholder (see the duplicated-phrasing patch above).
  - `[low]` `[reject]` No subsection carries inline FR/NFR/AD cross-reference codes the way the
    architecture spine does — rejected: this project's own documentation convention (carried from
    this spec's Code Map and the compile-epic-context rules) is to describe by purpose, not cite
    source document codes in grader-facing prose; adding codes throughout would work against that
    convention, not toward it.

## Design Notes

The prose should name the provider as currently planned ("Claude Haiku 5.5, pending the OQ-1
latency spike") without claiming the spike has run — the PRD's own wording pattern for this
("confirmed only after the OQ-1 latency spike") is the model to follow, so a later provider swap
(OpenAI's fallback, per the PRD) changes only this sentence, not the surrounding claims.

## Verification

**Commands:**
- None — this story adds prose only, no executable surface.

**Manual checks (if no CLI):**
- Read the appended "AI decision" section and confirm: the Rule Engine is never called a fallback
  or degraded; the Model Engine's timeout/provider carry no "measured"/"verified"/"confirmed"
  language; the accessibility line matches the required wording; both placeholders are visibly
  present and explicitly empty with an Epic 7 reason; everything reads as one continuous English
  document with Story 5.1's existing sections, with nothing from Story 5.3 (architecture section)
  anticipated.

## Auto Run Result

**Summary:** Appended a new `## AI decision` section to `README.md` after Story 5.1's content,
covering the two-engine framing, the rules-only/local-model rejection, privacy/consent, the
provisional timeout/provider wording, an accessibility note, and two prepared-but-empty
placeholders (measured comparison, screenshot) reserved for Epic 7.

**Files changed:**
- `README.md` -- append-only; six new subsections under `## AI decision`, no existing section
  touched.

**Review findings breakdown:**
- Patched (4, all low): OQ-1/FR-21 used with no gloss for a README-only reader; duplicated/
  inconsistent phrasing across the two empty placeholders; a redundant sentence restating the
  "own key" claim; an awkward "which this epic does not have" personification. All four fixed with
  direct wording corrections.
- Rejected (4, all low): a perceived fallback/degraded-mode tension (the text never applies that
  word to the Rule Engine); a process-only (not merit-based) justification for two engines over
  rules-only (correctly sourced from the PRD's own reasoning, inventing more would violate
  "never hallucinate"); no structural stub for the two placeholders (prose satisfies AC 6's
  "prepared but empty"); no inline FR/NFR/AD cross-reference codes (would work against this
  project's describe-by-purpose documentation convention).
- Rejected as false (1): "OpenAI's cheapest nano-tier model" flagged as an unsourced embellishment
  -- refuted, the PRD states this exact phrase verbatim (prd.md:215).

**Follow-up review recommendation:** `false` -- no high-severity entry was patched, and fewer than
two medium-severity entries were patched (zero, in fact).

**Verification performed:** No executable commands apply (prose-only story). Manual re-read of the
full "AI decision" section after patching, plus a targeted grep for
`measured|verified|confirmed|fallback|degraded|conformant`: every hit is either negated
("explicitly unverified, not measured or confirmed") or correctly disclaiming the framing
("Neither is a fallback or a degraded mode"), with no overclaim surviving.

**Residual risks:** None material. `sprint-status.yaml` still needs updating to reflect this
story's completion, which happens at commit/merge time per this project's established pattern
(same as Story 5.1).
