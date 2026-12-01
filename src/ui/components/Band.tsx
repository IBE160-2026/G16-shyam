/**
 * The 22 px Smart List section header (UX-DR5, DESIGN.md Components: "Band").
 *
 * **One component for all three bands**, including the one that carries no
 * tint. "none for the rest" (DESIGN.md) is a value of `tint`, not a missing
 * component — High priority renders through the same `Band` with
 * `tint="none"` rather than a bare heading hand-rolled beside it, which is
 * what keeps the label, the count and the `rule-strong` hairline identical
 * across all three.
 *
 * Label left in condensed caps, count right, a 1.2 px `border-rule-strong`
 * beneath — the band's whole shape, per DESIGN.md: "Label left in condensed
 * caps, count right, 1.2px `rule-strong` beneath."
 *
 * The count is **computed on render and never stored** (AC 6): it is simply
 * `count`, handed in by the caller that already filtered the list, and a
 * list with zero members still renders a band reading `0` rather than an
 * empty-state message (UX-DR22, AC 7) — there is no branch here for "empty."
 */
export interface BandProps {
  /** The list's name, in the app's own words (`labels.today.bands`, AD-9). */
  readonly label: string;
  /** How many Tasks currently qualify — a live count, not a cached one. */
  readonly count: number;
  /**
   * The band's colour, naming the list it heads (DESIGN.md): yellow for Due
   * this week, olive for Need Attention, blue (Marsh) for Archive
   * (Story 3.4, AC 7), `'none'` for High priority and every other list —
   * "none for the rest," which carries no background tint at all.
   */
  readonly tint: 'due-week' | 'attention' | 'archive' | 'none';
}

const TINT_CLASS: Record<BandProps['tint'], string> = {
  'due-week': 'bg-due-week-pale',
  attention: 'bg-attention-pale',
  archive: 'bg-inert-pale',
  none: '',
};

/**
 * Archive's own text ink, `inert-ink` on `inert-pale` (6.5:1, DESIGN.md
 * Components), the same measured pair `d6-archive.svg` draws — every other
 * tint keeps the band's ordinary `ink`.
 */
const TEXT_CLASS: Record<BandProps['tint'], string> = {
  'due-week': 'text-ink',
  attention: 'text-ink',
  archive: 'text-inert-ink',
  none: 'text-ink',
};

export function Band({ label, count, tint }: BandProps) {
  return (
    <div
      data-slot="band"
      data-tint={tint}
      className={`flex h-band-height items-center justify-between border-b-[1.2px] border-rule-strong px-[2px] font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min ${TEXT_CLASS[tint]} ${TINT_CLASS[tint]}`}
    >
      <span data-slot="band-label">{label}</span>
      <span data-slot="band-count" className="tabular-nums">
        {String(count)}
      </span>
    </div>
  );
}
