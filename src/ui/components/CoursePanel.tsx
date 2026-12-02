import { useEffect, useRef, useState } from 'react';
import {
  useEditSuggestionControl,
  useLastReview,
  usePunchAllSuggestionControls,
  usePunchSuggestionControl,
  useStrikeAllSuggestionControls,
  useStrikeSuggestionControl,
  useUndoLastReview,
  type SuggestionControlEdit,
  type SuggestionControlKey,
} from '../../app/store';
import { PRIORITIES, type Priority } from '../../core/task';
import { TAGS, type Tag, type TaskSuggestion } from '../../core/suggestion';
import { labels } from '../labels';
import { EngineChip } from './EngineChip';

/**
 * The course panel: a `proposed-wash` field holding the three controls, each
 * independently punched, edited or struck (FR-6, FR-7, FR-10, FR-11, UX-DR8,
 * AD-17, Story 2.3).
 *
 * **Every control now acts.** Story 2.1 drew three dead numbered circles, and
 * Story 2.2 left them that way while capture learned not to wait on them.
 * This story is the one where pressing one of the three actually resolves
 * that control and nothing else — a wrong Tag costs one correction, not the
 * whole proposal (AC 1, AC 2, AC 3, AD-15).
 *
 * **Open, punched and struck are three different shapes, not three colours of
 * one shape.** `open` renders three same-sized native buttons — Punch, Edit,
 * Strike — identical in size, weight and row position so neither carries a
 * different cost (SM-C1, AC 7). `punched` renders a filled numeral and the
 * value now actually in the Task. `struck` renders an outlined numeral with a
 * diagonal line through it and the word that says so — the same mark-plus-word
 * split every other stateful mark in this product uses (UX-DR20), and the
 * same filled/outlined vocabulary the Legend draws.
 *
 * **Editing is local, transient state — never the store, until Apply.** One
 * control may be mid-edit at a time per panel; its draft lives in
 * `useState` here and reaches the store only through the `Apply` button,
 * exactly as EXPERIENCE.md's `Edit` primitive describes it. `Cancel` discards
 * the draft rather than writing it. Acting on a *different* control while one
 * is mid-edit is not prevented — only the control actually being edited swaps
 * its buttons for the editor, so a sibling control's Punch/Edit/Strike stay
 * live and reachable — but it is harmless: the draft belongs to the control
 * being edited alone and simply persists, untouched, until that control's own
 * Apply or Cancel.
 *
 * **Tags' editor offers exactly `TAGS`, never free text.** The Rule Engine's
 * whole vocabulary is four fixed values (FR-7); Task detail already owns a
 * freeform, comma-separated Tags field for after-the-fact editing, and this
 * story is about choosing among what the engine could have proposed, not
 * about typing a new word in.
 *
 * Control 1 is Tags, control 2 is Priority, control 3 is Summary — the order
 * `TaskSuggestion` declares them in, unchanged since Story 2.1.
 */

interface ControlSpec {
  readonly number: 1 | 2 | 3;
  readonly key: SuggestionControlKey;
  readonly name: string;
}

const CONTROLS: readonly ControlSpec[] = [
  { number: 1, key: 'tags', name: labels.coursePanel.controls.tags },
  { number: 2, key: 'priority', name: labels.coursePanel.controls.priority },
  { number: 3, key: 'summary', name: labels.coursePanel.controls.summary },
];

/**
 * Every Punch/Edit/Strike/Apply/Cancel button shares this one box (AC 7,
 * AC 8): `button-height-min` is the 24 px token AD-17's pointer-target floor
 * names, so the five acts of this story cannot drift apart in size the way a
 * literal `24px` repeated five times could. `min-w-[52px]` is the matching
 * floor on width — sized to the longest of the five labels ("Strike",
 * "Cancel") at the apparatus face — so "Punch" and "Strike" render at the
 * *same* width rather than each hugging its own label (SM-C1, AC 7). It is a
 * floor, not a fixed width: a `ToggleButton` sharing this class (a Tag or
 * Priority word) still grows past it when its own label is wider.
 */
const ACTION_BUTTON =
  'flex h-button-height-min min-w-[52px] cursor-pointer items-center justify-center border-[1.4px] border-proposed bg-surface px-[6px] font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-proposed outline-offset-[-2px] outline-proposed focus-visible:outline-2';

