import { formatFullDate, type LocalDate } from '../../core/localdate';
import { isActiveHighPriority, isArchived, isDueThisWeek, isPastDue } from '../../core/selectors';
import type { Task } from '../../core/task';
import { useTasks } from '../../app/store';
import { Band } from '../components/Band';
import { Legend } from '../components/Legend';
import { Record } from '../components/Record';
import { FirstRun } from '../first-run/FirstRun';
import { labels } from '../labels';
import { Capture } from './Capture';

/**
 * Today — the default destination, and `m1`'s work area (UX-DR15).
 *
 * **Three Smart Lists, plus one unbanded remainder, all filtered by
 * predicates in `core/selectors.ts` (AD-9).** Story 3.1 adds `isDueThisWeek`,
 * `isPastDue` and `isHighPriority` and groups `listed` into Due this week,
 * Need Attention and High priority, each its own 22 px `Band` + `<ul>`
 * (FR-12, FR-13). The decision lives in the predicates and is merely
 * *applied* here: the lists this surface renders are a predicate's answer,
 * never a condition spelled inline where a second surface could spell it
 * differently.
 *
 * **The remainder is additive, not a replacement.** FR-2 (locked PRD)
 * requires the default view to include every non-archived Task, and no
 * Story 3.1 AC removes the flat list — only that the three Smart Lists are
 * added and populated. So every Task in `listed` that matches none of the
 * three predicates still renders, in the same unbanded `<ul>` this surface
 * has carried since Story 1.4, under the same `[data-today="list"]` hook
 * and `listLabel` aria-label `capture.spec.ts` already asserts. A Task can
 * appear in more than one Smart List at once (Due this week and Need
 * Attention are independent predicates, not a partition) but appears in the
 * remainder only when it is in none of them — it is never duplicated there.
 *
 * **Archive's own membership rule is unchanged.** Everything not archived,
 * which includes a completed Task for the whole retention window — Story
 * 1.6's rule, filtered once into `listed` before any Smart List predicate
 * runs.
 *
 * **First run is count-based, and counts what is listed.** An empty list
 * renders the first run surface whether the document is empty or holds nothing
 * but archived Tasks: the surface's own claim is about what is on file *here*,
 * and a bare list under a `15 ON FILE` meta line would be the worse of the two
 * readings. There is no persisted flag, so `schemaVersion` is not shaped around
 * one. The accepted consequence — deleting the last Task brings first run back,
 * which sits in tension with UX-DR22's claim that first run is the product's
 * only empty state — surfaces in Story 1.7, which owns deletion and is the
 * first story that can reach the condition.
 *
 * The two surfaces word the same idea differently: this one says
 * `REFERENCE DATE …` / `n ON FILE` where first run says `NOTHING ON FILE YET` /
 * `0 TASKS`. Both are followed as drawn. Unifying them is a `DESIGN.md`
 * question, not a code one.
 */

export interface TodayProps {
  /** Today, from the Clock port. The reference date every list is computed against (AD-2). */
  today: LocalDate;
  /**
   * The configured retention window, in days (Story 8.2, FR-16, AD-7) — read
   * from `todo.settings.v1` via `src/app/use-retention-days.ts` and passed
   * down from `main.tsx`, never imported here as the fixed constant.
   */
  retentionDays: number;
}

export function Today({ today, retentionDays }: TodayProps) {
  // What the list contains, decided by the predicate that owns the question and
  // handed the reference date and the window as arguments — `core` reads no
  // clock and no settings (AD-1, AD-7).
  const listed = useTasks().filter((task) => !isArchived(task, today, retentionDays));

  // `Capture` is rendered **once**, above the branch, and never inside either
  // arm of it. Both frames draw the field in the same place on both surfaces,
  // and rendering it twice — once here and once inside `FirstRun` — would make
  // the first capture swap the subtree under it: React would unmount the input
  // that had just been focused, the caret would land on `body`, and on a phone
  // the keyboard would close between the first Task and the second. One
  // element in one stable position is what keeps focus where the user left it.
  return (
    <section className="flex flex-1 flex-col">
      <Capture />

      {listed.length === 0 ? (
        <FirstRun />
      ) : (
        <TodayWorkArea today={today} tasks={listed} />
      )}
    </section>
  );
}

