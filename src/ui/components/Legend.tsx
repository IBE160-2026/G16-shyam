import type { ReactNode } from 'react';
import { labels } from '../labels';
import { EngineChip } from './EngineChip';
import { Numeral } from './CoursePanel';
import { PriorityLadder } from './PriorityLadder';

/**
 * The published legend (Story 3.3, DESIGN.md Components, UX-DR13).
 *
 * **Content, not chrome.** It closes every long surface — `Today`'s
 * populated work area and both modes of `Lists` — as the last thing on the
 * page, never inside `FirstRun` (the product's one empty state, UX-DR22).
 *
 * **Reuse, not redrawing, except where reuse would break the purple
 * reservation.** The ladder, the chip and the punched/struck numeral are the
 * exact components the rest of the product already renders, imported here
 * with representative prop values. `course purple` and `the start triangle`
 * are the two exceptions: `DESIGN.md`'s Do's and Don'ts reserve `proposed`
 * purple *absolutely* — "if something on screen is purple, it is a proposal
 * awaiting the user, and if it is not that, it is not purple" — and
 * `tests/e2e/capture.spec.ts` ("reserves purple for the course panel alone")
 * enforces it mechanically against every element outside
 * `[data-slot="course-panel"]` and `[data-slot="start-triangle"]`. A legend
 * row is neither: it names the convention rather than presenting an actual
 * open course, so both entries are drawn in outline, `ink-secondary`, never
 * `proposed`. Naming an ink in words, without reproducing its pixels, is
 * exactly what AC 2 asks for.
 */

/** A small outlined swatch, decorative beside its name (UX-DR20). */
function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block h-[10px] w-[10px] shrink-0 ${className}`} />;
}

/**
 * The start triangle's shape, redrawn in `ink-secondary` rather than imported
 * from `Record.tsx` — see the file doc comment on the purple reservation.
 */
function OutlineTriangle() {
  return (
    <svg aria-hidden="true" viewBox="0 0 11 10" className="h-[10px] w-[11px] shrink-0 text-ink-secondary">
      <polygon points="0,0 11,5 0,10" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function Entry({ mark, name }: { mark: ReactNode; name: string }) {
  return (
    <li className="flex items-center gap-group-gap-min border-b border-rule py-[4px] last:border-b-0">
      {mark}
      <span className="font-family-body font-body text-body text-ink-secondary">{name}</span>
    </li>
  );
}

export function Legend() {
  const { entries } = labels.legend;

  return (
    <section
      data-slot="legend"
      aria-label={labels.legend.heading}
      className="mt-group-gap-max border-t-[1.2px] border-rule-strong pt-group-gap-min xl:inline-block xl:w-full"
    >
      <h2 className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary">
        {labels.legend.heading}
      </h2>
      <ul className="mt-group-gap-min">
        <Entry mark={<Swatch className="border border-ink-secondary" />} name={entries.coursePurple} />
        <Entry mark={<Swatch className="bg-due-week" />} name={entries.dueWeekYellow} />
        <Entry mark={<Swatch className="bg-attention" />} name={entries.needAttentionOlive} />
        <Entry mark={<Swatch className="bg-inert" />} name={entries.archiveBlue} />
        <Entry mark={<Numeral number={1} struck={false} />} name={entries.controlPunched} />
        <Entry mark={<Numeral number={1} struck={true} />} name={entries.controlStruck} />
        <Entry mark={<OutlineTriangle />} name={entries.startTriangle} />
        <Entry mark={<PriorityLadder priority="high" />} name={entries.priorityLadder} />
        <Entry mark={<EngineChip engine="rule" />} name={entries.engineChip} />
      </ul>
    </section>
  );
}
