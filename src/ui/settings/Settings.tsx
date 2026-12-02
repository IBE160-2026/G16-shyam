import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useReadFailure, useWriteFailure } from '../../app/store';
import type { PersistentFailureReason } from '../../core/suggestion';
import { isValidRetentionDays, type StorageFailure } from '../../ports/storage';
import { labels } from '../labels';

/**
 * Settings — the only surface in the product that ever renders engine/key
 * state or a storage-failure state (Story 2.6, AC 1, AC 2, AC 4; Story 6.1
 * adds the key field itself).
 *
 * **The key field never renders the value once saved.** Before a save, the
 * field is `type="password"` and holds only local component state that is
 * never lifted into the store or any other surface. After a save, the field
 * disappears entirely and is replaced by `keyStored`'s wording plus Clear —
 * there is no "view" affordance anywhere, by construction rather than by a
 * styling choice (Boundaries).
 *
 * **Why the install hook (and now the key hook) are props, not a module
 * read.** `useInstallPrompt` must be instantiated exactly once, at the
 * composition root, so the event is never missed while the user is on a
 * different route (see `src/app/use-install-prompt.ts`). `useApiKey` has no
 * such timing constraint, but the same shape keeps one place — `main.tsx` —
 * responsible for constructing every adapter (AD-1).
 */

/** Apparatus type: Barlow Condensed 700, uppercase, tracked (UX-DR3). */
const APPARATUS = 'font-family-apparatus font-apparatus uppercase';

export interface SettingsProps {
  /** Whether a captured `beforeinstallprompt` is ready to fire. */
  available: boolean;
  /** Fires the captured prompt. */
  promptInstall: () => void;
  /** Whether an API Key is currently stored (Story 6.1, AD-6). */
  hasApiKey: boolean;
  /** Saves `key`. A no-op on a blank/whitespace value (`src/app/use-api-key.ts`). */
  onSaveApiKey: (key: string) => void;
  /** Clears the stored key, if any. */
  onClearApiKey: () => void;
  /**
   * Whether Cloud Suggestions is on (Story 6.2, AD-6). Meaningless while
   * `hasApiKey` is `false` — the toggle is not rendered then (Boundaries).
   */
  hasCloudSuggestions: boolean;
  /** Flips Cloud Suggestions and persists the new value. */
  onToggleCloudSuggestions: () => void;
  /**
   * Why the Model Engine stopped working, if it has (Story 6.4, Story 6.5,
   * FR-11). `null` means the last attempt succeeded, or none has happened
   * yet — the two new sentences `modelEngineStatusMessages` supplies are
   * rendered only while this is non-`null`, and they disappear the moment it
   * returns to `null`, with nothing for the user to dismiss.
   */
  modelEngineFailure: PersistentFailureReason | null;
  /**
   * How many days a completed Task stays in the ordinary lists before it is
   * archived (Story 8.2, FR-16, AD-7). `DEFAULT_RETENTION_DAYS` until
   * changed.
   */
  retentionDays: number;
  /**
   * Persists a new window. A non-integer or non-positive value is rejected
   * upstream (`src/app/use-retention-days.ts`) — the field reverts to the
   * last valid value rather than keeping the rejected text on screen.
   */
  onChangeRetentionDays: (days: number) => void;
}

/**
 * The two sentences for one `PersistentFailureReason` (Story 6.5, AC 1-3): the
 * Model Engine is not being used, and the reason, worded apart from the other
 * two reasons. An exhaustive switch, so a reason added to the type without a
 * sentence here is a type error rather than a silent gap — the same contract
 * `storageFailureMessage` above already keeps for `StorageFailure`.
 */
