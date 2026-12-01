import { describe, expect, it } from 'vitest';
import { boundModelSuggestion, mayUseModelEngine, type EngineResult } from '../../src/core/suggestion';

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

/**
 * `boundModelSuggestion` (Story 6.3, AD-4): every bounding rule the I/O
 * matrix names, exercised directly against the pure function — no network,
 * no adapter, no zod parse in the way.
 */
describe('boundModelSuggestion (Story 6.3)', () => {
  it('lowercases every Tag and drops one out of the four-Tag vocabulary', () => {
    const suggestion = boundModelSuggestion({ tags: ['SCHOOL', 'urgent'], priority: 'High', summary: 'x' });
    expect(suggestion.tags).toEqual(['school']);
  });

  it('keeps every Tag it recognises, in table order, regardless of input order', () => {
    const suggestion = boundModelSuggestion({
      tags: ['PERSONAL', 'work', 'School'],
      priority: 'medium',
      summary: 'x',
    });
    expect(suggestion.tags).toEqual(['school', 'work', 'personal']);
  });

  it('drops an empty or entirely out-of-vocabulary Tag list to an empty list', () => {
    expect(boundModelSuggestion({ tags: [], priority: 'medium', summary: 'x' }).tags).toEqual([]);
    expect(boundModelSuggestion({ tags: ['urgent', 'soon'], priority: 'medium', summary: 'x' }).tags).toEqual([]);
  });

  it('matches a Priority case-insensitively', () => {
    expect(boundModelSuggestion({ tags: [], priority: 'High', summary: 'x' }).priority).toBe('high');
    expect(boundModelSuggestion({ tags: [], priority: 'LOW', summary: 'x' }).priority).toBe('low');
    expect(boundModelSuggestion({ tags: [], priority: 'Medium', summary: 'x' }).priority).toBe('medium');
  });

  it('defaults an unrecognised Priority to medium', () => {
    expect(boundModelSuggestion({ tags: [], priority: 'urgent', summary: 'x' }).priority).toBe('medium');
    expect(boundModelSuggestion({ tags: [], priority: '', summary: 'x' }).priority).toBe('medium');
  });

  it('caps an overlong Summary at SUMMARY_MAX_LENGTH, on a word boundary', () => {
    const overlong = `${'word '.repeat(40).trim()}`; // well past 80 characters
    const suggestion = boundModelSuggestion({ tags: [], priority: 'medium', summary: overlong });
    expect(suggestion.summary.length).toBeLessThanOrEqual(80);
    expect(overlong.startsWith(suggestion.summary)).toBe(true);
  });

  it('leaves a short Summary untouched', () => {
    const suggestion = boundModelSuggestion({ tags: [], priority: 'medium', summary: 'Buy milk' });
    expect(suggestion.summary).toBe('Buy milk');
  });

  it('always tags the result engine: model', () => {
    const suggestion = boundModelSuggestion({ tags: ['work'], priority: 'high', summary: 'x' });
    expect(suggestion.engine).toBe('model');
  });
});

/**
 * `EngineResult` (Story 6.3, AD-4): a structural check that the whole union
 * — including the two members this story never produces — actually
 * compiles and constructs, the same precedent `suggestion/requested` already
 * set by sitting unused since Epic 2.
 */
describe('EngineResult (Story 6.3)', () => {
  it('admits an ok result, a transient failure, and a persistent failure with a reason', () => {
    const ok: EngineResult = {
      ok: true,
      suggestion: { tags: [], priority: 'medium', summary: 'x', engine: 'model' },
      engine: 'model',
    };
    const transient: EngineResult = { ok: false, kind: 'transient' };
    const persistent: EngineResult = { ok: false, kind: 'persistent', reason: 'unauthorized' };
    expect([ok.ok, transient.ok, persistent.ok]).toEqual([true, false, false]);
  });
});
