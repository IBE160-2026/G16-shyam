# Epic 1 Context: Capture and keep a task

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A user types one sentence and has a Task — visible immediately, still there after the browser is
closed and reopened, editable in every field, completable, deletable, and already carrying the due
date the date word named. The substrate every later epic stands on (repository tree, pinned
toolchain, domain-purity boundary, ports, design tokens, hash router, shell, CI gate, PWA shell) is
built inside these slices rather than as a story of its own; there is no starter template. The
finished epic is a working task list with no intelligence in it.

## Stories

- Story 1.1: Run the app from a clean clone and see the first run surface
- Story 1.2: Create a Task from one sentence
- Story 1.3: See the due date the date word named
- Story 1.4: Read the list and open a Task
- Story 1.5: Edit any field of a Task
- Story 1.6: Complete and un-complete a Task
- Story 1.7: Delete a Task
- Story 1.8: Install the app and open it offline

## Requirements & Constraints

- Capture takes task text alone: the Task persists with Priority `medium`, no Tags, no Summary, and
  is never gated on a Suggestion Engine. Create-to-visible stays under 100 ms, asserted by an
  end-to-end check against a Fixture-sized document, with no network request.
- Every field edits independently and survives reload. Deletion is permanent and distinct from both
  completion and Archive, and is the only destructive act in the product — never reachable by
  accident from the checkbox or the record body. The Project field is out of scope here (a later
  tier) and arrives as an optional property no Tier 1 selector reads.
- The default list shows all non-archived Tasks, completed-but-unarchived included; Task detail
  shows every field of the Task definition.
- Date words are a closed English vocabulary — `today`, `tomorrow`, `Monday`–`Friday` written in
  full, `next week` — matched whole-word and case-insensitively, first match wins. Weekend names,
  abbreviations, plurals, free-form dates and Norwegian set no date, raise no error, and still create
  the Task. A parsed date is applied directly, never as a reviewable proposal, and stays editable.
- Every date-dependent test injects a fixed reference date through the Clock port and never reads
  the system clock, so results are identical on any day, time zone and machine.
