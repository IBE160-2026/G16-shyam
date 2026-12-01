---
title: 'The README carries the architecture section'
type: 'feature'
created: '2026-12-01'
status: 'ready-for-dev'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** The architecture summary a grader needs lives in a planning-folder file
(`README-ARCHITECTURE-SECTION.md`) nobody reading the README will open, and that file's own
frontmatter says exactly three mechanical edits are needed before it can be pasted in.

**Approach:** Paste `README-ARCHITECTURE-SECTION.md`'s body into `README.md` after Story 5.2's "AI
decision" section, applying its own three documented edits: drop the frontmatter, demote every
heading by one level so it nests under a new `## Architecture` heading instead of colliding with
it, and repoint the `ARCHITECTURE-SPINE.md` link so it resolves from the repository root.

## Boundaries & Constraints

**Always:** Preserve the source file's prose verbatim except for the three documented edits —
this is an approved, locked planning document; its content is not open for editing, only for
mechanical relocation (the same boundary Story 5.1/5.2 already respected for other planning
material). Drop the entire frontmatter block (lines delimited by the two `---` markers). Demote
every heading in the pasted body by exactly one level (H1 becomes H2, H2 becomes H3, H3 becomes
H4) so the whole pasted section nests under one new `## Architecture` heading and the document
keeps one coherent outline. Repoint `./ARCHITECTURE-SPINE.md` to
`.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md`
so the link resolves from the repository root, where the README lives. Append after Story 5.2's
content; do not touch Story 5.1 or 5.2's existing sections.

**Never:** Do not edit `ARCHITECTURE-SPINE.md`, `README-ARCHITECTURE-SECTION.md`, or any other
locked planning artifact — this story relocates text, it does not author it (CLAUDE.md Policy).
Do not rewrite or trim the pasted prose to remove its thematic overlap with Story 5.2's "AI
decision" section (two engines, privacy, keys) — "no duplicated section" (AC 3) means no
heading/section duplicated verbatim, not that two different-purpose sections (product rationale
vs. engineering shape) may not cover related ground; deduplicating content is not this story's
intent and was not asked for. Do not add a fourth edit beyond the three the source file's own
`on_paste` note names.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Reader clicks the architecture-spine link from the pasted README section | `README.md`, viewed on GitHub or locally from the repo root | Resolves to the committed `ARCHITECTURE-SPINE.md` file, no 404 | No error expected |
| Reader scans the README's heading outline | `README.md` rendered (e.g. a Markdown table of contents) | Exactly one H1 (the title); `## Architecture` is a top-level section beside `## AI decision`; every pasted subheading nests correctly beneath it | No error expected |
| Reader checks for a second copy of frontmatter in the README | `README.md`, full text | No YAML frontmatter block appears anywhere in the file | No error expected |

</intent-contract>

## Code Map

- `README.md` -- append the architecture content as a new `## Architecture` section, after
  Story 5.2's "## AI decision" section (currently the file's last section, ending with the "Model
  Engine Suggestion (screenshot)" placeholder).
- `.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/README-ARCHITECTURE-SECTION.md`
  -- the source body to paste. Read-only: copy its content verbatim below the frontmatter, applying
  only the three edits named in its own `on_paste` frontmatter field (drop frontmatter, demote
  headings one level, repoint the spine link). Do not modify this file.
- `.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md`
  -- the link target; confirm it exists at this path relative to the repository root so the
  repointed link is correct. Read-only.
- `.logs/shyam-chandra-k-c/issues.md:57` -- the open item this story closes, naming the exact three
  edits ("frontmatter bort, H1 ned ett nivå, og lenka rettet"). Read-only reference; mark it
  resolved when the work lands.

## Tasks & Acceptance

**Execution:**
- `README.md` -- append `## Architecture` plus the source file's body (frontmatter dropped,
  every heading demoted one level, the closing link repointed to
  `.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md`)
  directly after the "AI decision" section -- satisfies AC 1-3, closing the open item from
  `issues.md:57`.

**Acceptance Criteria:**
- Given `README-ARCHITECTURE-SECTION.md` pasted into the README, when the result is read, then its
  frontmatter is absent, its original H1 is now one level lower (an H2 nested under no other
  heading, i.e. a sibling of the README's other top-level sections) with every other heading in the
  pasted body shifted down the same one level so the outline nests correctly, and the
  `ARCHITECTURE-SPINE.md` link resolves from the repository root rather than 404ing (AC 1).
- Given the pasted section, when read, then it describes the ports-and-adapters shape with the pure
  core, and names where the Rule Engine, the selectors, and the harness live (AC 2).
- Given the README as a whole, when read end to end, then setup, the AI decision, the architecture
  section, and the Fixture path read as one continuous English document, with no section heading
  duplicated (AC 3).

## Spec Change Log

## Review Triage Log

## Design Notes

"Demoted one level" is read as a cascade over the whole pasted body, not just its H1: the source's
own H2 subsections (`## Two engines, one interface`, `## The shape of the code`, etc.) must become
H3s nested under the new `## Architecture` heading, and its existing H3s (`### Time is injected,
never read`, etc.) become H4s — otherwise those H2s would sit as siblings of `## Architecture`
rather than children of it, breaking the same outline the single-edit reading was meant to fix.

## Verification

**Commands:**
- None — this story adds prose only, no executable surface.

**Manual checks (if no CLI):**
- Read the finished `README.md` top to bottom: confirm no YAML frontmatter block survived the
  paste, exactly one H1 exists (the title), the `## Architecture` heading's subheadings are H3/H4
  and correctly nested, the `ARCHITECTURE-SPINE.md` link is the repo-root-relative path and resolves
  when clicked, and the pasted prose itself is unedited from the source file except for the three
  named changes.
