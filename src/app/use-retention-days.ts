import { useCallback, useState } from 'react';
import type { SettingsStorage } from '../ports/storage';

/**
 * The retention window, in days, before a completed Task is archived (Story
 * 8.2, FR-16, AD-7).
 *
 * **Why this lives in `src/app/` and not `src/core/`.** It holds React state
 * and is constructed from a storage port, the same reason
 * `src/app/use-cloud-suggestions.ts` lives here rather than under `core/`
 * (AD-1).
 *
 * **Why a sibling hook rather than routing through `app/store.tsx`'s
 * reducer.** `retentionDays` is a setting, not a Task field — the same
 * `todo.settings.v1` document `useCloudSuggestions` already reads and writes,
 * independent of the task document (Boundaries).
 *
 * **No sweep, no migration.** Changing `days` writes only the settings
 * document; every Task's archived status is recomputed from this value on
 * the next render by `isArchived`, which already takes it as a plain
 * argument (Design Notes).
 */
export interface UseRetentionDays {
  /** The configured window, in days. `DEFAULT_RETENTION_DAYS` until changed. */
  readonly days: number;
  /**
   * Persists `days` and updates the live value. A non-integer or
   * non-positive value is rejected by the storage port and this hook's state
   * is left unchanged — the control's own invalid input never reaches the
   * rest of the app (matrix: "Invalid input").
   */
  readonly setDays: (days: number) => void;
}

/**
 * Reads the initial value once, from `storage.readRetentionDays()`, and
 * exposes `setDays` to change it — the same shape `useCloudSuggestions`
 * exposes for the other field on this document.
 */
export function useRetentionDays(storage: SettingsStorage): UseRetentionDays {
  const [days, setDaysState] = useState<number>(() => storage.readRetentionDays());

  const setDays = useCallback(
    (next: number): void => {
      // `writeRetentionDays` is the one place invalid input is rejected
      // (Boundaries) — re-reading after the call keeps this hook's state in
      // agreement with what was actually stored, whether the write took or
      // was refused.
      storage.writeRetentionDays(next);
      setDaysState(storage.readRetentionDays());
    },
    [storage],
  );

  return { days, setDays };
}