/** A Tags toggle or a Priority choice — pressed state in `aria-pressed`, never colour alone (UX-DR20). */
function ToggleButton({
  pressed,
  dataSlot,
  dataValue,
  onClick,
  children,
}: {
  pressed: boolean;
  dataSlot: string;
  dataValue: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      data-slot={dataSlot}
      data-value={dataValue}
      aria-pressed={pressed}
      onClick={onClick}
      className={`${ACTION_BUTTON} ${pressed ? 'bg-proposed text-surface' : ''}`}
    >
      {children}
    </button>
  );
}

/**
 * The four pin-prick dots DESIGN.md's Control spec puts at the punched
 * numeral's corners — outside the circle, on the bounding square's own
 * corners, so they sit against the surface rather than vanishing into the
 * ink fill. Four Tailwind corner utilities rather than one dot positioned by
 * data, so no inline `style` is needed here (the hex scanner and this
 * codebase's own convention both expect colour and position in class names).
 */
const PIN_PRICK_CLASSES = [
  'absolute left-0 top-0 h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink',
  'absolute right-0 top-0 h-[2px] w-[2px] translate-x-1/2 -translate-y-1/2 rounded-full bg-ink',
  'absolute bottom-0 left-0 h-[2px] w-[2px] -translate-x-1/2 translate-y-1/2 rounded-full bg-ink',
  'absolute bottom-0 right-0 h-[2px] w-[2px] translate-x-1/2 translate-y-1/2 rounded-full bg-ink',
] as const;

/**
 * The filled or outlined-plus-diagonal mark, decorative beside its word
 * (UX-DR20) — DESIGN.md's Control spec, not the proposal purple: *punched* is
 * ink-filled with the control's own digit in white and four pin-prick dots at
 * the corners; *struck* is outlined and ruled through corner to corner in the
 * secondary-ink stroke, same as its word.
 */
