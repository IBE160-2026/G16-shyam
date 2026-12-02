import type { DateNames } from '../core/localdate';

/**
 * The provider's name, spelled exactly once (Story 6.2, AC 7, AD-11).
 *
 * A module-scope constant rather than a property read back from inside the
 * same object literal: `labels.settings.cloudSuggestions.disclosure` is
 * built from this below, and `labels.settings.providerName` re-exposes it —
 * one spelling, two readers.
 */
const PROVIDER_NAME = 'Anthropic';

/**
 * Every user-visible string in the application (AD-9, UX-DR18).
 *
 * Membership is a predicate and a label has no vote on it: nothing in here is
 * ever read to decide what a list contains. The reverse is also true — no
 * component spells a word of its own, so the product's voice is changed in one
 * file.
 *
 * The voice is plain, specific and never alarming. An absence is a fact
 * followed by what *is* happening, never an error, and the app never claims it
 * was right about anything. UI language is English (`epics.md` constraints
 * checklist, point 8), which is settled and no longer an open question.
 */
export const labels = {
  /** The product's name, as prose. Also the document title. */
  appName: 'To-Do-List',
  /** The wordmark, set in apparatus type. */
  wordmark: 'TO-DO-LIST',
  /**
   * The document description. Both this and `appName` reach `index.html`
   * through `vite.config.ts`, which substitutes them at serve time and at
   * build time alike — they are user-visible strings, and a user-visible
   * string lives here or nowhere.
   */
  appDescription:
    'One typed sentence becomes a task. Works offline, on this device, with no account and no key.',

  shell: {
    /** Names the nav region for assistive technology at each width. */
    tabBarLabel: 'Destinations',
    railLabel: 'Destinations, sidebar',
    /** The rail's group heading above the destinations. */
    railGroupHeading: 'LISTS',
    /** Today is the default destination, and in this story the only one. */
    today: {
      /** Bottom tab bar at 360 px — apparatus type. */
      tab: 'TODAY',
      /** Nav rail at 1280 px — a destination the user picks, so Archivo. */
      rail: 'Today',
      /** The destination title above the work area at 1280 px. */
      title: 'TODAY',
    },
    /**
     * Task detail's title, and the one thing the chrome says about it.
     *
     * It has a `title` and no `tab` or `rail` because it is **not a
     * destination** (UX-DR16): it is entered from a record, so there is nothing
     * for the tab bar or the rail to offer. `m6` and `d5` both draw this word
     * in the title position, which is the whole of its presence in the chrome.
     */
    task: {
      title: 'TASK',
    },
    /**
     * Settings — a destination, added this story (Story 2.6, AC 5). It has a
     * `tab` and a `rail` like Today, because unlike Task detail it is reached
     * from the chrome.
     */
    settings: {
      tab: 'SETTINGS',
      rail: 'Settings',
      title: 'SETTINGS',
    },
    /**
     * Lists — a destination, added this story (Story 3.2, AC 4, AC 5). One
     * static title for both the index and an opened list: the specific
     * list's own name is the opened list's own `Band` label, never
     * duplicated into the shell header (Boundaries).
     */
    lists: {
      tab: 'LISTS',
      rail: 'Lists',
      title: 'LISTS',
    },
    /** Archive — a destination, added this story (Story 3.4, AC 3, AC 7). */
    archive: {
      tab: 'ARCHIVE',
      rail: 'Archive',
      title: 'ARCHIVE',
    },
  },

  /**
   * The capture field (FR-1, UX-DR22).
   *
   * Two wordings, one per bound width, exactly as `m1`, `m9` and `d1` draw
   * them: the phone has room for the short sentence and the three-letter
   * button, the desktop for the full one. Nothing here has an error wording,
   * because capture has no error state — not on an empty submit, not when
   * storage is full, not ever.
   */
  capture: {
    /**
     * The field's accessible name. The placeholder is not one: it disappears
     * the moment anything is typed, and a field whose only name is its
     * placeholder has no name while it is being used (AD-17).
     */
    fieldLabel: 'Task text',
    /** 360 px, as `m1` and `m9` draw it. */
    placeholderMobile: 'Type a task the way you say it',
    /** 1280 px, as `d1` draws it. */
    placeholderDesktop: 'Type a task the way you say it out loud',
    /** The submit button, apparatus type at both widths. */
    submitMobile: 'ADD',
    submitDesktop: 'ADD TASK',
  },

  /**
   * Today — the default destination, and the one surface that renders records
   * in this story (UX-DR15).
   *
   * `m1`'s meta line is two halves: what date everything on screen was computed
   * against, and how much is on file. The reference date is stated because
   * every derived list in this product is a function of it, and a list you
   * cannot date is a list you have to trust blindly.
   */
  today: {
    /** Precedes the reference date: `REFERENCE DATE MON 16 NOV 2026`. */
    referenceDate: 'REFERENCE DATE',
    /** Follows the count: `10 ON FILE`. Zero is a number, not an absence. */
    onFile: 'ON FILE',
    /** Names the list of records for assistive technology. */
    listLabel: 'Tasks on file',
    /**
     * The three Smart List band headings (Story 3.1, FR-12, FR-13, AD-9).
     *
     * Plain strings only — membership is decided in `core/selectors.ts`, never
     * here. `needAttention` is the one canonical spelling (AC 9): "Needs
     * Attention" may not appear anywhere in code, UI strings or test
     * selectors.
     */
    bands: {
      dueThisWeek: 'Due this week',
      needAttention: 'Need Attention',
      highPriority: 'High priority',
    },
  },

  /**
   * Lists — the destination enumerating every list the product derives from
   * a Task's Tags (Story 3.2, FR-14, AC 4). The three Smart List labels above
   * are reused as-is; these are the two fixed, non-Smart-List labels this
   * story adds.
   */
  lists: {
    /** The unfiltered `listed` array itself, needing no predicate (Boundaries). */
    allTasks: 'All tasks',
    /** `isUntagged`'s own list — a Task with `tags: []` (FR-14). */
    untagged: 'Untagged',
  },

  /**
   * Archive — completed work past its retention window (Story 3.4, FR-16).
   */
  archive: {
    /** The destination's one `Band` heading, and its aria-label (AC 3, AC 7). */
    heading: 'Archived',
  },

  /**
   * The record — 46 px of anatomy, five slots and a sixth held open
   * (UX-DR6, UX-DR10, UX-DR12).
   *
   * Every state here is carried by a word as well as by an ink, which is the
   * accessibility floor rather than a stylistic choice (UX-DR20): the ladder is
   * unreadable to anyone who cannot compare three bar heights, so the Priority
   * is also spelled out, and an absent Tag is named rather than left as a gap
   * the reader has to interpret. The missing due date is no exception: UX-DR12
   * draws it as an em-dash and names it “No due date” for a screen reader, so
   * the mark and the word are two renderings of one state, as everywhere else.
   */
  record: {
    /**
     * The checkbox's accessible name — the record's second control (Story 1.6).
     *
     * One word, and the state's own word: the control *is* the completed state,
     * so `checked` carries whether and this carries what. Not “Complete task”:
     * a checkbox is announced with its state either way, and an imperative name
     * reads as the wrong thing the moment the box is ticked and the only act
     * left is un-completing it.
     *
     * Sentence case, not the apparatus uppercase the record is otherwise set
     * in. It is never displayed — the drawn box and its tick are what is seen —
     * and some screen readers spell all-caps out letter by letter, the same
     * split `noDueDateSpoken` already uses.
     */
    completed: 'Completed',
    /** No Tag is a valid outcome, not a failure (UX-DR21). `d1` says it this way. */
    noTag: 'NO TAG',
    /**
     * No due date, for the eye: an em-dash, and no pill drawn at all (UX-DR12,
     * corrected 2026-11-26).
     *
     * The approved Today frame draws the absence as a mark, and the
     * correct-course of 2026-11-26 made the four-state pill the authority. It
     * is still a string and still lives here, because the alternative is a
     * character literal in a component (AD-9). It is rendered `aria-hidden`:
     * the glyph is decorative, and `noDueDateSpoken` carries the meaning.
     */
    noDueDate: '—',
    /**
     * The same absence, for a screen reader (UX-DR12, UX-DR20).
     *
     * A second key rather than one, because the glyph and the word are
     * different strings and AD-9 forbids either as a literal in a component.
     * Sentence case, not the apparatus uppercase the pill is set in: this text
     * is never displayed, and some screen readers spell all-caps out letter by
     * letter. The same split `priority` already uses, where the data is
     * lowercase and the casing belongs to the type style.
     *
     * The wording is Story 1.2's own, restored. It is not a label on a control:
     * the record's two focusable elements are the row-sized open overlay and
     * the checkbox, and the pill is neither and sits inside neither (AD-17).
     */
    noDueDateSpoken: 'No due date',
    /**
     * The Priority words, beside the ladder. Lowercase in the data, uppercase
     * on screen because apparatus type is uppercase (UX-DR3) — the casing is
     * the type style's, and `Priority` itself is still exactly `high`,
     * `medium` or `low`.
     */
    priority: {
      high: 'HIGH',
      medium: 'MEDIUM',
      low: 'LOW',
    },
  },

  /**
   * The course panel — a Suggestion on screen, and the engine that made it
   * (FR-7, FR-11, UX-DR8, UX-DR11, Epic 2).
   *
   * Three control names, each the accessible name of its numbered circle
   * (AD-17): the numeral is the visible, decorative mark — the orienteering
   * course this component is named for — and the word is what a screen reader
   * announces, the same mark-plus-word split every other stateful record
   * element already uses.
   */
  coursePanel: {
    controls: {
      tags: 'Tags',
      priority: 'Priority',
      summary: 'Summary',
    },
    /** The engine chip's spelled-out name, by engine (FR-11). `model` awaits Epic 6. */
    engine: {
      rule: 'Rule Engine',
      model: 'Model Engine',
    },
    /**
     * Punch, Edit, Strike, Apply, Cancel — Story 2.3's five acts on one
     * control.
     *
     * One word each, the app's own voice (apparatus type), never the
     * control's name repeated: `aria-label`s below build `"Punch Tags"` and
     * the rest by composing this word with `controls` above, so the two
     * tables stay the single source for both halves of each name rather than
     * five more strings spelling the combination out.
     */
    actions: {
      punch: 'Punch',
      edit: 'Edit',
      strike: 'Strike',
      apply: 'Apply',
      cancel: 'Cancel',
      /**
       * Undo, beside a control that was just punched or edited-and-applied
       * (Story 2.4, AC 1, AC 2). Never offered beside a struck control — a
       * strike clears the undo slot rather than filling it (Boundaries).
       */
      undo: 'Undo',
      /**
       * Punch all / Strike all (Story 2.5, AC 4, AC 5) — plain outline
       * controls below the three, rendered only while at least one control
       * is `open`. Sentence case in the data; apparatus type on screen, the
       * same casing split every other apparatus label here uses.
       */
      punchAll: 'Punch all',
      strikeAll: 'Strike all',
    },
    /**
     * The visually-hidden microcopy beside Punch all / Strike all (AC 5,
     * UX-DR18, UX-DR19) — names them as shortcuts rather than a fourth act,
     * so a screen reader user is never told they do something the three
     * controls above cannot.
     */
    allShortcutsHint: 'A shortcut for the three controls above — it does nothing they cannot.',
    /**
     * The struck annotation, beside the outlined numeral and its diagonal
     * line (AC 3, AC 4) — the word half of the same mark-plus-word split
     * every other stateful record element uses (UX-DR20).
     */
    struck: 'Struck',
    /**
     * Edit's four Tag toggles, in `TAGS`' own order (FR-7) — the Rule
     * Engine's whole vocabulary, and the one place this story lets a user
     * choose among it rather than type one in (Boundaries, "not a freeform
     * text field").
     */
    tags: {
      school: 'SCHOOL',
      group: 'GROUP',
      work: 'WORK',
      personal: 'PERSONAL',
    },
  },

  /**
   * First run — the only empty state in the product (UX-DR22). Every other list
   * that would be empty reports a count of zero instead, which is why no other
   * surface needs copy like this.
   */
  firstRun: {
    /** The state of the file, stated as a fact. */
    state: 'NOTHING ON FILE YET',
    /** The count beside it. Zero is a number, not an absence. */
    count: '0 TASKS',
    /** The 19px display line — the one place the product speaks at size. */
    display: 'Say it the way you would say it out loud.',
    /** What happens after you type, in two lines of prose. */
    prose: [
      'The app files it at once, then sets a course over it:',
      'three controls for you to punch, change or strike.',
    ],
    /** What is true before anything is configured, which is everything. */
    offline: 'WORKS OFFLINE · NO ACCOUNT, NO KEY, NOTHING TO SET UP',
  },

  /**
   * The recovery panel (AD-20). The single exception to "no error state, ever":
   * it is not a failure *of* a flow, it is the floor under it. No stack trace,
   * no apology, no blank page — a fact, what is still true, and a way back.
   */
  recovery: {
    heading: 'THIS SCREEN STOPPED',
    body: 'Nothing was lost. Your tasks are still on this device, exactly as you left them.',
    action: 'BACK TO TODAY',
  },

  /**
   * Settings — the only surface in the product where engine state or a
   * storage-failure state is ever shown (Story 2.6, AC 1, AC 2, AC 4,
   * UX-DR16, UX-DR18, FR-11).
   *
   * Every word here is a fact followed by what is still true, `recovery`'s
   * own precedent: nothing is framed as an error, not even a storage
   * failure, because the product forbids an error state outside the
   * recovery panel (UX-DR22).
   */
  settings: {
    /** Section headings, apparatus type, above each block below (AD-9). */
    headings: {
      engine: 'ENGINE',
      storage: 'STORAGE',
      // Not "ARCHIVE": that word already names the Archive route/surface
      // elsewhere in the app, and reusing it here for a Settings control
      // would read as a link to that destination rather than a label for
      // this window (Story 8.2).
      retention: 'RETENTION',
    },
    engineStatus: {
      /** Stated plainly, never as a warning (AC 1). Shown only while no key is stored. */
      noKeyConfigured: 'No API Key is configured.',
      /**
       * The fact that follows a stored key, replacing `noKeyConfigured`
       * (Story 6.1, AC 2). Still plain and still not a promise that the
       * Model Engine is in use — it only names what is on the device.
       */
      keyStored: 'An API Key is stored on this device.',
      /** The fact that follows it — the guaranteed path is always serving. */
      ruleEngineServing: 'The Rule Engine is serving Suggestions on this device.',
    },
    /**
     * The Model Engine's persistent-failure status (Story 6.5, FR-11,
     * UX-DR18) — rendered only while `modelEngineFailure` is non-`null`
     * (`Settings.tsx`'s own conditional). `notUsed` is the first of the two
     * sentences; `reasons` supplies the second, one member per
     * `PersistentFailureReason` so a reason added to that type without a
     * sentence here is a type error in `Settings.tsx`'s exhaustive mapping
     * rather than a silent gap.
     *
     * Worded apart from one another on purpose (Boundaries) — no shared
     * sentence stem a reader could mistake for the same message with a word
     * swapped — and `orgForbidsBrowser` stops at the fact with no second
     * clause suggesting a fix, because nothing the user does will help (the
     * key is valid; the organization's policy is what blocks it).
     */
    modelEngineStatus: {
      notUsed: 'The Model Engine is not being used.',
      reasons: {
        invalidKey: 'The saved key was rejected.',
        quotaExhausted: 'This key has run out of credit.',
        orgForbidsBrowser: 'This organization does not allow calls from a browser.',
      },
    },
    /**
     * The API Key field and its two controls (Story 6.1, AC 1, AC 2, AD-6,
     * AD-8). The value typed into the field is never echoed anywhere else —
     * `type="password"` on the input is the only place it is ever rendered,
     * and never after it is saved.
     */
    apiKey: {
      /** The field's accessible name, while no key is stored. */
      fieldLabel: 'Anthropic API Key',
      saveAction: 'SAVE',
      clearAction: 'CLEAR',
    },
    /**
     * The single string constant for the provider's name (Story 6.2, AC 7,
     * AD-11) — read by `cloudSuggestions.disclosure` below, so the name is
     * spelled once and the disclosure composes it rather than repeating it.
     */
    providerName: PROVIDER_NAME,
    /**
     * Cloud Suggestions — the toggle and its disclosure, rendered only once
     * an API Key is stored (Story 6.2, AC 1, AC 2, FR-18, UJ-4).
     *
     * `on`/`off` are the switch's own state words, the mark-plus-word split
     * `record.completed` already uses for a different binary control: the
     * pill is the mark, these are what a screen reader announces alongside
     * `aria-checked`.
     */
    cloudSuggestions: {
      label: 'Cloud Suggestions',
      on: 'On',
      off: 'Off',
      /**
       * The sentence `EXPERIENCE.md`'s Engine Disclosure and Failure section
       * requires, verbatim in substance: task text goes to the provider's
       * API, the key is the user's own, and the Rule Engine remains the
       * fallback. Built from `providerName` above rather than naming
       * Anthropic a second time, which is what AC 7 requires.
       */
      disclosure: `Turning this on sends your task text to the ${PROVIDER_NAME} API, using the API Key you entered above. The Rule Engine remains the fallback whenever a Suggestion does not arrive.`,
    },
    /**
     * The retention window control (Story 8.2, AD-7) — the one numeric
     * input this surface carries, committed on blur like the key field's
     * commit-on-submit (Design Notes).
     */
    retention: {
      /** The field's accessible name. */
      fieldLabel: 'Keep completed Tasks for this many days',
      /** The fact that follows the control, naming what it controls. */
      description:
        'A completed Task moves to Archive after it has been completed for this many days.',
    },
    /**
     * One sentence per `StorageFailure` member (AC 4, AD-6), via
     * `storageFailureMessage` in `Settings.tsx`. Named here, by failure, so
     * the exhaustive switch there has one string per case and nothing is
     * spelled twice.
     */
    storageStatus: {
      unavailable: 'Storage is unavailable this session, so nothing persists past this tab.',
      quotaExceeded: 'The last save did not fit, so this device is keeping what it had before.',
      unreadable:
        'A previous document could not be read. It was preserved, and today starts from the defaults.',
    },
    install: {
      heading: 'INSTALL',
      /** `TaskDetail.tsx`'s apparatus-type button words, same voice. */
      action: 'INSTALL',
    },
  },

  /**
   * Task detail — every field PRD §3 defines, read and not acted on
   * (UX-DR6, AC 2).
   *
   * **Eight rows, and the frames draw more than eight.** `m6` additionally
   * draws `CREATED` (the Task has no creation field — AD-2 keeps instants out
   * of the domain, so the row is not buildable), a course table and three
   * controls; `d5` draws the same course table and an annotation under each
   * value. Epic 2 owns the course table and its controls; `PROJECT` is no
   * longer deferred — Story 8.3 built it.
   *
   * **The two frames disagree, and each supplies what the other lacks.** `m6`
   * is the only one that draws all seven as plain field rows, so **its order is
   * the order** — `d5`'s field block is four rows, with Tags, Priority and
   * Summary appearing only inside the Epic 2 course table, and it carries no
   * `COMPLETED` label at all. The wordings come from `d5` where it has one:
   * `TASK TEXT` rather than `m6`'s `THE TASK`, because it reads as a field name
   * instead of a sentence fragment, and `Not completed` rather than `m6`'s
   * `No`, because it says what `No` only implies once you have read the label.
   * `COMPLETED` itself is `m6`'s, there being no alternative.
   *
   * Every absence is **named**, never left as a gap for the reader to
   * interpret (UX-DR21) — the same rule the record's `NO TAG` already follows.
   */
  taskDetail: {
    /**
     * The section heading `d5` draws above the rows.
     *
     * Rendered at 1280 px only, because `m6` draws no such line: the mobile
     * header band already says `TASK` directly above the first row, and a
     * second heading in a 360 px column is chrome the frame does not have.
     */
    heading: 'THE TASK, FIELD BY FIELD',
    /** One label per field, in the order `m6` and `d5` both stack them. */
    fields: {
      text: 'TASK TEXT',
      dueDate: 'DUE DATE',
      tags: 'TAGS',
      priority: 'PRIORITY',
      summary: 'SUMMARY',
      notes: 'NOTES',
      project: 'PROJECT',
      completed: 'COMPLETED',
    },
    /**
     * The Priority words again, lowercase.
     *
     * Not a duplicate of `record.priority`: that one is uppercase because the
     * record sets Priority in apparatus type, and `m6` and `d5` both draw it
     * here in body type as `high`. The casing belongs to the type style, and
     * the style differs between the two surfaces, so the strings do too. The
     * `Priority` value itself is still exactly `high`, `medium` or `low`.
     */
    priority: {
      high: 'high',
      medium: 'medium',
      low: 'low',
    },
    /** Between Tags, when there is more than one. A separator is a string too. */
    tagSeparator: ', ',
    /**
     * The accessible name of each field's control (FR-3, AD-17).
     *
     * A control needs a name, and the row's `dt` is not one: a `dt` is not a
     * labelling element for a form control, so pairing them with `for`/`id`
     * would be invalid and a screen reader would announce an unnamed field.
     * These are the names, visually hidden beside each control, which is why
     * they read as instructions ("Task text") rather than as the row headings
     * they sit under.
     *
     * They are deliberately the same words as `fields` above, in sentence
     * case: the row says what the field is, and the control says the same
     * thing to someone who cannot see the row.
     */
    edit: {
      text: 'Task text',
      dueDate: 'Due date',
      tags: 'Tags, separated by commas',
      priority: 'Priority',
      summary: 'Summary',
      notes: 'Notes',
      project: 'Project',
      /**
       * The one way to remove a due date (FR-3).
       *
       * A date control cannot express "no date" without ambiguity: an empty
       * value is also what a half-typed date and an abandoned edit look like,
       * so emptying the control can no longer mean deletion. Deleting is a
       * deliberate act and gets a deliberate control — apparatus type, because
       * it is the app speaking rather than the user's own words.
       *
       * It carries no separate spoken wording. The visible text *is* the
       * accessible name, as it is on the recovery panel's `BACK TO TODAY`: an
       * `aria-label` that did not contain the visible text would fail
       * `axe-core`'s `label-content-name-mismatch`, and anyone operating by
       * voice would be naming a control the app does not answer to.
       */
      clearDueDate: 'CLEAR DATE',
    },
    /**
     * The absences, each a fact rather than a prompt or an error.
     *
     * There is no `noDueDate` wording: a native date control takes no
     * placeholder and presents its own empty state, so the words would have
     * nowhere to be displayed — and AD-9 keeps displayed strings here, not
     * strings nothing displays. `record.noDueDate` still carries the em-dash
     * the record draws.
     */
    noTags: 'No tags',
    noSummary: 'No summary',
    noNotes: 'No notes',
    noProject: 'No project',
    notCompleted: 'Not completed',
    /**
     * The `ACTIONS` block — what can be *done* to the Task, below what it is
     * (`m6` at x=14 y=451, `d5` in the right column at y=420).
     *
     * Two controls of the three the frames draw: `DELETE` (Story 1.7) and
     * `SUGGEST AGAIN` (Story 8.1, FR-22). `COMPLETE` would be a second
     * completion control, which the record already owns, and stays absent.
     * The caption line the frames set beneath `COMPLETE` belongs to it and
     * is absent with it.
     */
    actions: {
      /** The block heading, in apparatus type like every other heading here. */
      heading: 'ACTIONS',
      /**
       * The control at rest, and the whole of its warning (FR-4, UX-DR18).
       *
       * One word, and the act's own word: it names what it does rather than
       * asking a question, and it names it in the apparatus voice because it is
       * the app offering a control, not the user's own sentence. Nothing here
       * is alarming and nothing is red — there is no destructive ink in this
       * design system and none was invented for this (UX-DR20).
       */
      delete: 'DELETE',
      /**
       * The same control, armed — the second press is the confirmation, and
       * there is no dialog anywhere in this world to put one in.
       *
       * The **word** carries the armed state, never a colour and never a change
       * of shape (UX-DR20), which is also what makes it audible: it is one
       * `button` throughout, so a screen reader announces the focused control's
       * new accessible name for free. The visible text *is* that name, as on
       * `CLEAR DATE` and the recovery panel's `BACK TO TODAY` — an `aria-label`
       * that did not contain it would fail `label-content-name-mismatch` and
       * would leave anyone operating by voice naming a control the app does not
       * answer to.
       */
      confirmDelete: 'CONFIRM DELETE',
      /**
       * The explicit, user-triggered re-proposal (Story 8.1, FR-22, AC 1, AC
       * 2, AC 5).
       *
       * One word pair in the same apparatus voice as `DELETE`: the app
       * offering a control, not asking a question. It carries no spoken
       * wording of its own — the visible text *is* the accessible name, the
       * same `label-content-name-mismatch` discipline `CLEAR DATE` and
       * `CONFIRM DELETE` already follow — and it has no armed second press:
       * disabled (via the native attribute) is its only other state, with
       * nothing to confirm once pressed.
       */
      suggestAgain: 'SUGGEST AGAIN',
    },
  },

  /**
   * The legend — a published key for every ink and mark the product uses,
   * closing every long surface (Story 3.3, DESIGN.md Components, UX-DR13).
   *
   * **Wording taken verbatim from `d6-archive.svg`'s "WHAT THE INKS MEAN"
   * module** — the one approved mockup frame that actually draws the legend
   * (found while building Story 3.4; Story 3.3 shipped before this frame was
   * read and used invented wording, corrected here). The terrain names
   * (`Open land`, `Thicket`, `Marsh`, `Course`, `Runnable`) are DESIGN.md's
   * own ink names (Components colour table), not a re-invention.
   *
   * One name per entry, read beside the reused mark itself (the ladder, the
   * chip, the numeral, the triangle) or a small ink swatch, so nothing here
   * is conveyed by colour alone (UX-DR20, SC 1.4.1). Archive blue (Marsh) is
   * named even though the Archive destination does not exist until Story
   * 3.4 — the legend states a fact about the system's ink vocabulary, not
   * about what the current surface happens to show.
   */
  legend: {
    /** Names the whole block for assistive technology. */
    heading: 'WHAT THE INKS MEAN',
    entries: {
      openLand: 'Open land — due inside this week',
      thicket: 'Thicket — past due and not completed',
      marsh: 'Marsh — archived, or an engine not in use',
      course: 'Course — proposed by an engine, not yours yet',
      runnable: 'Runnable — settled: nothing proposed, nothing wrong',
      barLadder: 'Bar ladder — high, medium, low, beside the word',
      punchedControl: 'Punched control — a part you accepted, in the record',
      struckControl: 'Struck control — a part you rejected, never re-proposed',
      startTriangle: 'Start triangle — this task still has a control open',
      ruleEngine: 'R, Rule Engine — which engine proposed it, named not coloured',
    },
  },

  /**
   * Calendar words for the header date, handed to the pure formatter in
   * `core/localdate.ts` — Monday first, January first.
   */
  dates: {
    weekdays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    months: [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ],
  } satisfies DateNames,

  /**
   * The same calendar words, sentence-cased, for the one place dates are set in
   * body type: Task detail's `Fri 20 Nov 2026` (`m6`, `d5`).
   *
   * A second set rather than a `toLowerCase()` at the call site, for the reason
   * `dates` exists at all — `core/localdate.ts` is handed its calendar words
   * and knows no casing rule for any language (AD-9, AD-1). A component that
   * recased a label would be deciding how English works in a file that is
   * supposed to only lay it out.
   */
  datesProse: {
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    months: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
  } satisfies DateNames,
} as const;
