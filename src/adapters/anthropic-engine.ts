import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { MODEL_ENGINE_CALL_SHAPE } from '../core/constants';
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
 * other than `end_turn` — is caught inside the one `try` below and reported
 * as `{ ok: false, kind: 'transient' }`. Story 6.4 adds the three persistent
 * reasons and the hard timeout; this story's failure handling is
 * intentionally this generic.
 *
 * **Exactly one call, no retry, no cache, no batching (AD-14).** `propose` is
 * called once per capture by its one caller
 * (`src/app/suggestion-service.ts`'s `resolveModelSuggestion`), and this
 * function does nothing on its own initiative beyond that single request.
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
    new Anthropic({ apiKey, dangerouslyAllowBrowser: true }),
): SuggestionEngine {
  return {
    async propose(text: string, apiKey: string): Promise<EngineResult> {
      try {
        const client = clientFor(apiKey);
        const message = await client.messages.parse({
          ...MODEL_ENGINE_CALL_SHAPE,
          output_config: { format: zodOutputFormat(ModelSuggestionSchema) },
          messages: [{ role: 'user', content: buildPrompt(text) }],
        });

        if (message.stop_reason !== 'end_turn' || message.parsed_output === null) {
          return { ok: false, kind: 'transient' };
        }

        return { ok: true, suggestion: boundModelSuggestion(message.parsed_output), engine: 'model' };
      } catch {
        // Any failure at all — a thrown `APIError`, a network error, a
        // malformed response `zodOutputFormat`'s own parser rejected — becomes
        // this one shape. The port's contract is that nothing propagates past
        // here (AD-4).
        return { ok: false, kind: 'transient' };
      }
    },
  };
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
