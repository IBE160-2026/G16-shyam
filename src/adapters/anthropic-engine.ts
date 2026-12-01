import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { MODEL_ENGINE_CALL_SHAPE, MODEL_ENGINE_TIMEOUT_MS } from '../core/constants';
import { ModelSuggestionSchema, TAGS, boundModelSuggestion, type EngineResult } from '../core/suggestion';
import type { SuggestionEngine } from '../ports/suggestion-engine';

/**
 * The only file in this application that names `@anthropic-ai/sdk` or
 * constructs an `Anthropic` client (Story 6.3, AD-11) — the Model Engine
 * adapter behind the `SuggestionEngine` port.
 *
 * **`propose` never rejects or throws (AD-4).** Every way this call can fail
 * — a network error, an HTTP error the SDK turns into a thrown
 * `APIError`, a response that fails `ModelSuggestionSchema`, a `stop_reason`
 * other than `end_turn`, the timeout below firing — is caught inside the one
 * `try` below and classified by `classifyFailure` (Story 6.4, AD-4).
 *
 * **Exactly one call, no retry, no cache, no batching (AD-14).** `propose` is
 * called once per capture by its one caller
 * (`src/app/suggestion-service.ts`'s `resolveModelSuggestion`), and this
 * function does nothing on its own initiative beyond that single request.
 *
 * **The hard timeout (Story 6.4, AD-5).** `MODEL_ENGINE_TIMEOUT_MS` is passed
 * as the SDK's own per-request `timeout` option below, so a slow call aborts
 * on its own — the SDK turns the abort into a thrown error, which
 * `classifyFailure` treats like any other unrecognized failure:
 * `kind: 'transient'`. The Rule Engine's already-computed fallback Suggestion
 * is what resolves the call once that happens (`resolveModelSuggestion`).
 */

/** The `Anthropic` client's own `messages.parse`, and nothing else — the smallest surface `propose` needs. */
type MessagesClient = Pick<Anthropic, 'messages'>;

/**
 * Builds the `SuggestionEngine` the app uses, with a seam for how its client
 * is constructed (Story 6.3).
 *
 * `clientFor` is the dependency-injection seam `tests/unit/anthropic-engine.test.ts`
 * uses to inject a fake client — one with a stubbed `messages.parse` — so the
 * adapter is unit-testable with no network call. The default argument is
 * what `src/main.tsx` relies on implicitly: `createAnthropicEngine()`, called
 * with no argument, builds a real `Anthropic` client with
 * `dangerouslyAllowBrowser: true` (AD-11) — the SDK option that sets the
 * `anthropic-dangerous-direct-browser-access` header the CSP's `connect-src`
 * already permits only `https://api.anthropic.com` to receive.
 */
export function createAnthropicEngine(
  clientFor: (apiKey: string) => MessagesClient = (apiKey) =>
    // `maxRetries: 0` (Story 6.4) — the SDK retries a detected timeout or a
    // retryable HTTP status (429, >=500) twice by default, each attempt
    // waiting out the same `timeout` option again. Left at the default, one
    // stalled connection would cost up to three HTTP attempts and roughly
    // three times `MODEL_ENGINE_TIMEOUT_MS`, which is both AD-14's "exactly
    // one call per capture" and AD-5's "hard timeout" in name only.
    new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 0 }),
): SuggestionEngine {
  return {
    async propose(text: string, apiKey: string): Promise<EngineResult> {
      try {
        const client = clientFor(apiKey);
        const message = await client.messages.parse(
          {
            ...MODEL_ENGINE_CALL_SHAPE,
            output_config: { format: zodOutputFormat(ModelSuggestionSchema) },
            messages: [{ role: 'user', content: buildPrompt(text) }],
          },
          { timeout: MODEL_ENGINE_TIMEOUT_MS },
        );

        if (message.stop_reason !== 'end_turn' || message.parsed_output === null) {
          return { ok: false, kind: 'transient' };
        }

        return { ok: true, suggestion: boundModelSuggestion(message.parsed_output), engine: 'model' };
      } catch (error) {
        return classifyFailure(error);
      }
    },
  };
}

/**
 * Classifies a thrown `propose` failure into one of AD-4's three named
 * persistent reasons, or `kind: 'transient'` for everything else — including
 * a timeout-driven abort, a `RateLimitError`, any 5xx, a network error, and a
 * `ModelSuggestionSchema` validation failure (Story 6.4).
 *
 * Uses the installed SDK's own typed error classes and its stable
 * `errorCode` field wherever one exists — never a bare string match on
 * `.message`/`.apiMessage` — with one documented exception: `AuthenticationError`
 * (401) carries no dedicated `errorCode` in the installed SDK version for
 * telling "an organization forbids browser calls" apart from "the key itself
 * is bad," so `apiMessage` is read for that one branch only. The SDK's own
 * doc comment on `apiMessage` says its wording can change and tells callers
 * not to match on it — advice this function follows everywhere else, because
 * everywhere else has a stable alternative.
 */
export function classifyFailure(error: unknown): EngineResult {
  if (error instanceof Anthropic.PaymentRequiredError) {
    return { ok: false, kind: 'persistent', reason: 'quota_exhausted' };
  }
  if (error instanceof Anthropic.AuthenticationError) {
    const mentionsOrganization = error.apiMessage?.toLowerCase().includes('organization') === true;
    return {
      ok: false,
      kind: 'persistent',
      reason: mentionsOrganization ? 'org_forbids_browser' : 'invalid_key',
    };
  }
  // Everything else — a `RateLimitError`, any 5xx, a network error, a
  // timeout-driven abort, a `ModelSuggestionSchema` validation failure — is
  // transient (AD-4): nothing is recorded, and the next capture tries again.
  return { ok: false, kind: 'transient' };
}

/** The one prompt this adapter sends, built from the Task's own text. */
function buildPrompt(text: string): string {
  return (
    'A user captured this task in a to-do app: ' +
    JSON.stringify(text) +
    '. Propose tags, a priority and a short summary for it. ' +
    'Tags must be chosen only from this exact vocabulary (zero or more; lowercase): ' +
    TAGS.join(', ') +
    '. Priority must be exactly one of: high, medium, low.'
  );
}
