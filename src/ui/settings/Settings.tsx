import type { ReactNode } from 'react';
import { useReadFailure, useWriteFailure } from '../../app/store';
import type { StorageFailure } from '../../ports/storage';
import { labels } from '../labels';

/**
 * Settings — the only surface in the product that ever renders engine/key
 * state or a storage-failure state (Story 2.6, AC 1, AC 2, AC 4).
 *
 * **Why it has no API Key field yet.** Every Task in this build has no key
 * configured — Story 6.1 adds the field. What this surface states is true
 * today and stays true until that story extends it: no key, so the Rule
 * Engine is the one serving Suggestions, said as two facts and never as an
 * error or a warning (UX-DR18).
 *
 * **Why the install hook is a prop, not a module read.** `useInstallPrompt`
 * must be instantiated exactly once, at the composition root, so the event is
 * never missed while the user is on a different route (see
 * `src/app/use-install-prompt.ts`). `today` and `ids` already reach surfaces
 * this way; `available`/`promptInstall` follow the same shape.
 */

/** Apparatus type: Barlow Condensed 700, uppercase, tracked (UX-DR3). */
const APPARATUS = 'font-family-apparatus font-apparatus uppercase';

export interface SettingsProps {
  /** Whether a captured `beforeinstallprompt` is ready to fire. */
  available: boolean;
  /** Fires the captured prompt. */
  promptInstall: () => void;
}

/**
 * One sentence per `StorageFailure` member (AC 4, AD-6) — an exhaustive
 * switch, so a member added to the port without a sentence here is a type
 * error rather than a silent gap.
 */
export function storageFailureMessage(failure: StorageFailure): string {
  const words = labels.settings.storageStatus;
  switch (failure) {
    case 'unavailable':
      return words.unavailable;
    case 'quota-exceeded':
      return words.quotaExceeded;
    case 'unreadable':
      return words.unreadable;
  }
}

/**
 * One section: its heading in apparatus type, its body in body type.
 *
 * A heading-plus-prose `div`, not a `dt`/`dd` pair — unlike `TaskDetail.tsx`'s
 * `Field`, this surface has no single value per row, so a definition list
 * would be the wrong grammar and would fail `axe-core`'s `definition-list`
 * rule the moment it held anything but a `dt`/`dd` pair.
 */
function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[3px] border-b border-rule py-group-gap-min">
      <h2 className={`${APPARATUS} text-apparatus tracking-apparatus-min text-ink-secondary`}>
        {heading}
      </h2>
      <div className="font-family-body font-body text-body leading-[15px] text-ink">
        {children}
      </div>
    </div>
  );
}

export function Settings({ available, promptInstall }: SettingsProps) {
  const words = labels.settings;
  const readFailure = useReadFailure();
  const writeFailure = useWriteFailure();

  return (
    <section data-surface="settings" className="flex flex-1 flex-col">
      <div
        data-settings="sections"
        className="mt-group-gap-min border-t-[1.2px] border-rule-strong"
      >
        {/* Engine status — always present, never framed as an error (AC 1, AC 2). */}
        <Section heading={words.headings.engine}>
          <p>{words.engineStatus.noKeyConfigured}</p>
          <p>{words.engineStatus.ruleEngineServing}</p>
        </Section>

        {/*
          Storage status — present only when there is something to say, and
          the only place in the product it is ever said (AC 4, AD-6).
        */}
        {(readFailure !== null || writeFailure !== null) && (
          <Section heading={words.headings.storage}>
            {readFailure !== null && <p>{storageFailureMessage(readFailure)}</p>}
            {writeFailure !== null && <p>{storageFailureMessage(writeFailure)}</p>}
          </Section>
        )}

        {/*
          Install — present only when there is something to offer. A button
          that would do nothing is the control AD-17 rules out (AC 3).
        */}
        {available && (
          <Section heading={words.install.heading}>
            <button
              type="button"
              data-action="install"
              onClick={promptInstall}
              className={`h-button-height-max shrink-0 cursor-pointer border border-ink bg-surface px-group-gap-min ${APPARATUS} text-apparatus tracking-apparatus-min text-ink outline-offset-2 outline-ink focus-visible:outline-2`}
            >
              {words.install.action}
            </button>
          </Section>
        )}
      </div>
    </section>
  );
}
