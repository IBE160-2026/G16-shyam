import { useEffect, useRef } from 'react';
import { formatRoute } from '../../app/router';
import { useCompleteTask, useLastReview, usePendingSuggestionIds, useUnCompleteTask } from '../../app/store';
import { formatFullDate, formatHeaderDate, localDateParts, type LocalDate } from '../../core/localdate';
import { isCompleted, isDueThisWeek, isPastDue } from '../../core/selectors';
import type { Task } from '../../core/task';
import type { TaskSuggestion } from '../../core/suggestion';
import { labels } from '../labels';
import { CoursePanel } from './CoursePanel';
import { PriorityLadder } from './PriorityLadder';

/**
 * One Task, at the 46 px anatomy UX-DR6 draws: checkbox · sentence in Archivo ·
 * tag patch · priority ladder with its word · due pill, and the start triangle
 * slot at the right edge.
 *
 * **Both of the record's parts now act.** Tapping the sentence opens Task
 * detail (Story 1.4); ticking the checkbox completes the Task in place and
 * unticking it takes that back (Story 1.6). The glyph was drawn and dead for
 * four stories on a stated condition — AD-17 asks for native focusable
 * controls, and a native `input type="checkbox"` that does nothing is worse
 * than a drawn one, because it is announced, tabbed to, and lies about being
 * operable. It is a real `input` now that there is something for it to do.
 * Nothing in the reasoning below had to be reversed to get there, only
 * completed.
 *
 * **The link covers the row from inside it, rather than being the row.**
 * EXPERIENCE.md makes the full 46 px row the pointer target, which is what
 * satisfies SC 2.5.8 and the `target-size` rule `axe-core` begins applying the
 * moment a control exists. Three shapes could deliver that, and two of them are
 * wrong here:
 *
 * - Wrapping the whole record in an anchor would put the checkbox *inside* a
 *   link — invalid HTML, and exactly the split Story 1.4 refused to foreclose.
 * - Putting the anchor around the sentence and stretching a pseudo-element over
 *   the row would be clickable everywhere but would still *measure* 13 px:
 *   `axe-core` reads an element's own client rects, and a pseudo-element does
 *   not extend them. AD-17 asks for targets that are 24 px, not for targets
 *   that pass by claiming the spacing exception — which it explicitly denies to
 *   rows stacked against each other.
 *
 * So the anchor is an empty overlay the size of the row, named by the sentence
 * through `aria-labelledby`. The target is the full 46 px, the name is exactly
 * the user's own words, the checkbox is not inside it, and neither is the due
 * pill — so a date is still read as a date and not as part of a link's name.
 * The checkbox sits above this overlay and outside it, which is what keeps the
 * overlay from swallowing a tap meant for the box.
 *
 * The row's height is unchanged at 46 px: the overlay is out of flow, and the
 * focus ring is an `outline`, which paints outside the box without resizing it.
 *
 * **The start triangle and the course panel are Epic 2's** (AD-7, Story 2.1).
 * The triangle marks a Task with a control still open; the panel is where
 * those controls live. Both are absent until a Suggestion exists on the Task,
 * which is also the one way either of them is ever purple.
 */

/**
 * The 12 px checkbox UX-DR6 draws, with a 24 px target over it (FR-5, AD-17).
 *
 * **The drawing and the control are two elements, deliberately.** AD-17
 * measures a control's own box and denies the spacing exception to rows stacked
 * against each other, so the `input` itself has to be at least 24x24 — while
 * UX-DR6 draws a 12 px box inside a 46 px pitch. So the 12 px box stays in flow
 * at the size it is drawn, and the `input` is positioned over it with
 * `appearance-none`: it draws nothing, receives the pointer, and carries the
 * state. The visible box and its tick are `aria-hidden`, driven by the same
 * `completedAt` the input reflects, which is how the tick stays a
 * token-coloured mark instead of a hex-literal background image the hex scanner
 * could not see.
 *
 * **The 24 px box is anchored inside the row, not centred on the glyph.**
 * Centring it would hang 6 px into the record above and let one row's checkbox
 * cover its neighbour's open overlay. Anchored, it spans the row's own top
 * 24 px and stops 4 px short of the sentence, so it never covers a word and
 * never reaches a neighbour. It leans 6 px into the page gutter, which is
 * 14 px wide and has nothing in it.
 *
 * It is the last child so it paints above the drawn box: the focus ring is an
 * `outline` on the input, and an opaque 12 px box over it would clip the ring.
 */
