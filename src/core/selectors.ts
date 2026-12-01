/**
 * Membership, and the week it is measured in (FR-2, FR-12, FR-23, AD-9).
 *
 * **Every list in this product is a predicate here, named for its condition.**
 * A label has no vote on membership (AD-9): changing what a list contains means
 * changing a function in this file. Story 1.4 adds `isCompleted` and
 * `isArchived`, the two FR-2 needs to decide what Today shows; Epic 3 adds the
 * Smart List and due-window predicates to the same file.
 *
 * The other half is the week definition, which two separate stories have to
 * agree on: where a week starts and where it ends.
 *
 * **The current week is Monday through Sunday inclusive, in the device's local
 * calendar.** Story 3.1's AC 2 requires that to be declared in exactly one
 * place and shared with FR-23's `next week`, which resolves to the Monday of
 * the following week — so `core/date-words.ts` composes these functions rather
 * than counting back to a Monday of its own. The two would otherwise be free to
 * disagree about Sunday, which is the day they disagree on in practice: every
 * other locale convention puts it at the other end of the week.
 *
 * Pure, like everything in `src/core/` (AD-1): the week is always the week
 * containing a date the caller supplies, never the week containing "now".
 */

import { DAYS_PER_WEEK, addDays, dayDiff, dayOfWeek, type LocalDate } from './localdate';
import type { Task } from './task';

/**
 * The number of days in a week, re-exported from the module that owns the
 * calendar.
 *
 * It is declared in `core/localdate.ts` because `dayOfWeek` needs it and this
 * module imports that one — declaring it here would either be a second `7` or a
 * cycle. Re-exported so a caller reading the week definition finds it in the
 * file the week definition lives in.
 */
export { DAYS_PER_WEEK };

/**
 * The index the week starts on, in `dayOfWeek`'s Monday-first numbering.
 *
 * Exported so a later predicate states the rule by naming it rather than by
 * spelling `0` again — and so the one place the convention could change is a
 * declaration rather than a scattering of literals.
 */
export const WEEK_START_DAY = 0;

/**
 * The Monday of the week containing `date`, or `null` when `date` is not a
 * `LocalDate`.
 *
 * `date` itself when `date` is a Monday, and six days back when it is a Sunday
 * — Sunday belongs to the week that *began*, not to the one about to.
 */
export function startOfWeek(date: LocalDate): LocalDate | null {
  const weekday = dayOfWeek(date);
  if (weekday === null) return null;
  return addDays(date, WEEK_START_DAY - weekday);
}

/**
 * The Sunday of the week containing `date`, or `null` when `date` is not a
 * `LocalDate`. Inclusive: it is a day *in* the week, not the boundary after it.
 */
export function endOfWeek(date: LocalDate): LocalDate | null {
  const start = startOfWeek(date);
  if (start === null) return null;
  return addDays(start, DAYS_PER_WEEK - 1);
}

/**
 * Whether `task` is completed (FR-5, AD-7).
 *
 * **Derived, never stored.** The Task persists `completedAt` and nothing else:
 * there is no `completed` boolean anywhere in the document, because a stored
 * flag is a second source of truth free to disagree with the date it came from.
 * This is that rule written once, so "completed" cannot come to mean two
 * slightly different things on two surfaces.
 *
 * **Its first behavioural reader is Story 1.6**, which completes and
 * un-completes a Task; Epic 3's Archive is the second. It is here now because
 * `isArchived` below is defined in terms of it and AC 1 needs both. A surface
 * that renders the completion *date* — Task detail — reads `completedAt`
 * directly rather than calling this, because it needs the value and not the
 * boolean, and narrowing `LocalDate | null` is what makes the date safe to
 * pass on.
 */
export function isCompleted(task: Task): boolean {
  return task.completedAt !== null;
}

/**
 * Whether `task` has left the ordinary lists for the Archive (FR-2, FR-16,
 * AD-7).
 *
 * Completed, and completed **more than** `retentionDays` ago measured against
 * `today`. Strictly greater: a Task completed exactly `retentionDays` ago is
 * still listed, and archives the following day. That boundary is the one thing
 * about this predicate worth testing twice.
 *
 * Computed on every render and stored nowhere — there is no `archived` flag and
 * no sweep that writes one, which is what keeps Archive honest in a tab left
 * open across midnight: the reference date moves and the answer moves with it.
 *
 * `today` is an argument because `core` reads no clock (AD-1, AD-2), and
 * `retentionDays` is an argument because Epic 3 makes the window configurable
 * and Epic 8 puts it in Settings — both supply it from the settings document
 * where Epic 1 supplies `DEFAULT_RETENTION_DAYS`, and this function does not
 * change when they do.
 *
 * An unreadable date reads as **not archived**: a Task whose stored
 * `completedAt` cannot be parsed stays visible rather than vanishing from every
 * list at once, which is the failure a user could neither see nor explain.
 */
export function isArchived(task: Task, today: LocalDate, retentionDays: number): boolean {
  if (task.completedAt === null) return false;
  const age = dayDiff(today, task.completedAt);
  if (age === null) return false;
  return age > retentionDays;
}

