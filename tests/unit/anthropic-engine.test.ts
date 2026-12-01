import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { createAnthropicEngine, classifyFailure } from '../../src/adapters/anthropic-engine';
import { MODEL_ENGINE_CALL_SHAPE, MODEL_ENGINE_TIMEOUT_MS } from '../../src/core/constants';

/**
 * The Model Engine adapter (Story 6.3/6.4, AD-4, AD-5, AD-11, AD-14): proves
 * every `propose` outcome the I/O matrix names, through the `clientFor` seam
 * — never a real `Anthropic` client, never a network call.
 */

/** A fake client whose `messages.parse` is the one stub each test supplies. */
function fakeClient(
  parse: (params: Record<string, unknown>, options?: Record<string, unknown>) => Promise<unknown>,
): Pick<Anthropic, 'messages'> {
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

  it('passes MODEL_ENGINE_TIMEOUT_MS as the request options argument to .parse (Story 6.4, AD-5)', async () => {
    const captured: { options: Record<string, unknown> | null } = { options: null };
    const engine = createAnthropicEngine(() =>
      fakeClient(async (_params, options) => {
        captured.options = options ?? null;
        return { stop_reason: 'end_turn', parsed_output: { tags: [], priority: 'medium', summary: 'x' } };
      }),
    );

    await engine.propose('Submit assignment', 'sk-fake');

    expect(captured.options).not.toBeNull();
    expect(captured.options?.timeout).toBe(MODEL_ENGINE_TIMEOUT_MS);
  });
});

/**
 * `classifyFailure` (Story 6.4, AD-4): the Boundaries' classification rules,
 * exercised directly against the installed SDK's own typed error classes —
 * no network call, no real `Anthropic` client.
 */
describe('classifyFailure (Story 6.4)', () => {
  it('a thrown PaymentRequiredError classifies as persistent/quota_exhausted', () => {
    const error = new Anthropic.PaymentRequiredError(402, { error: { message: 'insufficient credit' } }, undefined, new Headers());
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'persistent', reason: 'quota_exhausted' });
  });

  it('a thrown AuthenticationError with a plain message classifies as persistent/invalid_key', () => {
    const error = new Anthropic.AuthenticationError(401, { error: { message: 'invalid x-api-key' } }, undefined, new Headers());
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'persistent', reason: 'invalid_key' });
  });

  it('an AuthenticationError whose apiMessage mentions "organization" classifies as persistent/org_forbids_browser', () => {
    const error = new Anthropic.AuthenticationError(
      401,
      { error: { message: "Your organization's policy forbids direct browser access to the API" } },
      undefined,
      new Headers(),
    );
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'persistent', reason: 'org_forbids_browser' });
  });

  it('a thrown RateLimitError still classifies as transient', () => {
    const error = new Anthropic.RateLimitError(429, { error: { message: 'rate limited' } }, undefined, new Headers());
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'transient' });
  });

  it('any other thrown error still classifies as transient', () => {
    expect(classifyFailure(new Error('network down'))).toEqual({ ok: false, kind: 'transient' });
    expect(classifyFailure(new Anthropic.APIConnectionTimeoutError())).toEqual({ ok: false, kind: 'transient' });
  });

  // FR-9's enumerated failure modes, named individually for traceability
  // against that list — the classification branch each hits is the same
  // generic one `classifyFailure`'s default already covers above; these exist
  // so a reader checking NFR-8 off against FR-9 finds "offline" and "timeout"
  // as their own named tests rather than folded into "any other".

  it('a thrown APIConnectionError (offline) classifies as transient', () => {
    const error = new Anthropic.APIConnectionError({ message: 'Connection error.' });
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'transient' });
  });

  it('a thrown InternalServerError (5xx) classifies as transient', () => {
    const error = new Anthropic.InternalServerError(500, { error: { message: 'internal error' } }, undefined, new Headers());
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'transient' });
  });

  it('a thrown APIConnectionTimeoutError (timeout) classifies as transient', () => {
    const error = new Anthropic.APIConnectionTimeoutError();
    expect(classifyFailure(error)).toEqual({ ok: false, kind: 'transient' });
  });
});
