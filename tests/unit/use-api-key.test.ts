import { describe, expect, it } from 'vitest';
import { isBlankKey } from '../../src/app/use-api-key';

/**
 * `isBlankKey`, directly (Story 6.1, matrix row "Save an empty/whitespace
 * key").
 *
 * `useApiKey` itself calls `useState`/`useCallback` and cannot be invoked
 * outside a React render — there is no DOM-rendering test harness in this
 * project (`vitest.config.ts` runs `tests/unit/**` in the `'node'`
 * environment on purpose, so `local-storage.test.ts`'s "no `localStorage`"
 * case stays genuine rather than seeing jsdom's). The one piece of decision
 * logic inside the hook — whether a typed value is worth saving — is pulled
 * out as this pure predicate so it has a test with no DOM involved; the
 * hook's wiring around it (`hasKey` flipping, `storage.writeKey`/`clearKey`
 * being called) is exercised in a real browser by `tests/e2e/settings.spec.ts`.
 */
describe('isBlankKey (Story 6.1)', () => {
  it('is blank for an empty string', () => {
    expect(isBlankKey('')).toBe(true);
  });

  it('is blank for whitespace only', () => {
    expect(isBlankKey('   ')).toBe(true);
    expect(isBlankKey('\t\n  ')).toBe(true);
  });

  it('is not blank for a real key, even with surrounding whitespace', () => {
    expect(isBlankKey('sk-ant-example-key')).toBe(false);
    expect(isBlankKey('  sk-ant-example-key  ')).toBe(false);
  });
});
