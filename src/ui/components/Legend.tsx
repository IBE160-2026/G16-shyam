import type { ReactNode } from 'react';
import { labels } from '../labels';
import { EngineChip } from './EngineChip';
import { Numeral } from './CoursePanel';
import { PriorityLadder } from './PriorityLadder';
import { StartTriangle } from './Record';

/**
 * The published legend (Story 3.3, DESIGN.md Components, UX-DR13).
 *
 * **Content, not chrome.** It closes every long surface — `Today`'s
 * populated work area and both modes of `Lists` — as the last thing on the
 * page, never inside `FirstRun` (the product's one empty state, UX-DR22).
 *
 * **Reuse, not redrawing.** The ladder, the chip, the punched/struck
 * numeral and the start triangle are the exact components the rest of the
 * product already renders, imported here with representative prop values,
 * so the legend can never drift out of sync with what it is describing.
 * This includes the real `proposed` purple on the Course and Start triangle
 * entries — `d6-archive.svg`'s "WHAT THE INKS MEAN" module draws both in
 * the reserved ink, and `tests/e2e/capture.spec.ts`'s purple-reservation
 * test names `[data-slot="legend"]` as a third place purple is allowed,
 * alongside the course panel and the record's own start triangle: the
 * legend names the convention *by showing it*, not by proposing anything.
 *
 * Only the ink swatches for Open land, Thicket, Marsh and Runnable are new
 * — marks none of the reused components already draw on their own — and
 * each is `aria-hidden`, paired with its name from `labels.legend.entries`
 * exactly as every other stateful mark in this product pairs a mark with a
 * word (UX-DR20).
 */

/** A small ink swatch, decorative beside its name (UX-DR20). */
function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block h-[11px] w-[11px] shrink-0 ${className}`} />;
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
        <Entry mark={<Swatch className="bg-due-week" />} name={entries.openLand} />
        <Entry mark={<Swatch className="bg-attention" />} name={entries.thicket} />
        <Entry mark={<Swatch className="bg-inert" />} name={entries.marsh} />
        <Entry mark={<Swatch className="bg-proposed" />} name={entries.course} />
        <Entry mark={<Swatch className="border border-rule bg-surface" />} name={entries.runnable} />
        <Entry mark={<PriorityLadder priority="high" />} name={entries.barLadder} />
        <Entry mark={<Numeral number={1} struck={false} />} name={entries.punchedControl} />
        <Entry mark={<Numeral number={1} struck={true} />} name={entries.struckControl} />
        <Entry mark={<StartTriangle />} name={entries.startTriangle} />
        <Entry mark={<EngineChip engine="rule" />} name={entries.ruleEngine} />
      </ul>
    </section>
  );
}