interface TodayWorkAreaProps {
  today: LocalDate;
  tasks: readonly Task[];
}

/**
 * One Smart List: a `Band`, then its own `<ul>` of Records — never an
 * empty-state message when `tasks` is empty (UX-DR22, AC 7): the `Band`
 * still renders, reading a count of `0`.
 */
function SmartList({
  today,
  name,
  label,
  tint,
  tasks,
}: {
  today: LocalDate;
  /** The list's own identity, for `[data-smart-list]` — independent of `tint`, which High priority shares with no one else at `'none'`. */
  name: 'due-this-week' | 'need-attention' | 'high-priority';
  label: string;
  tint: 'due-week' | 'attention' | 'none';
  tasks: readonly Task[];
}) {
  return (
    <div data-smart-list={name} className="mt-group-gap-min">
      <Band label={label} count={tasks.length} tint={tint} />
      <ul aria-label={label}>
        {tasks.map((task) => (
          <Record key={task.id} task={task} today={today} listContext={name} />
        ))}
      </ul>
    </div>
  );
}

/**
 * The populated half: the meta line, the three Smart Lists, then the
 * unbanded remainder.
 */
function TodayWorkArea({ today, tasks }: TodayWorkAreaProps) {
  // Three independent predicates, not a partition (Boundaries): a Task due
  // last Monday, read on Wednesday of the same week, is both past due and
  // inside the current week, so it appears in **both** Due this week and
  // Need Attention. The remainder below is what stays a partition — every
  // Task matching none of the three, counted once.
  //
  // High priority's own AC (epics.md AC 5) removes a Task from the list the
  // instant it is completed — but `isHighPriority` takes no date argument
  // and nothing else (Boundaries): it stays `task.priority === 'high'`, a
  // pure fact about the field, with no opinion about completion. So the
  // exclusion is composed in `core/selectors.ts`'s `isActiveHighPriority`
  // (AD-9) rather than inline here, which is what lets `Lists.tsx` share this
  // surface's exact definition instead of risking a second one that drifts.
  const dueThisWeek = tasks.filter((task) => isDueThisWeek(task, today));
  const needAttention = tasks.filter((task) => isPastDue(task, today));
  const highPriority = tasks.filter((task) => isActiveHighPriority(task));
  const remainder = tasks.filter(
    (task) => !isDueThisWeek(task, today) && !isPastDue(task, today) && !isActiveHighPriority(task),
  );

  return (
    <>
      {/*
        The meta line: what everything below was computed against, and how much
        of it there is. Apparatus type, both halves, because this is the app
        speaking about itself.
      */}
      <div className="mt-group-gap-max flex items-baseline justify-between gap-group-gap-min">
        <p
          data-today="reference-date"
          className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary tabular-nums"
        >
          {`${labels.today.referenceDate} ${formatFullDate(today, labels.dates)}`}
        </p>
        <p
          data-today="count"
          className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary tabular-nums"
        >
          {`${String(tasks.length)} ${labels.today.onFile}`}
        </p>
      </div>

      <SmartList
        today={today}
        name="due-this-week"
        label={labels.today.bands.dueThisWeek}
        tint="due-week"
        tasks={dueThisWeek}
      />
      <SmartList
        today={today}
        name="need-attention"
        label={labels.today.bands.needAttention}
        tint="attention"
        tasks={needAttention}
      />
      <SmartList
        today={today}
        name="high-priority"
        label={labels.today.bands.highPriority}
        tint="none"
        tasks={highPriority}
      />

      {/*
        The remainder: every Task in `listed` matching none of the three Smart
        Lists above, in the same unbanded `<ul>` this surface has carried
        since Story 1.4 — FR-2's guarantee kept, and the existing
        `[data-today="list"]` hook and `listLabel` aria-label unchanged
        (`capture.spec.ts`). A 1.2 px `rule-strong` opens the block, which is
        how this world bounds a block — no card, no box inside a box.
      */}
      <ul
        data-today="list"
        aria-label={labels.today.listLabel}
        className="mt-group-gap-min border-t-[1.2px] border-rule-strong"
      >
        {remainder.map((task) => (
          <Record key={task.id} task={task} today={today} listContext="remainder" />
        ))}
      </ul>

      <Legend />
    </>
  );
}
