import { formatRoute } from '../../app/router';
import type { LocalDate } from '../../core/localdate';
import {
  hasTag,
  isActiveHighPriority,
  isArchived,
  isDueThisWeek,
  isPastDue,
  isUntagged,
  tagsInUse,
} from '../../core/selectors';
import type { Task } from '../../core/task';
import { Band, type BandProps } from '../components/Band';
import { Legend } from '../components/Legend';
import { Record } from '../components/Record';
import { labels } from '../labels';

/**
 * Lists — the destination enumerating every list the product derives from a
 * Task's Tags, and the one place that opens any of them (Story 3.2, FR-14,
 * AC 1–5).
 *
 * **One component, two modes, branching on whether `listId` resolves.** Both
 * the index and a detail view need the same five-fixed-lists-plus-every-Tag
 * descriptor computation — membership, label, tint, count — and splitting
 * that computation across two files risks the two disagreeing about what a
 * list even is (Design Notes). `listId === null`, or a `listId` naming
 * nothing this render computed, renders the index; anything else renders that
 * one descriptor's `Band` plus its `Record`s.
 *
 * **Reserved ids.** `due-this-week`, `need-attention`, `high-priority`,
 * `all` and `untagged` are the five fixed, un-prefixed ids (Boundaries).
 * Every Tag-derived list carries a `tag:` prefix, so a Tag literally named
 * `all` or `untagged` (Tags are unvalidated free text) can never collide with
 * the fixed list of the same name — its id is `tag:all` or `tag:untagged`,
 * routed and rendered distinctly.
 *
 * **Live, like `Today.tsx`.** `tasks` comes straight from `useTasks()` at the
 * composition root and is recomputed on every render — no caching — so a
 * newly-accepted Tag's list, or a Task's new membership in one, appears with
 * no reload (AC 3).
 */

/** One list this surface can render: its reserved id, its own words, its band tint, and its live members. */
interface ListDescriptor {
  readonly id: string;
  readonly label: string;
  readonly tint: BandProps['tint'];
  readonly tasks: readonly Task[];
}

/**
 * The five fixed lists plus one per Tag in use, in that order (AC 4): the
 * three Smart Lists first — the same order and tints `Today.tsx` draws them
 * in — then every Tag, sorted (`tagsInUse`'s own stable order), then All
 * tasks and Untagged last.
 *
 * Every list this story adds renders with `tint="none"` (Boundaries): only
 * the three existing Smart Lists keep their `due-week`/`attention` tints.
 */
function buildDescriptors(today: LocalDate, listed: readonly Task[]): readonly ListDescriptor[] {
  const dueThisWeek = listed.filter((task) => isDueThisWeek(task, today));
  const needAttention = listed.filter((task) => isPastDue(task, today));
  const highPriority = listed.filter((task) => isActiveHighPriority(task));
  const untagged = listed.filter((task) => isUntagged(task));

  const smartLists: readonly ListDescriptor[] = [
    {
      id: 'due-this-week',
      label: labels.today.bands.dueThisWeek,
      tint: 'due-week',
      tasks: dueThisWeek,
    },
    {
      id: 'need-attention',
      label: labels.today.bands.needAttention,
      tint: 'attention',
      tasks: needAttention,
    },
    {
      id: 'high-priority',
      label: labels.today.bands.highPriority,
      tint: 'none',
      tasks: highPriority,
    },
  ];

  const tagLists: readonly ListDescriptor[] = tagsInUse(listed).map((tag) => ({
    id: `tag:${tag}`,
    label: tag,
    tint: 'none',
    tasks: listed.filter((task) => hasTag(task, tag)),
  }));

  const trailing: readonly ListDescriptor[] = [
    // "All tasks" is the unfiltered `listed` array itself, needing no new
    // predicate (Boundaries) — every non-archived Task, including a
    // completed-but-unarchived one.
    { id: 'all', label: labels.lists.allTasks, tint: 'none', tasks: listed },
    { id: 'untagged', label: labels.lists.untagged, tint: 'none', tasks: untagged },
  ];

  return [...smartLists, ...tagLists, ...trailing];
}

export interface ListsProps {
  /** Today, from the Clock port — every window predicate reads it (AD-2). */
  today: LocalDate;
  /** Every Task, from the live `useTasks()` store (AC 3) — never cached. */
  tasks: readonly Task[];
  /** `null` for the index; a list's own id for its detail view (`src/app/router.ts`). */
  listId: string | null;
  /**
   * The configured retention window, in days (Story 8.2, FR-16, AD-7) —
   * passed down from `main.tsx`, never imported here as the fixed constant.
   */
  retentionDays: number;
}

export function Lists({ today, tasks, listId, retentionDays }: ListsProps) {
  // The same non-archived filter `Today.tsx` applies, for the same reason
  // (FR-2): Archive decides what every list contains, decided once here
  // rather than inside each descriptor.
  const listed = tasks.filter((task) => !isArchived(task, today, retentionDays));
  const descriptors = buildDescriptors(today, listed);
  const resolved = listId === null ? null : descriptors.find((descriptor) => descriptor.id === listId) ?? null;

  // An unresolvable id — an unknown fixed id, or a `tag:` id naming a Tag no
  // longer in use — renders the index rather than Today or a rewritten
  // address (Boundaries): the same "fall back to the nearest sensible
  // default" rule `router.ts` already states, scoped to this destination.
  return (
    <>
      {resolved === null ? (
        <ListsIndex descriptors={descriptors} />
      ) : (
        <ListDetail today={today} descriptor={resolved} />
      )}
      <Legend />
    </>
  );
}

/**
 * Every list, as one clickable `Band` row each (AC 4). No Back control here
 * (Boundaries) — hash history already provides it.
 */
function ListsIndex({ descriptors }: { descriptors: readonly ListDescriptor[] }) {
  return (
    <ul data-lists="index" aria-label={labels.shell.lists.title} className="mt-group-gap-min">
      {descriptors.map((descriptor) => (
        <li key={descriptor.id}>
          <a
            href={formatRoute({ kind: 'list', id: descriptor.id })}
            data-list-row={descriptor.id}
            // `Band` draws at 22 px (DESIGN.md), 2 px under AD-17's 24 px
            // pointer-target floor — `min-h` widens the link's own box to the
            // floor without growing what is drawn, the same gap
            // `CompletionCheckbox`'s positioned `input` closes for the 12 px
            // checkbox glyph.
            className="block min-h-[24px] outline-offset-[-2px] outline-ink focus-visible:outline-2"
          >
            <Band label={descriptor.label} count={descriptor.tasks.length} tint={descriptor.tint} />
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * One opened list: its own `Band`, then its `Record`s — the same rendering
 * shape `Today.tsx`'s `SmartList` already established, but local to this
 * file since that one's `name` union is closed to the three Smart Lists
 * (Code Map).
 */
function ListDetail({ today, descriptor }: { today: LocalDate; descriptor: ListDescriptor }) {
  return (
    <div data-list={descriptor.id} className="mt-group-gap-min">
      <Band label={descriptor.label} count={descriptor.tasks.length} tint={descriptor.tint} />
      <ul aria-label={descriptor.label}>
        {descriptor.tasks.map((task) => (
          <Record key={task.id} task={task} today={today} listContext={descriptor.id} />
        ))}
      </ul>
    </div>
  );
}