export function modelEngineStatusMessages(reason: PersistentFailureReason): readonly [string, string] {
  const words = labels.settings.modelEngineStatus;
  switch (reason) {
    case 'invalid_key':
      return [words.notUsed, words.reasons.invalidKey];
    case 'quota_exhausted':
      return [words.notUsed, words.reasons.quotaExhausted];
    case 'org_forbids_browser':
      return [words.notUsed, words.reasons.orgForbidsBrowser];
  }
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

export function Settings({
  available,
  promptInstall,
  hasApiKey,
  onSaveApiKey,
  onClearApiKey,
  hasCloudSuggestions,
  onToggleCloudSuggestions,
  modelEngineFailure,
  retentionDays,
  onChangeRetentionDays,
}: SettingsProps) {
  const words = labels.settings;
  const readFailure = useReadFailure();
  const writeFailure = useWriteFailure();
  // Local to this field only, and never read by anything else: the typed
  // value never reaches the store, `main.tsx`, or any other surface, and it
  // is discarded the moment a save happens (Boundaries).
  const [draftKey, setDraftKey] = useState('');

  const handleSave = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSaveApiKey(draftKey);
    setDraftKey('');
  };

  // Committed on blur, not on every keystroke (Design Notes) — a draft
  // string so a partial digit never writes. Synced back to `retentionDays`
  // whenever the committed value changes elsewhere (another tab, a reload),
  // and reverted to it on an invalid commit (matrix: "Invalid input").
  const [draftRetention, setDraftRetention] = useState<string>(() => String(retentionDays));
  useEffect(() => {
    setDraftRetention(String(retentionDays));
  }, [retentionDays]);

  const handleRetentionBlur = (): void => {
    const parsed = Number(draftRetention);
    if (isValidRetentionDays(parsed)) {
      onChangeRetentionDays(parsed);
    } else {
      // Rejected: the field shows the last valid value again, never the
      // rejected text (Boundaries).
      setDraftRetention(String(retentionDays));
    }
  };

  return (
    <section data-surface="settings" className="flex flex-1 flex-col">
      <div
        data-settings="sections"
        className="mt-group-gap-min border-t-[1.2px] border-rule-strong"
      >
        {/* Engine status — always present, never framed as an error (AC 1, AC 2). */}
        <Section heading={words.headings.engine}>
          <p>{hasApiKey ? words.engineStatus.keyStored : words.engineStatus.noKeyConfigured}</p>
          {/*
            The Model Engine's persistent-failure status (Story 6.5, AC 1-4,
            AC 6) — two plain-fact sentences, rendered only while a failure is
            recorded, and gone the instant it clears to `null` (nothing to
            dismiss). This is the only place in the product either sentence
            is ever rendered.
          */}
          {modelEngineFailure !== null &&
            modelEngineStatusMessages(modelEngineFailure).map((sentence) => <p key={sentence}>{sentence}</p>)}
          <p>{words.engineStatus.ruleEngineServing}</p>
          {hasApiKey ? (
            <button
              type="button"
              data-action="clear-api-key"
              onClick={onClearApiKey}
              className={`h-button-height-max shrink-0 cursor-pointer border border-ink bg-surface px-group-gap-min ${APPARATUS} text-apparatus tracking-apparatus-min text-ink outline-offset-2 outline-ink focus-visible:outline-2`}
            >
              {words.apiKey.clearAction}
            </button>
          ) : (
            <form onSubmit={handleSave} className="flex items-center gap-group-gap-min">
              <input
                type="password"
                data-field="api-key"
                autoComplete="off"
                aria-label={words.apiKey.fieldLabel}
                value={draftKey}
                onChange={(event) => setDraftKey(event.target.value)}
                className="h-button-height-max flex-1 border border-ink bg-surface px-group-gap-min font-family-body font-body text-body text-ink outline-offset-2 outline-ink focus-visible:outline-2"
              />
              <button
                type="submit"
                data-action="save-api-key"
                className={`h-button-height-max shrink-0 cursor-pointer border border-ink bg-surface px-group-gap-min ${APPARATUS} text-apparatus tracking-apparatus-min text-ink outline-offset-2 outline-ink focus-visible:outline-2`}
              >
                {words.apiKey.saveAction}
              </button>
            </form>
          )}
          {/*
            Cloud Suggestions — rendered only once a key is stored, regardless
            of its own current value (Story 6.2, AC 1, AC 2). Gated on
            `hasApiKey`, not on `mayUseModelEngine`: whether the control
            renders and whether a call is allowed are different questions
            that only agree today because consent defaults off (Design
            Notes).
          */}
          {hasApiKey && (
            <div className="flex flex-col gap-[3px]" data-control="cloud-suggestions">
              <div className="flex items-center gap-group-gap-min">
                {/*
                  No separate `aria-label`: the visible text already carries
                  both the control's name and its state word, so it *is* the
                  accessible name — the same reasoning `CLEAR DATE` and
                  `CONFIRM DELETE` use elsewhere, and the only way to avoid
                  `axe-core`'s `label-content-name-mismatch` on a button whose
                  rendered text changes with state.
                */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={hasCloudSuggestions}
                  data-action="toggle-cloud-suggestions"
                  onClick={onToggleCloudSuggestions}
                  className={`h-button-height-max shrink-0 cursor-pointer rounded-toggle border border-ink px-group-gap-min outline-offset-2 outline-ink focus-visible:outline-2 ${
                    hasCloudSuggestions ? 'bg-ink text-surface' : 'bg-surface text-ink'
                  } ${APPARATUS} text-apparatus tracking-apparatus-min`}
                >
                  {words.cloudSuggestions.label}:{' '}
                  {hasCloudSuggestions ? words.cloudSuggestions.on : words.cloudSuggestions.off}
                </button>
              </div>
              <p>{words.cloudSuggestions.disclosure}</p>
            </div>
          )}
        </Section>

        {/*
          The retention window (Story 8.2, FR-16, AD-7) — a plain native
          number input, committed on blur like the key field's commit on
          submit, keeping the same idiom without introducing a new
          committing pattern (Design Notes).

          Deliberately **not** gated on `hasApiKey`, unlike Cloud
          Suggestions above: the retention window is read and written
          through `todo.settings.v1` the same way, but it has no
          dependency on an API Key at all — nothing about it calls the
          Model Engine or needs one configured, so there is no condition
          under which it would make sense to hide it.
        */}
        <Section heading={words.headings.retention}>
          <p>{words.retention.description}</p>
          <div className="flex items-center gap-group-gap-min">
            <input
              type="number"
              min={1}
              step={1}
              data-field="retention-days"
              aria-label={words.retention.fieldLabel}
              value={draftRetention}
              onChange={(event) => setDraftRetention(event.target.value)}
              onBlur={handleRetentionBlur}
              className="h-button-height-max w-[72px] border border-ink bg-surface px-group-gap-min font-family-body font-body text-body text-ink outline-offset-2 outline-ink focus-visible:outline-2"
            />
          </div>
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
