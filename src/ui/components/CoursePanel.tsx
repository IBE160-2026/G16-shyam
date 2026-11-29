import { useEffect, useRef } from 'react';
import type { TaskSuggestion } from '../../core/suggestion';
import { labels } from '../labels';
import { EngineChip } from './EngineChip';

/**
 * The course panel: a `proposed-wash` field holding the three numbered
 * controls, open, plus the engine chip (FR-6, FR-7, FR-11, UX-DR8, AD-17,
 * DESIGN.md Components).
 *
 * **This story draws the `open` state only.** Punch, Edit, Strike and Undo
 * are Stories 2.3/2.4 — every control here is a native `button` with no
 * handler yet, present so AD-17's focus-on-arrival requirement (AC 10) has
 * something real to focus, and so the controls are already the focusable
 * elements later stories attach behaviour to rather than new markup.
 *
 * Control 1 is Tags, control 2 is Priority, control 3 is Summary — the order
 * `TaskSuggestion` declares them in and the order the Boundaries name focus
 * moving to ("control 1 (Tags)").
 */

interface ControlSpec {
  readonly number: 1 | 2 | 3;
  readonly name: string;
}

export interface CoursePanelProps {
  suggestion: TaskSuggestion;
}

export function CoursePanel({ suggestion }: CoursePanelProps) {
  const firstControlRef = useRef<HTMLButtonElement>(null);

  const controls: readonly ControlSpec[] = [
    { number: 1, name: labels.coursePanel.controls.tags },
    { number: 2, name: labels.coursePanel.controls.priority },
    { number: 3, name: labels.coursePanel.controls.summary },
  ];

  // AC 10: focus moves into the panel the moment it renders for a Task — once,
  // on mount, never on a later re-render of the same panel.
  useEffect(() => {
    firstControlRef.current?.focus();
  }, []);

  return (
    <div
      data-slot="course-panel"
      className="flex shrink-0 flex-col gap-[6px] border-[1.4px] border-proposed bg-proposed-wash p-[8px] xl:w-[160px]"
    >
      <EngineChip engine={suggestion.engine} />
      <ol data-slot="controls" className="flex items-center gap-[6px]">
        {controls.map((control) => (
          <li key={control.number}>
            <button
              type="button"
              ref={control.number === 1 ? firstControlRef : undefined}
              data-slot="control"
              data-control={control.number}
              data-state="open"
              // The accessible name has to *contain* the visible numeral
              // (axe-core's `label-content-name-mismatch`, SC 2.5.3) — the
              // numeral alone would name nothing, so it is prefixed to the
              // word it stands for rather than replaced by it.
              aria-label={`${String(control.number)}. ${control.name}`}
              className="flex h-[24px] w-[24px] items-center justify-center rounded-control-circle border-[1.8px] border-proposed bg-surface font-family-apparatus font-apparatus text-apparatus text-proposed outline-offset-[-2px] outline-proposed focus-visible:outline-2"
            >
              {control.number}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
