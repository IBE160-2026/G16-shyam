import type { LocalDate } from '../../core/localdate';
import { isArchived } from '../../core/selectors';
import type { Task } from '../../core/task';
import { Band } from '../components/Band';
import { Legend } from '../components/Legend';
import { Record } from '../components/Record';
import { labels } from '../labels';

/**
 * Archive — completed work past its retention window (Story 3.4, FR-16, AC 1,
 * AC 3, AC 7).
 *
 * **Archive status is computed on render, never stored** (AC 5): `tasks`
 * comes straight from `useTasks()` at the composition root, the same live,
 * uncached source `Today.tsx` and `Lists.tsx` already read, filtered here by
 * `isArchived` instead of its negation.
 *
 * **Restore is `Record`'s own checkbox, not a second control** (AC 4,
 * Boundaries). Unchecking a completed Task's checkbox already dispatches
 * `useUnCompleteTask`, which clears `completedAt` — the one domain act this
 * product calls "restore." Once cleared, the Task's `isArchived` predicate
 * answers `false` on the next render and it is gone from this list and back
 * in Today's and Lists' (AC 4): no separate store action, no second source of
 * truth for what "restored" means. `d6-archive.svg` draws a dedicated
 * `RESTORE` button beside the row; this reuses `Record` exactly as AC 7
 * requires instead of redrawing a second affordance for the same act.
 */
export interface ArchiveProps {
  /** Today, from the Clock port — the retention window is read against it (AD-2). */
  today: LocalDate;
  /** Every Task, from the live `useTasks()` store (AC 5) — never cached. */
  tasks: readonly Task[];
  /**
   * The configured retention window, in days (Story 8.2, FR-16, AD-7) —
   * passed down from `main.tsx`, never imported here as the fixed constant.
   */
  retentionDays: number;
}

export function Archive({ today, tasks, retentionDays }: ArchiveProps) {
  const archived = tasks.filter((task) => isArchived(task, today, retentionDays));

  return (
    <div data-slot="archive" className="mt-group-gap-min">
      <Band label={labels.archive.heading} count={archived.length} tint="archive" />
      <ul aria-label={labels.archive.heading}>
        {archived.map((task) => (
          <Record key={task.id} task={task} today={today} listContext="archive" />
        ))}
      </ul>
      <Legend />
    </div>
  );
}
