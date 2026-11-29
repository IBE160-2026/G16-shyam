import type { Engine } from '../../core/suggestion';
import { labels } from '../labels';

/**
 * A 10px box carrying `R` or `M`, followed by the engine name spelled out
 * (FR-11, UX-DR11, DESIGN.md Components).
 *
 * Visible wherever a proposal is visible, so a Suggestion is never shown
 * without saying which engine made it. The letter is `aria-hidden`: it is a
 * mark, and the spelled-out name is the accessible content, the same split
 * every other stateful mark in this product uses.
 */

const ENGINE_LETTER: Record<Engine, string> = { rule: 'R', model: 'M' };

export interface EngineChipProps {
  engine: Engine;
}

export function EngineChip({ engine }: EngineChipProps) {
  return (
    <span data-slot="engine-chip" data-engine={engine} className="flex items-center gap-[4px]">
      <span
        aria-hidden="true"
        className="flex h-[10px] w-[10px] shrink-0 items-center justify-center bg-ink font-family-apparatus font-apparatus text-micro text-surface"
      >
        {ENGINE_LETTER[engine]}
      </span>
      <span className="font-family-apparatus font-apparatus text-apparatus uppercase tracking-apparatus-min text-ink-secondary">
        {labels.coursePanel.engine[engine]}
      </span>
    </span>
  );
}