function CompletionCheckbox({ task }: { task: Task }) {
  const completeTask = useCompleteTask();
  const unCompleteTask = useUnCompleteTask();
  // The predicate that owns the question, not `task.completedAt !== null`
  // spelled a second time here (AD-9): "completed" means one thing in this
  // product, and `core/selectors.ts` is where it means it.
  const completed = isCompleted(task);

  return (
    <span
      data-slot="checkbox"
      data-checked={String(completed)}
      className="relative mt-[1px] h-[12px] w-[12px] shrink-0 border border-ink-secondary bg-surface"
    >
      {completed ? (
        // The tick `d6-archive.svg` draws: `ink`, square cap, inside the 12 px
        // box. Offset by the border's 1 px so the path's coordinate space is
        // the drawn box and not the 10 px of padding inside it.
        <svg
          data-slot="checkbox-tick"
          aria-hidden="true"
          viewBox="0 0 12 12"
          className="absolute left-[-1px] top-[-1px] h-[12px] w-[12px] text-ink"
        >
          <path
            d="M2.6 6 l2.64 2.88 l5.28 -5.76"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="square"
          />
        </svg>
      ) : null}

      <input
        data-slot="complete"
        type="checkbox"
        // Controlled, both halves. React warns on a `checked` without an
        // `onChange`, and console silence is asserted on the built artifact —
        // so the warning would fail the gate rather than merely be ignored.
        checked={completed}
        // The event's own `checked`, not `!completed`: the input reports what it
        // became, which is the one reading that cannot be a render behind.
        onChange={(event) => {
          if (event.target.checked) completeTask(task.id);
          else unCompleteTask(task.id);
        }}
        aria-label={labels.record.completed}
        className="absolute left-[-7px] top-[-4px] h-[24px] w-[24px] cursor-pointer appearance-none outline-offset-[-2px] outline-ink focus-visible:outline-2"
      />
    </span>
  );
}

/**
 * Everything the pill and the dash share: apparatus type and the same slot.
 *
 * The ink is deliberately *not* here. `d1` draws a dated pill's text in `ink`
 * and the em-dash in `ink-secondary`: a date is something the user set, and the
 * dash is the absence of one, so they are not the same weight. Sharing a single
 * ink here once rendered every date at secondary strength.
 */
const DUE_SLOT =
  'shrink-0 px-[5px] py-[1px] font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min tabular-nums';

/**
 * The due pill — all four of UX-DR12's treatments, as of Story 3.1.
 *
 * A date gets one of three inks, decided entirely by the two window
 * predicates in `core/selectors.ts` (AD-9) — never recomputed here:
 *
 * - **`attention`** (olive, `surface` text): the Task is in `isPastDue`.
 * - **`due-week`** (yellow, `ink` text): not past due, and in
 *   `isDueThisWeek`.
 * - **the outlined treatment** (`surface` fill, one `rule` hairline, `ink`
 *   text): neither — a date later than this week.
 *
 * **`attention` takes precedence over `due-week`** when a Task is both past
 * due and inside the current week (a Task due last Monday, read on
 * Wednesday of the same week) — Boundaries' tie-break, called out here since
 * no planning document states it: Need Attention is the more urgent state,
 * and the pill is one visual that can carry only one ink, even though the
 * Task still appears in *both* bands (membership stays independent;
 * `Today.tsx` renders it in both lists).
 *
 * No date gets an **em-dash and no rect at all**, right where the pill would
 * have been, so a column of records keeps its rhythm whether the dates are
 * there or not.
 *
 * The date is formatted with `core/localdate.ts`'s `formatHeaderDate` for an
 * in-year date — `MON 16 NOV`, the pill's one format since Story 1.3 — and
 * with `formatFullDate` the moment `dueDate`'s year differs from `today`'s
 * (AC 11): `FRI 20 NOV 2027`. The comparison is `localDateParts`, read off
 * both dates, never a clock inside this component or inside `core/`
 * (AD-1, AD-2). `formatHeaderDate` itself is unchanged — the mobile header
 * shares it and still carries no year.
 */
