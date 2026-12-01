import { useCallback, useState } from 'react';
import type { SettingsStorage } from '../ports/storage';

/**
 * The user's consent to Cloud Suggestions, as a boolean (Story 6.2, AD-6).
 *
 * **Why this lives in `src/app/` and not `src/core/`.** It holds React state
 * and is constructed from a storage port, the same reason
 * `src/app/use-api-key.ts` lives here rather than under `core/` (AD-1).
 *
 * **Why a sibling hook rather than routing through `app/store.tsx`'s
 * reducer, or through `useApiKey`.** `todo.settings.v1` is a document of its
 * own, independent of both the task document and the key — and the whole
 * point of Story 6.1 AC 5 ("saving a key never enables this") is that saving
 * a key and toggling consent are two code paths that cannot touch each
 * other's storage. A third hook over a third port, constructed the same way
 * `useApiKey` already is, keeps that true by construction.
 *
 * **Never reads or writes `mayUseModelEngine` itself.** This hook only
 * exposes the raw flag; the gate that combines it with `hasKey` is Story
 * 6.3/6.4's caller, not this hook's job (Boundaries).
 */
export interface UseCloudSuggestions {
  /** Whether Cloud Suggestions is currently on. */
  readonly enabled: boolean;
  /** Flips it, and persists the new value. */
  readonly toggle: () => void;
}

/**
 * Reads the initial value once, from `storage.readCloudSuggestions()`, and
 * exposes `toggle` to flip it — the same shape `useApiKey` exposes for a
 * different port.
 */
export function useCloudSuggestions(storage: SettingsStorage): UseCloudSuggestions {
  const [enabled, setEnabled] = useState<boolean>(() => storage.readCloudSuggestions());

  const toggle = useCallback((): void => {
    setEnabled((previous) => {
      const next = !previous;
      storage.writeCloudSuggestions(next);
      return next;
    });
  }, [storage]);

  return { enabled, toggle };
}