/**
 * Whether `task` is due, and not completed, inside the current week (FR-12,
 * Story 3.1 AC 1–2).
 *
 * "Current week" is `startOfWeek`/`endOfWeek`'s own Monday-through-Sunday
 * definition, applied to `today` — never a second count of days computed
 * here. A due date on the boundary Sunday is inside the window; one on the
 * following Monday is not, which is the one assertion this predicate exists
 * for.
 *
 * Completed excludes membership (AC 4): a Task that is done is no longer
 * something "due", whatever the date on it says. An unreadable `dueDate` or
 * `today` reads as **not** in the window, mirroring `isArchived`'s
 * `age === null` handling — a date this module cannot read is not a date it
 * can place inside a week.
 */
export function isDueThisWeek(task: Task, today: LocalDate): boolean {
  if (task.dueDate === null) return false;
  if (isCompleted(task)) return false;
  const start = startOfWeek(today);
  const end = endOfWeek(today);
  if (start === null || end === null) return false;
  // `dayDiff(from, to)` is `from - to`, i.e. how many days `to` is before
  // `from`. `dueDate` is inside [start, end] exactly when it is no earlier
  // than `start` and no later than `end`.
  const sinceStart = dayDiff(task.dueDate, start);
  const sinceEnd = dayDiff(end, task.dueDate);
  if (sinceStart === null || sinceEnd === null) return false;
  return sinceStart >= 0 && sinceEnd >= 0;
}

/**
 * Whether `task` has a due date in the past, and is not completed (FR-12,
 * Story 3.1 AC 3–4) — "Need Attention".
 *
 * Strictly before `today`: a Task due today is not yet past due. Completed
 * and no-due-date Tasks are excluded (AC 4), and an unreadable date reads as
 * **not** past due, the same "stay visible rather than vanish" reading
 * `isArchived` gives an unreadable `completedAt`.
 */
export function isPastDue(task: Task, today: LocalDate): boolean {
  if (task.dueDate === null) return false;
  if (isCompleted(task)) return false;
  const age = dayDiff(today, task.dueDate);
  if (age === null) return false;
  return age > 0;
}

/**
 * Whether `task` is Priority `high` (FR-13, Story 3.1 AC 5) — "High
 * priority".
 *
 * No date argument, by design (Boundaries): Priority is a field on the
 * Task itself, set directly or through a punched/edited control, and
 * membership updates the instant that field changes — there is nothing
 * about "today" for this one to depend on.
 *
 * **It answers nothing about completion either, on purpose.** AC 5 also
 * removes a Task from the High priority *list* the instant it is
 * completed — but that is a fact about what a Smart List shows, decided
 * where the list is built (`Today.tsx`), not a second thing this predicate
 * is responsible for. Keeping it exactly `task.priority === 'high'` is what
 * lets a caller that only cares about the field — Task detail's ladder,
 * for instance — ask this question without also asking a completion one.
 */
export function isHighPriority(task: Task): boolean {
  return task.priority === 'high';
}

/**
 * `isHighPriority`, with Story 3.1's completion exclusion folded in (FR-13,
 * Story 3.1 AC 5, Story 3.2) — the composition `Today.tsx`'s High priority
 * Smart List already applies, extracted so `Lists.tsx` reads the same answer
 * rather than a second copy of the same two-predicate `&&` (AD-9).
 *
 * `isHighPriority` itself is unchanged and untouched (Boundaries): this wraps
 * it rather than editing what it answers.
 */
export function isActiveHighPriority(task: Task): boolean {
  return isHighPriority(task) && !isCompleted(task);
}

/**
 * Whether `task` carries no Tags at all (FR-14) — "Untagged"'s whole
 * membership rule.
 *
 * Exactly `task.tags.length === 0`. No date argument and no completion
 * check: Untagged is a fact about the field, the same unadorned shape
 * `isHighPriority` takes for Priority.
 */
export function isUntagged(task: Task): boolean {
  return task.tags.length === 0;
}

/**
 * Whether `task` carries `tag`, exact-string and case-sensitive (FR-14).
 *
 * No normalization, no trimming, no case-folding: `tag` is compared exactly
 * as `core/task.ts`'s `readTags` stores it, which is the existing convention
 * this predicate is not the place to depart from (Boundaries).
 */
export function hasTag(task: Task, tag: string): boolean {
  return task.tags.includes(tag);
}

/**
 * Every distinct Tag carried by at least one of `tasks`, sorted for a stable
 * render and test order (FR-14, Story 3.2 AC 1–2).
 *
 * A derived enumeration, not a membership predicate itself (Boundaries): the
 * caller decides which Tasks are eligible — `Lists.tsx` passes the same
 * non-archived `listed` array `Today.tsx` already filters — and this only
 * names what is left after that filter runs. Exact-string, case-sensitive,
 * same as `hasTag`: no two differently-cased spellings of a Tag are folded
 * into one entry here.
 */
export function tagsInUse(tasks: readonly Task[]): readonly string[] {
  const tags = new Set<string>();
  for (const task of tasks) {
    for (const tag of task.tags) {
      // `readTags` validates "is a string", not "is non-empty" — an empty
      // string is skipped rather than added, so a corrupted or hand-edited
      // document carrying `tags: ['']` cannot surface an unlabeled list row
      // with id `tag:`.
      if (tag === '') continue;
      tags.add(tag);
    }
  }
  return [...tags].sort();
}