- Accessibility floor, WCAG 2.2 AA as evidence and never a conformance claim (the phrasing is "built
  to WCAG 2.2 AA, checked with axe-core"): 360 px and 1280 px with no horizontal scrolling, pointer
  targets at least 24x24 CSS px, 4.5:1 body and 3:1 large-text contrast, no state carried by colour
  alone, native focusable controls with a visible focus ring, real text at every size — scanned at
  both widths in CI.
- Offline is the normal case: everything works with no network and nothing on screen admits the
  network is gone. Install and dev-run must succeed on a fresh clone with no key, account or network;
  an unsupported Node version fails install naming the required range rather than installing.
- `main` must run at every commit — that is the graded clean-clone metric.

## Technical Decisions

- Dependency direction inward: domain → ports → adapters and app state → UI; adapters are
  constructed only in the browser entry and the harness entry; modules organize by layer.
- Domain purity is lint-enforced: nothing in the domain may touch the platform, the framework,
  randomness, crypto, ambient time or id generation. Calendar arithmetic on an explicitly supplied
  value is permitted and confined to one module. Domain functions are total; adapters return results
  and never throw.
- Time enters only through the Clock port, as a local date `YYYY-MM-DD`. There are no instants in the
  domain — both due date and completion date are local dates — and only the system-clock adapter
  touches the platform date type. Ids come only from the Id port (tests inject a counter); outside a
  secure context a documented non-crypto fallback is used rather than a crash.
- "Current week" is Monday through Sunday inclusive, defined once in the shared selectors module and
  reused by the date parser's `next week`.
- Persistence: one synchronous port, one adapter, one writer — the reducer. Three keys are declared
  overall (task document, settings, API key); Epic 1 writes only the task document key, which carries
  its schema version read and written by the adapter alone. A versioned document with an ordered
  migration chain is applied on read, and absent or unmigratable documents resolve through one named
  defaults factory that fails closed.
- Storage never throws: unavailable or over quota leaves the app fully usable in memory for the
  session with no error shown in capture; a document failing validation on read is preserved under a
  backup key rather than discarded, and the app starts empty.
- Only a completion date persists. Completed, archived and list membership are all derived, never
  stored — Archive is the retention window taken from the defaults factory. Completion carries a day
  and no time of day.
- One reducer-plus-context store; every mutation is a named action; free-text edits persist on blur
  or a debounce, never per keystroke, because the whole document is re-serialized per write.
- Navigation state lives in the URL hash only, via a hand-rolled router. Back leaves Task detail
  without exiting the app. The shell lists only destinations that exist yet and is extended by later
  epics rather than replaced.
- Membership is decided by a predicate named for its condition in the shared selectors module; every
  display string lives in one labels module; one shared tokenizer does the whole-word matching for
  both the date parser and the later Rule Engine; the date parser returns the matched span alongside
  the resolved date.
- An error boundary wraps every routed surface: a plain recovery panel back to Today, with the task
  document untouched and no stack trace or blank page.
- All assets are vendored — no CDN, font service, analytics, telemetry or third-party script. A
  build-injected CSP limits outbound connections to the single permitted API host; the service worker
  precaches the app shell with auto-update and must never intercept or cache that host.
- All 43 design tokens are declared in one theme file under Tailwind v4's `@theme` at the design
  document's values; a raw hex colour anywhere else fails CI, enforced by a plain Node repository
  scanner run inside the lint script (lint is not split into a second job). No component or animation
  library — CSS transitions only, with reduced motion honoured.
- CI gate on every push: typecheck, lint, unit tests, end-to-end with the accessibility scan at both
  widths, and a grep of the built bundle for an API-key pattern — all with no key and no network,
  installed with `npm ci` against a committed exact-version lockfile, with the Node major selected
  from the committed version file.
- Fixed vocabulary (Task, Tag, Priority, Summary, Suggestion, Project — no synonyms); kebab-case
  modules, PascalCase only for component files; Priority exactly `high` / `medium` / `low`,
  lowercase, default `medium`.
- No logging in the shipped app, no `console` in committed code outside the harness, and no runtime
  configuration mechanism — constants live in one domain module. Tier 1 never depends on later tiers,
  and no feature-flag machinery exists.

## UX & Interaction Patterns

**Surfaces:** first run, Today (capture field and records — the bands arrive in Epic 3), Task detail,
each at mobile and desktop. First run is the only empty state in the product; every other list
reports a count of zero.

**Record**, 46 px on mobile: checkbox, sentence in the body face, tag patch, priority ladder beside
its word, due pill, and the start-triangle slot at the right edge (renders false in Epic 1). Tapping
the sentence opens Task detail; tapping the checkbox completes in place without navigating.

**Due pill — four states, exactly as the approved Today frame draws them** (the window inks
themselves are completed in Epic 3):

1. inside the current week — filled in the current-week yellow;
2. past due — filled in the attention olive with surface-coloured text;
3. later than this week — an outlined pill on the surface fill (routine, not an edge case: `next
   week` is the Monday of the following week);
4. no due date — no pill at all, drawn as an em-dash: the glyph decorative and hidden from the
   accessibility tree, "No due date" the accessible content, neither a focusable control.

The pill carries a **year** only when the due date falls outside the current year. That rule is
deliberately **not** in Epic 1 — it lands with the window inks in Epic 3 — so an out-of-year date set
through Story 1.5's date control shows no year on the record until then. This is a recorded accepted
consequence, not a defect to re-file; the date is stored correctly and Task detail shows it in full.

**Every mark pairs with a word**, never colour alone: the priority ladder is three bars of rising
height filled to the level, always beside its word; the tag patch is a terrain-patch rectangle in the
pale attention ground naming its context; a decorative glyph always carries a spoken word.

**Typography split, enforced:** a condensed bold uppercase tracked face for all apparatus (numerals,
nav, labels, counts, captions, status lines) and the body face for anything the user wrote or will
accept. No second display face; tabular numerals on every date, count and control number.

**Geometry and shell:** radius zero except the control circle and the settings toggle; no shadow,
glass, blur or gradient; hairline rules instead of card edges; no box inside a box. At 360 px: 14 px
gutters, 40 px header, 46 px bottom tab bar, one column. At 1280 px: 196 px nav rail, 26 px gutters,
two-column mosaic, 24 px dense rows.

**Voice:** plain, specific, never alarming; an absence is a fact, not an error; the user's sentence is
quoted unchanged, never paraphrased; all user-facing language English. The purple proposal ink is
reserved for an unaccepted proposal and nothing else anywhere; each state ink does exactly one job.

## Cross-Story Dependencies

- Story 1.1 precedes everything, and 1.8 depends only on it; 1.2 follows 1.1; 1.3, 1.4 and 1.6 follow
  1.2; 1.5 and 1.7 follow 1.4.
- Story 1.3 owns the shared tokenizer, which Epic 2's Rule Engine imports and Epic 4 references, and
  the matched span its Summary truncation needs.
- Story 1.4 owns the completed and archived predicates and the week definition; Epic 3 adds the Smart
  List predicates and the Archive surface to the same module.
- Story 1.2 owns the record component including the triangle slot, which Epics 2 and 3 consume; Epic 2
  wires the triangle from its two sources. Later work extends Story 1.1's labels module, theme file
  and CI workflow rather than replacing them.
- The in-app install offer belongs to Settings (Epic 2); Story 1.8 ships only the browser's own
  install affordance. Storage failures are reported in Settings only, so Epic 1 records the condition
  and Epic 2's minimal Settings surface is where it becomes visible.
- Epic 1 declares the responsive, accessibility, geometry and voice floors that every later UI story
  inherits, and the purple reservation that Epic 2 exercises.