function DuePill({ task, today }: { task: Task; today: LocalDate }) {
  const { dueDate } = task;
  if (dueDate === null) {
    // An absence is a fact, never an error and never a prompt (UX-DR21). The
    // frame is explicit about how it is drawn — an em-dash, no pill — and
    // UX-DR12 is equally explicit that it is still named: the glyph is
    // decorative and the word is the accessible content, the same mark-plus-word
    // split `PriorityLadder` and the checkbox glyph already use. Neither span
    // is a control: the sentence link is the record's one focusable element,
    // and the pill is not nested inside it (AD-17).
    return (
      <span data-slot="due-pill" data-due="none" className={`${DUE_SLOT} text-ink-secondary`}>
        <span aria-hidden="true">{labels.record.noDueDate}</span>
        <span className="sr-only">{labels.record.noDueDateSpoken}</span>
      </span>
    );
  }

  const due = isPastDue(task, today) ? 'attention' : isDueThisWeek(task, today) ? 'due-week' : 'date';

  const dueParts = localDateParts(dueDate);
  const todayParts = localDateParts(today);
  const carriesYear = dueParts !== null && todayParts !== null && dueParts.year !== todayParts.year;
  const text = carriesYear
    ? formatFullDate(dueDate, labels.dates)
    : formatHeaderDate(dueDate, labels.dates);

  const inkClass =
    due === 'attention'
      ? 'bg-attention text-surface'
      : due === 'due-week'
        ? 'bg-due-week text-ink'
        : 'border border-rule bg-surface text-ink';

  return (
    <span data-slot="due-pill" data-due={due} className={`${DUE_SLOT} ${inkClass}`}>
      {text}
    </span>
  );
}

/**
 * Whether any of a Suggestion's three controls still needs the user's review
 * (FR-10, AD-7) — the first of the start triangle's two sources.
 */
function hasOpenControl(suggestion: TaskSuggestion): boolean {
  return (
    suggestion.tags.state === 'open' ||
    suggestion.priority.state === 'open' ||
    suggestion.summary.state === 'open'
  );
}

/**
 * The start triangle's whole question: is this Task "being set" (AD-7) —
 * either a Suggestion request is in flight, or one has arrived and still has
 * an open control. Never one source alone: a Task can carry either, and
 * Epic 6 is where the first one starts being true.
 */
function hasActiveCourse(task: Task, pending: ReadonlySet<string>): boolean {
  return pending.has(task.id) || (task.suggestion !== null && hasOpenControl(task.suggestion));
}

/**
 * The outlined equilateral triangle that marks an open course (DESIGN.md
 * Shapes) — orienteering's start marker, drawn only while `hasOpenControl` is
 * true. Decorative: the fact itself is carried by the course panel it sits
 * beside, which is never rendered without a word naming every state it holds.
 */
