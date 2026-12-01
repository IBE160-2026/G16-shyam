import { describe, expect, test } from 'vitest';
import { storageFailureMessage } from '../../src/ui/settings/Settings';
import { labels } from '../../src/ui/labels';

/**
 * `storageFailureMessage`, directly (Story 2.6, AC 4).
 *
 * A pure, deterministic string mapping with no DOM involved, so it is
 * exercised here rather than only through `tests/e2e/settings.spec.ts`,
 * which cannot inject a failing storage adapter into a real browser run.
 */
describe('storageFailureMessage (Story 2.6, AC 4)', () => {
  test('unavailable maps to the unavailable sentence', () => {
    expect(storageFailureMessage('unavailable')).toBe(labels.settings.storageStatus.unavailable);
  });

  test('quota-exceeded maps to the quota sentence', () => {
    expect(storageFailureMessage('quota-exceeded')).toBe(
      labels.settings.storageStatus.quotaExceeded,
    );
  });

  test('unreadable maps to the unreadable sentence', () => {
    expect(storageFailureMessage('unreadable')).toBe(labels.settings.storageStatus.unreadable);
  });
});
