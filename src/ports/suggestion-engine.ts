import type { EngineResult } from '../core/suggestion';

/**
 * A Suggestion Engine, addressed by this single operation (Story 6.3, AD-4).
 *
 * **`propose` never rejects or throws.** Every failure a real implementation
 * can hit — a network error, a malformed response, an unexpected
 * `stop_reason` — is caught inside the adapter and reported as a member of
 * `EngineResult` instead, so no caller of this port ever needs a `catch`.
 * `apiKey` rides in on every call rather than being baked into the engine at
 * construction, because AD-3 reads the key fresh per request: nothing here
 * assumes a key that was present a moment ago still is.
 */
export interface SuggestionEngine {
  propose(text: string, apiKey: string): Promise<EngineResult>;
}