export function Numeral({ number, struck }: { number: 1 | 2 | 3; struck: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-slot="numeral"
      className={`relative flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-control-circle border-[1.4px] font-family-apparatus font-apparatus text-apparatus ${
        struck ? 'border-ink-secondary bg-surface text-ink-secondary' : 'border-ink bg-ink text-surface'
      }`}
    >
      {number}
      {struck && (
        <svg viewBox="0 0 14 14" className="absolute inset-0 h-full w-full text-ink-secondary">
          <line x1="2" y1="12" x2="12" y2="2" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      {!struck && PIN_PRICK_CLASSES.map((cornerClass) => <span key={cornerClass} className={cornerClass} />)}
    </span>
  );
}

/** One control's value, as it now stands in the Task, beside the filled numeral (AC 2). */
function resolvedValueText(key: SuggestionControlKey, value: readonly Tag[] | Priority | string): string {
  if (key === 'tags') {
    const tags = value as readonly Tag[];
    // The same wording the record's own tag patch uses for the absence
    // (Code Map: "reuse ... record.noTag wording style").
    return tags.length === 0 ? labels.record.noTag : tags.map((tag) => labels.coursePanel.tags[tag]).join(', ');
  }
  if (key === 'priority') return labels.record.priority[value as Priority];
  return value as string;
}

/** The draft one control is mid-edit with — at most one per panel. */
type EditingState =
  | { readonly key: null }
  | { readonly key: SuggestionControlKey; readonly draft: readonly Tag[] | Priority | string };

function editDraftFor(key: SuggestionControlKey, suggestion: TaskSuggestion): readonly Tag[] | Priority | string {
  if (key === 'tags') return suggestion.tags.value;
  if (key === 'priority') return suggestion.priority.value;
  return suggestion.summary.value;
}

function toEditAction(key: SuggestionControlKey, draft: readonly Tag[] | Priority | string): SuggestionControlEdit {
  if (key === 'tags') return { control: 'tags', value: draft as readonly Tag[] };
  if (key === 'priority') return { control: 'priority', value: draft as Priority };
  return { control: 'summary', value: draft as string };
}

export interface CoursePanelProps {
  /** The Task this Suggestion belongs to — every act below names it (AD-6). */
  taskId: string;
  suggestion: TaskSuggestion;
}

export function CoursePanel({ taskId, suggestion }: CoursePanelProps) {
  const punchControl = usePunchSuggestionControl();
  const editControl = useEditSuggestionControl();
  const strikeControl = useStrikeSuggestionControl();
  const lastReview = useLastReview();
  const undoLastReview = useUndoLastReview();
  const punchAllControls = usePunchAllSuggestionControls();
  const strikeAllControls = useStrikeAllSuggestionControls();

  // Punch all / Strike all render only while at least one control is `open`
  // (Story 2.5) — the same condition `Record.tsx`'s own `hasOpenControl`
  // tests, so neither button is ever offered with nothing left to act on.
  const anyOpen = CONTROLS.some(({ key }) => suggestion[key].state === 'open');
  const allShortcutsHintId = `${taskId}-all-shortcuts-hint`;

  const firstActionRef = useRef<HTMLButtonElement>(null);
  // Every control's own Punch button, by key — the mount-focus effect above
  // only ever needs control 1's, but the resolve-focus effect below needs
  // whichever control is still `open` after a sibling resolves, so every one
  // is kept rather than only the first. It also doubles as where focus goes
  // when a punched control reopens through undo (Story 2.4): a punched
  // control's own Punch button is unmounted, but this is its DOM node from
  // the last time it was `open`, replaced the next time that render happens.
  const punchRefs = useRef<Partial<Record<SuggestionControlKey, HTMLButtonElement | null>>>({});
  // Every control's own Undo button, by key (Story 2.4) — at most one of
  // these is ever mounted at a time, since `lastReview` names one control.
  const undoRefs = useRef<Partial<Record<SuggestionControlKey, HTMLButtonElement | null>>>({});
  const [editing, setEditing] = useState<EditingState>({ key: null });

  // AC 10 (Story 2.1): focus moves into the panel the moment it renders for a
  // Task — once, on mount, never on a later re-render of the same panel. The
  // ref is set only on control 1's first real action while every control
  // starts `open`, which is always true the moment a fresh Suggestion
  // arrives.
  useEffect(() => {
    firstActionRef.current?.focus();
  }, []);

  // One control resolving (punch, edit+apply or strike) leaves this panel's
  // own focus somewhere specific to go, in three distinct shapes (Story 2.3,
  // reworked for Story 2.4's AC 2):
  //
  // - Resolved by **strike**, with a sibling still `open`: that sibling's own
  //   Punch button is the only focusable thing this panel still owns —
  //   without this, focus falls through to `document.body`, the same failure
  //   `tests/e2e/capture.spec.ts` already guards against for the panel's
  //   first mount.
  // - Resolved by **punch or edit-and-apply**: the control's own Undo button
  //   is about to render in this same block, whether or not a sibling is
  //   still `open` — AC 2 asks for it to take focus immediately, which wins
  //   over "focus the next open control" for this specific transition.
  // - **Un-resolved by undo** (`punched` back to `open`): the control's own
  //   Punch button has just remounted, replacing the stale node this ref
  //   held from before the punch.
  //
  // The all-resolved-and-staying-resolved case (every control settled, the
  // panel itself about to unmount) is `Record.tsx`'s own job and is left
  // alone here: no branch below fires for it, because no control's state
  // moves on that transition.
  const previousControlStatesRef = useRef<Record<SuggestionControlKey, string>>({
    tags: suggestion.tags.state,
    priority: suggestion.priority.state,
    summary: suggestion.summary.state,
  });
  useEffect(() => {
    const previous = previousControlStatesRef.current;
    const current: Record<SuggestionControlKey, string> = {
      tags: suggestion.tags.state,
      priority: suggestion.priority.state,
      summary: suggestion.summary.state,
    };

    const resolvedControl = CONTROLS.find(({ key }) => previous[key] === 'open' && current[key] !== 'open');
    if (resolvedControl !== undefined) {
      if (current[resolvedControl.key] === 'struck') {
        const nextOpenKey = CONTROLS.find(
          ({ key }) => key !== resolvedControl.key && current[key] === 'open',
        )?.key;
        if (nextOpenKey !== undefined) {
          punchRefs.current[nextOpenKey]?.focus();
        }
      } else {
        // Punched (by punch or edit-and-apply): its Undo button is the new
        // thing to focus, in its own block, regardless of any sibling.
        undoRefs.current[resolvedControl.key]?.focus();
      }
    }

    const reopenedControl = CONTROLS.find(({ key }) => previous[key] === 'punched' && current[key] === 'open');
    if (reopenedControl !== undefined) {
      punchRefs.current[reopenedControl.key]?.focus();
    }

    previousControlStatesRef.current = current;
  }, [suggestion.tags.state, suggestion.priority.state, suggestion.summary.state]);

  const cancelEdit = (): void => {
    setEditing({ key: null });
  };

  return (
    <div
      data-slot="course-panel"
      className="flex shrink-0 flex-col gap-[8px] border-[1.4px] border-proposed bg-proposed-wash p-[8px] xl:w-[160px]"
    >
      <EngineChip engine={suggestion.engine} />
      <ol data-slot="controls" className="flex flex-col gap-[8px]">
        {CONTROLS.map(({ number, key, name }) => {
          const control = suggestion[key];
          const isFirst = number === 1;
          const editingThis = editing.key === key;

          return (
            <li
              key={key}
              data-slot="control"
              data-control={number}
              data-state={control.state}
              // `aria-label` alone, with no `role` override: a `role="group"`
              // here would replace the `<li>`'s implicit `listitem` role,
              // which is exactly what trips `axe-core`'s `aria-allowed-role`
              // and `list` rules — an `<ol>` whose children no longer read as
              // list items. The accessible name has to *contain* the visible
              // numeral or name it stands for; this keeps the Story 2.1
              // wording (`"1. Tags"`) as the control's own name, with each
              // action button inside naming its own act in full (AD-17).
              aria-label={`${String(number)}. ${name}`}
              className="flex flex-col gap-[4px]"
            >
              <span
                aria-hidden="true"
                className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary"
              >
                {name}
              </span>

              {control.state === 'punched' && (
                <span data-slot="resolved-value" className="flex items-center gap-[4px]">
                  <Numeral number={number} struck={false} />
                  <span className="min-w-0 truncate font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink">
                    {resolvedValueText(key, control.value)}
                  </span>
                  {lastReview?.taskId === taskId &&
                    lastReview.snapshots.some((snapshot) => snapshot.control === key) && (
                      <button
                        type="button"
                        ref={(element) => {
                          undoRefs.current[key] = element;
                        }}
                        data-slot="undo"
                        aria-label={`${labels.coursePanel.actions.undo} ${name}`}
                        onClick={undoLastReview}
                        className={`${ACTION_BUTTON} shrink-0`}
                      >
                        {labels.coursePanel.actions.undo}
                      </button>
                    )}
                </span>
              )}

              {control.state === 'struck' && (
                <span data-slot="struck-mark" className="flex items-center gap-[4px]">
                  <Numeral number={number} struck={true} />
                  <span className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary">
                    {labels.coursePanel.struck}
                  </span>
                </span>
              )}

              {control.state === 'open' && !editingThis && (
                <div className="flex flex-wrap gap-[4px]">
                  <button
                    type="button"
                    ref={(element) => {
                      punchRefs.current[key] = element;
                      if (isFirst) firstActionRef.current = element;
                    }}
                    data-slot="punch"
                    aria-label={`${labels.coursePanel.actions.punch} ${name}`}
                    onClick={() => {
                      punchControl(taskId, key);
                    }}
                    className={ACTION_BUTTON}
                  >
                    {labels.coursePanel.actions.punch}
                  </button>
                  <button
                    type="button"
                    data-slot="edit"
                    aria-label={`${labels.coursePanel.actions.edit} ${name}`}
                    onClick={() => {
                      setEditing({ key, draft: editDraftFor(key, suggestion) });
                    }}
                    className={ACTION_BUTTON}
                  >
                    {labels.coursePanel.actions.edit}
                  </button>
                  <button
                    type="button"
                    data-slot="strike"
                    aria-label={`${labels.coursePanel.actions.strike} ${name}`}
                    onClick={() => {
                      strikeControl(taskId, key);
                    }}
                    className={ACTION_BUTTON}
                  >
                    {labels.coursePanel.actions.strike}
                  </button>
                </div>
              )}

              {control.state === 'open' && editingThis && (
                <div className="flex flex-col gap-[4px]">
                  {key === 'tags' && (
                    <div className="flex flex-wrap gap-[4px]">
                      {TAGS.map((tag) => {
                        const draft = editing.key === 'tags' ? (editing.draft as readonly Tag[]) : [];
                        const pressed = draft.includes(tag);
                        return (
                          <ToggleButton
                            key={tag}
                            dataSlot="tag-toggle"
                            dataValue={tag}
                            pressed={pressed}
                            onClick={() => {
                              setEditing({
                                key: 'tags',
                                draft: pressed ? draft.filter((candidate) => candidate !== tag) : [...draft, tag],
                              });
                            }}
                          >
                            {labels.coursePanel.tags[tag]}
                          </ToggleButton>
                        );
                      })}
                    </div>
                  )}

                  {key === 'priority' && (
                    <div className="flex flex-wrap gap-[4px]">
                      {PRIORITIES.map((priority) => (
                        <ToggleButton
                          key={priority}
                          dataSlot="priority-toggle"
                          dataValue={priority}
                          pressed={editing.key === 'priority' && editing.draft === priority}
                          onClick={() => {
                            setEditing({ key: 'priority', draft: priority });
                          }}
                        >
                          {labels.record.priority[priority]}
                        </ToggleButton>
                      ))}
                    </div>
                  )}

                  {key === 'summary' && (
                    <input
                      type="text"
                      data-slot="summary-editor"
                      aria-label={`${labels.coursePanel.actions.edit} ${name}`}
                      value={editing.key === 'summary' ? (editing.draft as string) : ''}
                      onChange={(event) => {
                        setEditing({ key: 'summary', draft: event.target.value });
                      }}
                      className="h-button-height-min w-full border border-proposed bg-surface px-[6px] font-family-body font-body text-body text-ink outline-offset-2 outline-proposed focus-visible:outline-2"
                    />
                  )}

                  <div className="flex flex-wrap gap-[4px]">
                    <button
                      type="button"
                      data-slot="apply"
                      aria-label={`${labels.coursePanel.actions.apply} ${name}`}
                      onClick={() => {
                        if (editing.key === null) return;
                        // A blank/whitespace-only Summary draft is still shown
                        // on the panel's own control as the empty string (so
                        // it keeps showing a value at all), but the Task
                        // field itself normalizes a blank the same way every
                        // other free-text field in this codebase does —
                        // `TaskDetail.tsx`'s `commitSummary` writes `null`,
                        // never `''` (AD-9). `store.tsx`'s own
                        // `suggestion/control-edited` case does that
                        // normalization now, in the same dispatch that sets
                        // the Undo slot — a second dispatch here would clear
                        // that slot before it ever rendered (Story 2.4
                        // regression, fixed 2026-12-02).
                        editControl(taskId, toEditAction(editing.key, editing.draft));
                        setEditing({ key: null });
                      }}
                      className={ACTION_BUTTON}
                    >
                      {labels.coursePanel.actions.apply}
                    </button>
                    <button
                      type="button"
                      data-slot="cancel"
                      aria-label={`${labels.coursePanel.actions.cancel} ${name}`}
                      onClick={cancelEdit}
                      className={ACTION_BUTTON}
                    >
                      {labels.coursePanel.actions.cancel}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {anyOpen && (
        <div className="flex flex-wrap gap-[4px]">
          <button
            type="button"
            data-slot="punch-all"
            aria-describedby={allShortcutsHintId}
            onClick={() => {
              punchAllControls(taskId);
            }}
            className={ACTION_BUTTON}
          >
            {labels.coursePanel.actions.punchAll}
          </button>
          <button
            type="button"
            data-slot="strike-all"
            aria-describedby={allShortcutsHintId}
            onClick={() => {
              strikeAllControls(taskId);
            }}
            className={ACTION_BUTTON}
          >
            {labels.coursePanel.actions.strikeAll}
          </button>
          <p id={allShortcutsHintId} className="sr-only">
            {labels.coursePanel.allShortcutsHint}
          </p>
        </div>
      )}
    </div>
  );
}
