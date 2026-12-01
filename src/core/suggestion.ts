/**
 * The shared Suggestion shape both engines produce and the store persists
 * (FR-6, FR-7, AD-3, AD-7).
 *
 * `Suggestion` is what an engine hands back: a value for each of the three
 * reviewable parts, plus which engine produced it. `TaskSuggestion` is what
 * gets attached to a Task — the same three values, each paired with its own
 * review state, so a control's proposed value and its `open`/`punched`/
 * `struck` state travel together and cannot drift out of sync.
 *
 * Pure types and predicates only (AD-1): nothing here reads a clock or does
 * I/O.
 */

import type { Priority } from './task';

/** The four and only four Tags the Rule Engine may propose (FR-7). */
export type Tag = 'school' | 'group' | 'work' | 'personal';

/** `Tag`'s values, in the table order FR-7 fixes — proposed order follows it. */
export const TAGS: readonly Tag[] = ['school', 'group', 'work', 'personal'];

/** Whether `value` is one of the four Tags. */
export function isTag(value: unknown): value is Tag {
  return typeof value === 'string' && (TAGS as readonly string[]).includes(value);
}

/** Where one control of a Suggestion stands, per-control (FR-10, AD-7). */
export type ControlState = 'open' | 'punched' | 'struck';

/** Whether `value` is one of the three control states. */
export function isControlState(value: unknown): value is ControlState {
  return value === 'open' || value === 'punched' || value === 'struck';
}

/** Which Suggestion Engine produced a Suggestion (FR-11). */
export type Engine = 'rule' | 'model';

/** Whether `value` is one of the two engines. */
export function isEngine(value: unknown): value is Engine {
  return value === 'rule' || value === 'model';
}

/**
 * Whether a Model Engine call is allowed right now (Story 6.2, AD-3).
 *
 * The single pure gate both of this story's two inputs feed: a stored
 * Anthropic API Key, and the user's own Cloud Suggestions consent. Both must
 * hold — a key with consent off, or consent with no key, both answer `false`
 * — so the Rule Engine remains the only path until the user has both brought
 * their own key and said yes to sending task text off-device.
 *
 * Pure, as AD-1 requires: no storage, no React, no I/O. Story 6.3/6.4 is the
 * first production caller; until then this is reachable and tested but
 * uncalled, the same pattern `suggestion/requested` already follows.
 */
export function mayUseModelEngine(hasKey: boolean, cloudSuggestions: boolean): boolean {
  return hasKey && cloudSuggestions;
}

/** What an engine hands back for one Task: a value per part, and its source. */
export interface Suggestion {
  readonly tags: readonly Tag[];
  readonly priority: Priority;
  readonly summary: string;
  readonly engine: Engine;
}

/** One reviewable part: its current value, and this control's review state. */
export interface Control<T> {
  readonly value: T;
  readonly state: ControlState;
}

/**
 * A Suggestion as it is persisted with a Task: a `Control` per part, all three
 * starting `open` (AD-7). `engine` is one field on the whole record rather
 * than per-control, since one engine call produces all three parts together.
 */
export interface TaskSuggestion {
  readonly engine: Engine;
  readonly tags: Control<readonly Tag[]>;
  readonly priority: Control<Priority>;
  readonly summary: Control<string>;
}
