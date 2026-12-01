import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { createAnthropicEngine } from '../../src/adapters/anthropic-engine';
import { MODEL_ENGINE_CALL_SHAPE } from '../../src/core/constants';

/**
 * The Model Engine adapter (Story 6.3, AD-4, AD-11, AD-14): proves every
 * `propose` outcome the I/O matrix names, through the `clientFor` seam —
 * never a real `Anthropic` client, never a network call.
 */

/** A fake client whose `messages.parse` is the one stub each test supplies. */
function fakeClient(parse: (params: Record<string, unknown>) => Promise<unknown>): Pick<Anthropic, 'messages'> {
  return { messages: { parse } } as unknown as Pick<Anthropic, 'messages'>;
}

describe('createAnthropicEngine (Story 6.3)', () => {
  it('a successful, schema-valid response becomes ok: true with bounding applied', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => ({
        stop_reason: 'end_turn',
        parsed_output: { tags: ['SCHOOL', 'urgent'], priority: 'High', summary: 'x' },
      })),
    );

    const result = await engine.propose('Submit assignment', 'sk-fake');
    expect(result).toEqual({
      ok: true,
      suggestion: { tags: ['school'], priority: 'high', summary: 'x', engine: 'model' },
      engine: 'model',
    });
  });

  it('a thrown error becomes ok: false, kind: transient', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => {
        throw new Error('network down');
      }),
    );

    const result = await engine.propose('Submit assignment', 'sk-fake');
    expect(result).toEqual({ ok: false, kind: 'transient' });
  });

  it('a non-end_turn stop_reason becomes ok: false, kind: transient', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => ({
        stop_reason: 'max_tokens',
        parsed_output: { tags: [], priority: 'medium', summary: 'x' },
      })),
    );

    const result = await engine.propose('Submit assignment', 'sk-fake');
    expect(result).toEqual({ ok: false, kind: 'transient' });
  });

  it('a null parsed_output becomes ok: false, kind: transient', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => ({ stop_reason: 'end_turn', parsed_output: null })),
    );

    const result = await engine.propose('Submit assignment', 'sk-fake');
    expect(result).toEqual({ ok: false, kind: 'transient' });
  });

  it('calls clientFor with the apiKey it was given', async () => {
    const seen: string[] = [];
    const engine = createAnthropicEngine((apiKey) => {
      seen.push(apiKey);
      return fakeClient(async () => ({ stop_reason: 'end_turn', parsed_output: null }));
    });

    await engine.propose('text', 'sk-the-one-key');
    expect(seen).toEqual(['sk-the-one-key']);
  });

  it('the request carries MODEL_ENGINE_CALL_SHAPE and no temperature/top_p/top_k/effort/thinking', async () => {
    const captured: { params: Record<string, unknown> | null } = { params: null };
    const engine = createAnthropicEngine(() =>
      fakeClient(async (params) => {
        captured.params = params;
        return { stop_reason: 'end_turn', parsed_output: { tags: [], priority: 'medium', summary: 'x' } };
      }),
    );

    await engine.propose('Submit assignment', 'sk-fake');

    const seenParams = captured.params;
    expect(seenParams).not.toBeNull();
    expect(seenParams?.model).toBe(MODEL_ENGINE_CALL_SHAPE.model);
    expect(seenParams?.max_tokens).toBe(MODEL_ENGINE_CALL_SHAPE.max_tokens);
    for (const forbidden of ['temperature', 'top_p', 'top_k', 'effort', 'thinking']) {
      expect(seenParams, `must not carry ${forbidden}`).not.toHaveProperty(forbidden);
    }
  });

  it('exactly one call per propose invocation', async () => {
    let calls = 0;
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => {
        calls += 1;
        return { stop_reason: 'end_turn', parsed_output: { tags: [], priority: 'medium', summary: 'x' } };
      }),
    );

    await engine.propose('Submit assignment', 'sk-fake');
    expect(calls).toBe(1);
  });
});