export function StartTriangle() {
  return (
    <svg aria-hidden="true" viewBox="0 0 11 10" className="h-[10px] w-[11px] text-proposed">
      <polygon points="0,0 11,5 0,10" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export interface RecordProps {
  task: Task;
  /** The reference date every window predicate and the due pill's year rule read (AD-2). */
  today: LocalDate;
  /**
   * Which list on `Today` rendered this instance (AD-9's membership is not a
   * partition): "Due this week" and "Need Attention" are independent
   * predicates, so a single Task can render **two** `Record`s at once, one
   * per list. Folded into `sentenceId` below so those two instances never
   * share one DOM id — without it, both pills would target the same
   * `aria-labelledby` id and one of the two overlays would resolve to no
   * accessible name at all.
   *
   * Widened to `string` (Story 3.2): `Today.tsx`'s four callers above are
   * unaffected — they still pass one of those four literals — but
   * `Lists.tsx` supplies its own distinct values (the five fixed list ids
   * and each `tag:`-prefixed one) without this type needing to grow a case
   * every time a new list exists.
   */
  listContext: string;
}

export function Record({ task, today, listContext }: RecordProps) {
  // The sentence's id, so the overlay can borrow it as its accessible name.
  // Derived from the Task's own id, which is unique per document by
  // construction — no counter, and no second render producing a different one
  // *within the same list*. `listContext` is the discriminator for the one
  // case a Task renders twice at once (the Due-this-week/Need-Attention
  // overlap) — see `listContext`'s own doc comment above.
  //
  // Both halves percent-encoded, because `aria-labelledby` is a
  // **space-separated token list**: `validateTask` admits any non-empty
  // string as an id, so a stored id containing a space would split into two
  // tokens, neither of which resolves, and the link would lose its
  // accessible name entirely. `listContext` needs the same treatment since
  // Story 3.2 widened it to `string` — a Tag-derived list carries
  // `tag:${tagName}` for arbitrary free-text Tags, and a Tag containing
  // whitespace (`"school work"`) would otherwise split the id the same way.
  // Encoding also leaves the attribute free of the characters a CSS id
  // selector would have to escape.
  const sentenceId = `sentence-${encodeURIComponent(listContext)}-${encodeURIComponent(task.id)}`;

  // A completed record keeps its place in the list for the whole retention
  // window (AC 4), so Epic 1 has to draw a state no approved Today frame does.
  // `d6-archive.svg` is the one frame that draws a completed record, and UX-DR2
  // has Archive reuse this component — so its treatment is the treatment,
  // decided 2026-11-28: the tick, **and** the sentence at secondary strength
  // with a line through it. Two renderings of one state, never the ink alone
  // (UX-DR20), and the tick is the first of them.
  const completed = isCompleted(task);
  const pendingSuggestionIds = usePendingSuggestionIds();

  // Story 2.4: `lastReview` keeps both the triangle and the panel showing for
  // as long as it still names this Task, even with every control resolved —
  // which is exactly the case of punching (or editing) the *last* open
  // control. Computed once, above both: the triangle is the course panel's
  // own decorative marker (Record.tsx's doc comment on `StartTriangle`), so
  // the two must agree on whether a course is still open here or the
  // triangle would vanish in the same instant Undo appears.
  const lastReview = useLastReview();
  const isUndoableHere = lastReview !== null && lastReview.taskId === task.id;
  const triangleOpen = hasActiveCourse(task, pendingSuggestionIds) || isUndoableHere;

  // Story 2.3, AC 6: the panel unmounts the instant the last control
  // resolves, and focus returns to the record's own focusable element — the
  // sentence overlay — on that transition. `hasOpen` is the mount condition
  // below and the thing a `true -> false` edge is detected on; the previous
  // value lives in a ref rather than state because recording it is not
  // itself something this component needs to re-render for.
  //
  // Story 2.4 adds `isUndoableHere`: without it, the panel would unmount in
  // the same instant Undo is meant to appear and take focus, directly
  // contradicting AC 2 (Design Notes). Once something else clears the slot
  // with no control left open, this reads `false` again and AC 6's own
  // unmount-and-return-focus fires — one action later than before, in that
  // one case, and otherwise unchanged.
  const hasOpen = task.suggestion !== null && (hasOpenControl(task.suggestion) || isUndoableHere);
  const sentenceOverlayRef = useRef<HTMLAnchorElement>(null);
  const previousHasOpenRef = useRef(hasOpen);

  useEffect(() => {
    if (previousHasOpenRef.current && !hasOpen) {
      sentenceOverlayRef.current?.focus();
    }
    previousHasOpenRef.current = hasOpen;
  }, [hasOpen]);

  return (
    <li
      // The row stacks above the course panel on the phone and sits beside it
      // at 1280 px (AC 8, DESIGN.md Components), so the row's own box below is
      // what the overlay anchors against — this element only arranges the two
      // and carries the one hairline `rule` separator, never a card edge.
      className="flex flex-col border-b border-rule xl:flex-row"
    >
      <div
        data-record={task.id}
        // 46 px on the phone, and 46 px on the desktop too in this story: the
        // dense 24 px table row and the two-column mosaic arrive with the bands
        // in Epic 3. `data-record` lives on this box rather than the `<li>`
        // above, so every caller measuring "the record" still measures exactly
        // the 46 px row and not the row plus whatever the course panel adds
        // beneath or beside it.
        //
        // `relative` is what the overlay anchor below is positioned against: it
        // makes the whole row the pointer target without the row itself becoming
        // the link. Absolute positioning takes the overlay out of flow, so the
        // 46 px is unchanged by it.
        // `shrink-0` on mobile, not `flex-1`: the outer `<li>` is `flex-col`
        // there, so `flex-1`'s `flex-basis: 0` would override this `height`
        // as the main-axis sizing hint and the row would collapse below
        // 46 px. At `xl:` the outer `<li>` is `flex-row`, where height is the
        // cross axis and `flex-1` only grows the row horizontally to fill
        // what the course panel's fixed width leaves — safe there.
        className="relative flex h-record-height-mobile shrink-0 items-start gap-group-gap-min pt-[2px] xl:flex-1"
      >
        {/*
          The row-sized target that opens Task detail, named by the sentence.
          First in source order so it is also first in tab order: a reader reaches
          the Task before its parts, which is the order the row is read in.
        */}
        <a
          ref={sentenceOverlayRef}
          data-slot="open"
          href={formatRoute({ kind: 'task', id: task.id })}
          aria-labelledby={sentenceId}
          className="absolute inset-0 outline-offset-[-2px] outline-ink focus-visible:outline-2"
        />

        <CompletionCheckbox task={task} />

        <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
          {/*
            The sentence, in Archivo — the user's own words, so body type and
            terrain ink. Truncated rather than wrapped: the record is a fixed
            46 px pitch, and a second line would either break the pitch or
            overflow it. Truncating costs the reader nothing now that the whole
            sentence is one tap away: the overlay above is what opens Task detail,
            which renders the text in full and is where a long one is meant to be
            read.
          */}
          <p
            id={sentenceId}
            data-slot="sentence"
            data-completed={String(completed)}
            className={`truncate font-family-body font-body text-body leading-[13px] ${
              completed ? 'text-ink-secondary line-through' : 'text-ink'
            }`}
          >
            {task.text}
          </p>

          <div className="flex items-center gap-[8px]">
            {/*
              The tag patch area. With no Tags it names the absence in apparatus
              type rather than drawing an empty patch: a Task that earned no Tag
              is a valid outcome, never an empty state or a prompt (UX-DR21), and
              `attention-pale` is the patch ground for a Tag that exists. Tags
              are proposed in Epic 2 and added by hand in Story 1.5.
            */}
            {task.tags.length === 0 ? (
              <span
                data-slot="tag-patch"
                data-tags={task.tags.length}
                className="shrink-0 font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary"
              >
                {labels.record.noTag}
              </span>
            ) : (
              // A Tag renders as one `attention-pale` terrain-patch rectangle
              // naming its context, never colour alone (AC 6, DESIGN.md).
              // Multiple Tags join into the one rectangle, the same comma-join
              // Task detail already uses for its own Tags field, rather than
              // one patch per Tag — no drawn precedent shows more than one
              // (Design Notes).
              <span
                data-slot="tag-patch"
                data-tags={task.tags.length}
                // Tags are unvalidated free text (Task detail's unvalidated
                // comma-split field), so a long value — or several of them —
                // could otherwise push this row past 360 px and break the
                // no-horizontal-scroll invariant. `max-w` plus `truncate`
                // caps it at a share of the row the other apparatus slots
                // never need; `shrink-0` alone (as the "NO TAG" branch still
                // uses, since that text is short and fixed) is not enough
                // once the content itself is unbounded.
                className={`${DUE_SLOT} max-w-[120px] truncate bg-attention-pale text-ink`}
              >
                {/* Deduped for display only — a Task with a duplicate Tag
                    (reachable via Task detail's unvalidated comma-split
                    field) still stores the duplicate; only what is shown
                    here collapses to one occurrence per distinct Tag. */}
                {[...new Set(task.tags)].join(labels.taskDetail.tagSeparator)}
              </span>
            )}

            <PriorityLadder priority={task.priority} />

            <DuePill task={task} today={today} />
          </div>
        </div>

        {/*
          The start triangle slot. It reserves the right edge's width so the
          record does not reflow whether a control is open or not, and it is
          the one place on a record that is ever allowed to be purple — empty
          and absent otherwise, which is what keeps the surface's purple
          reservation total (DESIGN.md Shapes, AD-7).
        */}
        <span
          data-slot="start-triangle"
          data-open={String(triangleOpen)}
          aria-hidden="true"
          className="mt-[1px] h-[10px] w-[11px] shrink-0"
        >
          {triangleOpen ? <StartTriangle /> : null}
        </span>
      </div>

      {/*
        The course panel, mounted below the row on the phone and beside it at
        1280 px while any control is still open (AC 1, AC 8, Boundaries). Once
        every control has resolved — punched, edited or struck — the panel
        unmounts, which is what AC 6 asks for: the course leaves the record
        the moment it is no longer a course over anything.
      */}
      {hasOpen && task.suggestion !== null ? (
        <CoursePanel taskId={task.id} suggestion={task.suggestion} />
      ) : null}
    </li>
  );
}
