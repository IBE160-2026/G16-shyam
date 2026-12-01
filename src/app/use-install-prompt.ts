import { useCallback, useEffect, useState } from 'react';

/**
 * The install prompt, captured once at the composition root (Story 2.6, AC 3).
 *
 * **Why this lives in `src/app/` and not `src/core/`.** It touches `window`
 * directly — AD-1 bans that under `core/`, not here.
 *
 * **Why it is captured at the composition root rather than inside Settings.**
 * `beforeinstallprompt` fires once, early, and only ever once per session
 * before the app decides whether to show its own UI for it. If this hook were
 * instantiated inside `Settings.tsx`, the event would fire — and be lost, since
 * nothing called `preventDefault()` in time — while the user is still on
 * Today, and the browser's own automatic mini-infobar would appear outside
 * Settings, which is exactly what AC 3's "never interrupted into the flow"
 * forbids. `src/main.tsx` mounts this once in `App()` and hands the result down
 * as props, the same shape `today` already uses to reach every surface that
 * needs it.
 */

/**
 * The event this product's single target browser (Chromium) dispatches before
 * showing its own install UI. Not part of the DOM lib typings, so it is named
 * here rather than imported.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

export interface InstallPrompt {
  /** Whether an install offer is available to make right now. */
  readonly available: boolean;
  /** Fires the captured prompt. A no-op once none is held. */
  readonly promptInstall: () => void;
}

/**
 * Captures `beforeinstallprompt`, suppresses the browser's own automatic
 * prompt globally, and exposes a way to fire it later from Settings.
 *
 * `promptInstall` clears the held event immediately after calling it, so the
 * matrix row "button is not offered again once consumed" holds without a
 * second state. `appinstalled` clears it too, for the case the user installs
 * through a path this app offered no button for.
 */
export function useInstallPrompt(): InstallPrompt {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstallPrompt = (nativeEvent: Event): void => {
      // Synchronous, inside the listener: this is what keeps the browser's own
      // install interstitial from ever appearing outside Settings.
      nativeEvent.preventDefault();
      setEvent(nativeEvent as BeforeInstallPromptEvent);
    };
    const onAppInstalled = (): void => {
      setEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = useCallback((): void => {
    if (event === null) return;
    void event.prompt();
    setEvent(null);
  }, [event]);

  return { available: event !== null, promptInstall };
}
