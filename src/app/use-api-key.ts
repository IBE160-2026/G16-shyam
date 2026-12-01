import { useCallback, useState } from 'react';
import type { ApiKeyStorage } from '../ports/storage';

/**
 * The presence of the user's own Anthropic API Key, as a boolean — never the
 * key itself (Story 6.1, AD-6, AD-8).
 *
 * **Why this lives in `src/app/` and not `src/core/`.** It holds React state
 * and is constructed from a storage port, the same reason
 * `src/app/use-install-prompt.ts` lives here rather than under `core/`
 * (AD-1).
 *
 * **Why a sibling hook rather than routing through `app/store.tsx`'s
 * reducer.** The task reducer's whole contract is "the only writer to
 * `TaskStorage`", compared by reference on `tasks` (AD-6/AD-7). Threading the
 * key through it would mean either a second storage port reached from
 * inside the reducer, or a `tasks`-shaped no-op action that exists only to
 * avoid touching `tasks`. A sibling hook, constructed the same way
 * `useInstallPrompt` already is, keeps the two concerns apart by
 * construction: it is physically impossible for saving a key to also
 * serialize `tasks`.
 *
 * **Never stores the key value itself in React state.** `hasKey` is the only
 * state this hook holds; the string passes straight through to
 * `storage.writeKey` and is never read back from here.
 */
export interface UseApiKey {
  /** Whether an API Key is currently stored. */
  readonly hasKey: boolean;
  /**
   * Saves `key`. A blank or whitespace-only value is a no-op: nothing is
   * written, and `hasKey` does not change (matrix: "Save an empty/whitespace
   * key").
   */
  readonly saveKey: (key: string) => void;
  /** Clears the stored key, if any. */
  readonly clearKey: () => void;
}

/**
 * Whether `key` is worth saving — exported so `tests/unit/use-api-key.test.ts`
 * can pin the no-op rule (matrix: "Save an empty/whitespace key") without
 * rendering the hook. This project has no DOM-rendering test harness
 * (`vitest.config.ts`'s `test.environment` is `'node'`, deliberately, so
 * `browserStorage()`'s "no `localStorage`" case stays genuine) — so the one
 * decision inside `saveKey` that is not "call the port and flip the flag"
 * is pulled out as a pure, directly testable predicate.
 */
export function isBlankKey(key: string): boolean {
  return key.trim() === '';
}

/**
 * Reads the initial presence once, from `storage.readKey()`, and exposes
 * `saveKey`/`clearKey` to flip it — the same shape `useInstallPrompt` exposes
 * for a different port.
 */
export function useApiKey(storage: ApiKeyStorage): UseApiKey {
  const [hasKey, setHasKey] = useState<boolean>(() => storage.readKey() !== null);

  const saveKey = useCallback(
    (key: string): void => {
      // Blank or whitespace-only: treated as no-op (matrix row "Save an
      // empty/whitespace key") rather than writing an empty string that would
      // make `readKey() !== null` lie about whether a key is configured.
      if (isBlankKey(key)) return;
      storage.writeKey(key);
      setHasKey(true);
    },
    [storage],
  );

  const clearKey = useCallback((): void => {
    storage.clearKey();
    setHasKey(false);
  }, [storage]);

  return { hasKey, saveKey, clearKey };
}
