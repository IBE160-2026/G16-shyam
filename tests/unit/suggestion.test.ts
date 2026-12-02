import { describe, expect, it } from 'vitest';
import {
  boundModelSuggestion,
  mayUseModelEngine,
  maySuggestAgain,
  mergeFreshSuggestion,
  type EngineResult,
  type Suggestion,
  type TaskSuggestion,
} from '../../src/core/suggestion';
import { createTask, type Task } from '../../src/core/task';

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
    const persistent: EngineResult = { ok: false, kind: 'persistent', reason: 'invalid_key' };
    expect([ok.ok, transient.ok, persistent.ok]).toEqual([true, false, false]);
  });
});

/**
 * `mergeFreshSuggestion` (Story 8.1, AC 4, AC 6): the I/O matrix's own two
 * rows — a `punched` control survives untouched, and a struck control key
 * never comes back `open` — plus the ordinary "no prior Suggestion" and
 * "neither punched nor struck" cases.
 */
describe('mergeFreshSuggestion (Story 8.1)', () => {
  const fresh: Suggestion = { tags: ['work'], priority: 'low', summary: 'Fresh summary', engine: 'model' };

  it('keeps a punched control verbatim, dropping the fresh value for that key', () => {
    const existing: TaskSuggestion = {
      engine: 'rule',
      tags: { value: ['school'], state: 'open' },
      priority: { value: 'high', state: 'punched' },
      summary: { value: 'Old summary', state: 'open' },
    };
    const merged = mergeFreshSuggestion(existing, fresh, []);
    expect(merged.priority).toEqual({ value: 'high', state: 'punched' });
  });

  it('gives a struck control key the fresh value, but moves it straight to struck, never open', () => {
    const merged = mergeFreshSuggestion(null, fresh, ['summary']);
    expect(merged.summary).toEqual({ value: 'Fresh summary', state: 'struck' });
  });

  it('gives every other key the fresh value, open', () => {
    const merged = mergeFreshSuggestion(null, fresh, ['summary']);
    expect(merged.tags).toEqual({ value: ['work'], state: 'open' });
    expect(merged.priority).toEqual({ value: 'low', state: 'open' });
  });

  it('carries the fresh engine, not the prior Suggestion\'s', () => {
    const existing: TaskSuggestion = {
      engine: 'rule',
      tags: { value: [], state: 'open' },
      priority: { value: 'medium', state: 'open' },
      summary: { value: '', state: 'open' },
    };
    expect(mergeFreshSuggestion(existing, fresh, []).engine).toBe('model');
  });

  it('with no prior Suggestion, every control is fresh and open except struck keys', () => {
    const merged = mergeFreshSuggestion(null, fresh, ['tags']);
    expect(merged).toEqual({
      engine: 'model',
      tags: { value: ['work'], state: 'struck' },
      priority: { value: 'low', state: 'open' },
      summary: { value: 'Fresh summary', state: 'open' },
    });
  });
});

/**
 * `maySuggestAgain` (Story 8.1, AC 2): the I/O matrix's "not yet eligible" and
 * eligible rows.
 */
describe('maySuggestAgain (Story 8.1)', () => {
  function withSuggestion(suggestion: TaskSuggestion | null, textAtLastSuggestion: string | null = null): Task {
    return { ...createTask('id-1', 'Pay rent'), suggestion, textAtLastSuggestion };
  }

  const openSuggestion: TaskSuggestion = {
    engine: 'rule',
    tags: { value: [], state: 'open' },
    priority: { value: 'medium', state: 'open' },
    summary: { value: '', state: 'open' },
  };

  it('is true when there is no Suggestion yet', () => {
    expect(maySuggestAgain(withSuggestion(null))).toBe(true);
  });

  it('is false when nothing was struck and the text has not moved', () => {
    const task = withSuggestion(openSuggestion, 'Pay rent');
    expect(maySuggestAgain(task)).toBe(false);
  });

  it('is false when textAtLastSuggestion is null, even with an open Suggestion', () => {
    // `null` means "never requested" for a Task created before Story 8.1,
    // which is a different thing from "edited since" — there is nothing to
    // compare against yet.
    expect(maySuggestAgain(withSuggestion(openSuggestion, null))).toBe(false);
  });

  it('is true when any control is struck', () => {
    const struck: TaskSuggestion = { ...openSuggestion, tags: { value: [], state: 'struck' } };
    expect(maySuggestAgain(withSuggestion(struck, 'Pay rent'))).toBe(true);
  });

  it('is true when the task text has moved since the last Suggestion', () => {
    // `withSuggestion` builds a Task whose own `text` is always 'Pay rent'
    // (`createTask`'s own argument); a different `textAtLastSuggestion` is
    // exactly "edited since".
    const task = withSuggestion(openSuggestion, 'An earlier version of the sentence');
    expect(maySuggestAgain(task)).toBe(true);
  });

  it('is false when a control is punched and the text has not moved', () => {
    const punched: TaskSuggestion = { ...openSuggestion, summary: { value: 'x', state: 'punched' } };
    expect(maySuggestAgain(withSuggestion(punched, 'Pay rent'))).toBe(false);
  });
});
