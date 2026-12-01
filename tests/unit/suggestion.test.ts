import { describe, expect, it } from 'vitest';
import { mayUseModelEngine } from '../../src/core/suggestion';

/**
 * `mayUseModelEngine` (Story 6.2, AD-3): the one pure gate, exercised through
 * its full truth table. No production caller exists yet (Story 6.3/6.4's
 * job), so this is the only place it is read.
 */
describe('mayUseModelEngine (Story 6.2)', () => {
  it('is true only when both a key is stored and Cloud Suggestions is on', () => {
    expect(mayUseModelEngine(true, true)).toBe(true);
  });

  it('is false with a key but Cloud Suggestions off', () => {
    expect(mayUseModelEngine(true, false)).toBe(false);
  });

  it('is false with Cloud Suggestions on but no key', () => {
    expect(mayUseModelEngine(false, true)).toBe(false);
  });

  it('is false with neither', () => {
    expect(mayUseModelEngine(false, false)).toBe(false);
  });
});
