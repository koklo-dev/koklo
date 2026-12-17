import {
  framePrompt,
  InvalidLlmCredentialError,
  InvalidLlmRequestError,
  LlmAuthError,
  LlmBudgetExceededError,
  LlmModelNotFoundError,
  type LlmProvider,
  type LlmProviderId,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmTimeoutError,
  llmCredential,
  trusted,
  Untrusted,
} from "@koklo/domain";
import { ANTHROPIC_DEFAULT_MODEL } from "../anthropic/constants.ts";
import { createSdkProvider, type SdkProviderOptions } from "../sdk/sdk-provider.ts";

/**
 * The model a key is tried with when the person names none, per provider. Only Anthropic's is the qualified one
 * (decision A4); the others are small models that do not think by default, checked against each provider's own
 * documentation (December 2026): OpenAI `gpt-5.4-mini` (reasoning effort "none" by default), Google
 * `gemini-3.5-flash-lite` (minimal thinking by default), Mistral `mistral-small-latest` (alias of Mistral Small 4),
 * OpenRouter `anthropic/claude-sonnet-5.5` (its ids use a dot in the version).
 * `openai_compatible` has none: the person's server decides which models exist.
 */
export const AI_KEY_CHECK_MODELS: Readonly<Record<LlmProviderId, string | null>> = Object.freeze({
  anthropic: ANTHROPIC_DEFAULT_MODEL,
  openai: "gpt-5.4-mini",
  google: "gemini-3.5-flash-lite",
  mistral: "mistral-small-latest",
  openrouter: "anthropic/claude-sonnet-5.5",
  openai_compatible: null,
});

/** Why a key was not accepted; each maps to one plain sentence for the person (the provider's own text is dropped). */
export const AI_KEY_REFUSALS = [
  /** The provider does not recognize the key. */
  "refused",
  /** The key is fine but the account has no credit or quota left. */
  "quota",
  /** The provider asks to wait. */
  "rate_limited",
  /** The model named (or the default) does not exist for this key. */
  "model_not_found",
  /** The provider did not answer in time. */
  "timeout",
  /** The provider (or the address of the server) could not be reached or answered something unusable. */
  "unreachable",
  /** The model came back empty, or the key or address has a shape the check refuses. */
  "invalid",
] as const;
export type AiKeyRefusal = (typeof AI_KEY_REFUSALS)[number];

export type AiKeyCheck =
  | { readonly ok: true; readonly model: string; readonly sentence: string }
  | { readonly ok: false; readonly reason: AiKeyRefusal };

export interface AiKeyCheckInput {
  readonly provider: LlmProviderId;
  /** The key to try; never stored, logged or returned by the check. */
  readonly apiKey: string;
  /** The model to try it with; the provider's default when absent. */
  readonly model?: string | null;
  /** The address of an OpenAI-compatible server. */
  readonly baseUrl?: string | null;
}

/** How a key is checked: the SDK adapter by default; tests give a fake provider, or a fake transport. */
export interface AiKeyCheckOptions extends SdkProviderOptions {
  /** Replaces the adapter altogether (a fake provider in tests, the simulated one in development). */
  readonly providerFor?: ((id: LlmProviderId) => LlmProvider) | undefined;
}

/** The check is one short call: a small answer, a hard deadline, a cost far below a cent, one attempt. */
const CHECK_BUDGET = Object.freeze({
  maxOutputTokens: 40,
  timeoutMs: 15_000,
  maxPromptChars: 2_000,
  maxCostMicroUsd: 50_000,
});
const CHECK_NONCE = "KokloKeyCheck4f2a9c1d";
const MAX_SENTENCE_CHARS = 200;

const refusalOf = (error: unknown): AiKeyRefusal => {
  if (error instanceof LlmAuthError) return "refused";
  if (error instanceof LlmQuotaExceededError) return "quota";
  if (error instanceof LlmRateLimitedError) return "rate_limited";
  if (error instanceof LlmModelNotFoundError) return "model_not_found";
  if (error instanceof LlmTimeoutError) return "timeout";
  if (error instanceof LlmBudgetExceededError) return "invalid";
  if (error instanceof InvalidLlmCredentialError || error instanceof InvalidLlmRequestError) {
    return "invalid";
  }
  // Any other failure (unavailable, unusable body, cancelled): the provider could not be reached.
  return "unreachable";
};

/**
 * Tries a key with a test sentence (KO-104): one bounded call, no retry, redirects refused, the answer capped by the
 * adapter. It never throws and never returns or keeps the provider's message, a header, a URL or the key: only a
 * reason from a closed list, which the caller turns into a sentence. The key lives in an opaque credential for the
 * length of the call.
 */
export async function checkAiKey(
  input: AiKeyCheckInput,
  options: AiKeyCheckOptions = {},
): Promise<AiKeyCheck> {
  const model = input.model?.trim() || AI_KEY_CHECK_MODELS[input.provider];
  if (!model) return { ok: false, reason: "invalid" };
  try {
    const { providerFor, ...adapter } = options;
    const provider = providerFor?.(input.provider) ?? createSdkProvider(input.provider, adapter);
    const response = await provider.complete({
      model,
      credential: llmCredential(input.apiKey),
      prompt: framePrompt({
        instructions: trusted`Write one short sentence, in English, that says you are ready to help. Reply with the sentence only.`,
        data: [new Untrusted("user-input", "Say that you are ready.")],
        nonce: CHECK_NONCE,
      }),
      output: { kind: "text" },
      budget: CHECK_BUDGET,
      ...(input.baseUrl ? { baseUrl: input.baseUrl } : {}),
      trace: { purpose: "ai-key-check", correlationId: "ai-key-check" },
    });
    const raw: unknown = response.output;
    const sentence = typeof raw === "string" ? raw : "";
    // The provider answered HTTP 200: the key opens the door. A model that wrote nothing (it spent the small budget
    // thinking) is not the person's fault, so the key is accepted, with an empty sentence.
    return {
      ok: true,
      model: response.model || model,
      sentence: sentence.trim().slice(0, MAX_SENTENCE_CHARS),
    };
  } catch (error) {
    return { ok: false, reason: refusalOf(error) };
  }
}
