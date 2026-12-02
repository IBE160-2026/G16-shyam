import { describe, expect, it } from 'vitest';
import {
  mayAttemptModelEngine,
  resolveModelSuggestion,
  toTaskSuggestion,
} from '../../src/app/suggestion-service';
import type { ApiKeyStorage, SettingsStorage } from '../../src/ports/storage';
import { DEFAULT_RETENTION_DAYS } from '../../src/core/constants';
import type { SuggestionEngine } from '../../src/ports/suggestion-engine';
import type { EngineResult, Suggestion, TaskSuggestion } from '../../src/core/suggestion';

/** A fake `ApiKeyStorage` that answers with whatever `key` is set to. */
function fakeApiKeyStorage(key: string | null): ApiKeyStorage {
  return {
    readKey: () => key,
    writeKey: () => undefined,
    clearKey: () => undefined,
  };
}

/**
 * A fake `SettingsStorage` that answers with whatever `enabled` is set to.
 * `retentionDays` is not exercised by this file's tests (Story 8.2's own
 * unit coverage lives in `local-storage.test.ts`), but the fake has to
 * satisfy the port's full shape.
 */
function fakeSettingsStorage(enabled: boolean): SettingsStorage {
  return {
    readCloudSuggestions: () => enabled,
    writeCloudSuggestions: () => undefined,
    readRetentionDays: () => DEFAULT_RETENTION_DAYS,
    writeRetentionDays: () => undefined,
  };
}

/** A fake `SuggestionEngine` that records every `propose` call and answers with `result`. */
function fakeEngine(result: EngineResult): { engine: SuggestionEngine; calls: Array<[string, string]> } {
  const calls: Array<[string, string]> = [];
  return {
    calls,
    engine: {
      async propose(text: string, apiKey: string): Promise<EngineResult> {
        calls.push([text, apiKey]);
        return result;
      },
    },
  };
}

const FALLBACK: TaskSuggestion = {
  engine: 'rule',
  tags: { value: ['school'], state: 'open' },
  priority: { value: 'medium', state: 'open' },
  summary: { value: 'Submit assignment', state: 'open' },
};

/**
 * `mayAttemptModelEngine` (Story 6.3, AD-3): the gate, read through both
 * ports fresh, across the four `(hasKey, cloudSuggestions)` combinations.
 */
describe('mayAttemptModelEngine (Story 6.3)', () => {
  it('is true with a key and consent', () => {
    expect(mayAttemptModelEngine(fakeApiKeyStorage('sk-key'), fakeSettingsStorage(true))).toBe(true);
  });

  it('is false with a key but no consent', () => {
    expect(mayAttemptModelEngine(fakeApiKeyStorage('sk-key'), fakeSettingsStorage(false))).toBe(false);
  });

  it('is false with consent but no key', () => {
    expect(mayAttemptModelEngine(fakeApiKeyStorage(null), fakeSettingsStorage(true))).toBe(false);
  });

  it('is false with neither', () => {
    expect(mayAttemptModelEngine(fakeApiKeyStorage(null), fakeSettingsStorage(false))).toBe(false);
  });

  it('reads both ports fresh on every call, not once', () => {
    let key: string | null = null;
    const apiKeyStorage: ApiKeyStorage = {
      readKey: () => key,
      writeKey: () => undefined,
      clearKey: () => undefined,
    };
    const settingsStorage = fakeSettingsStorage(true);

    expect(mayAttemptModelEngine(apiKeyStorage, settingsStorage)).toBe(false);
    key = 'sk-now-present';
    expect(mayAttemptModelEngine(apiKeyStorage, settingsStorage)).toBe(true);
  });
});

/**
 * `resolveModelSuggestion` (Story 6.3/6.4, AD-4, AD-14): exactly one
 * `propose` call, the Model Engine's own Suggestion on `ok: true`, and the
 * untouched fallback on any `ok: false` — paired with how
 * `modelEngineFailure` should move (Story 6.4's `ModelEngineOutcome`).
 */
describe('resolveModelSuggestion (Story 6.3/6.4)', () => {
  it('returns the Model Engine Suggestion, wrapped, and failureUpdate: clear, on success', async () => {
    const suggestion: Suggestion = { tags: ['work'], priority: 'high', summary: 'Call the boss', engine: 'model' };
    const { engine, calls } = fakeEngine({ ok: true, suggestion, engine: 'model' });

    const result = await resolveModelSuggestion(engine, 'sk-fake', 'Call the boss', FALLBACK);

    expect(result).toEqual({ suggestion: toTaskSuggestion(suggestion), failureUpdate: 'clear' });
    expect(calls).toEqual([['Call the boss', 'sk-fake']]);
  });

  it('returns the fallback and failureUpdate: unchanged on a transient failure', async () => {
    const { engine } = fakeEngine({ ok: false, kind: 'transient' });
    const result = await resolveModelSuggestion(engine, 'sk-fake', 'text', FALLBACK);
    expect(result.suggestion).toBe(FALLBACK);
    expect(result.failureUpdate).toBe('unchanged');
  });

  it('returns the fallback and failureUpdate equal to the reason on a persistent failure', async () => {
    const { engine } = fakeEngine({ ok: false, kind: 'persistent', reason: 'invalid_key' });
    const result = await resolveModelSuggestion(engine, 'sk-fake', 'text', FALLBACK);
    expect(result.suggestion).toBe(FALLBACK);
    expect(result.failureUpdate).toBe('invalid_key');
  });

  it('calls propose exactly once', async () => {
    const { engine, calls } = fakeEngine({ ok: false, kind: 'transient' });
    await resolveModelSuggestion(engine, 'sk-fake', 'text', FALLBACK);
    expect(calls).toHaveLength(1);
  });
});
