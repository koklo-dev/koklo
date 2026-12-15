/** Supported LLM providers (BYOK): closed list, source of the `provider` column (TK-51). */
export const LLM_PROVIDER_IDS = [
  "anthropic",
  "openai",
  "google",
  "mistral",
  "openrouter",
  "openai_compatible",
] as const;

export type LlmProviderId = (typeof LLM_PROVIDER_IDS)[number];

/** Identifier of the deterministic fake: never a BYOK provider, never stored in the database. */
export const LLM_TEST_PROVIDER_ID = "fake" as const;

/** Provider actually served: a BYOK provider or the test fake. */
export type LlmServingProviderId = LlmProviderId | typeof LLM_TEST_PROVIDER_ID;

/** Exact case, without going through the prototype (`"constructor"` and `"__proto__"` are refused). */
export const isLlmProviderId = (value: unknown): value is LlmProviderId =>
  (LLM_PROVIDER_IDS as readonly unknown[]).includes(value);

export const isLlmServingProviderId = (value: unknown): value is LlmServingProviderId =>
  value === LLM_TEST_PROVIDER_ID || isLlmProviderId(value);

/** Properties of the providers that the engine and the providers screen (TK-98) read. */
export interface LlmProviderTraits {
  /** The provider relays to others: the prompt goes through one more third party. */
  readonly intermediary: boolean;
  /** Usable when the call requires data in the EU (open question A5: cautious reading). */
  readonly euEligible: boolean;
  /** A base address is required (and reserved to this provider). */
  readonly baseUrlRequired: boolean;
}

const traits = (intermediary: boolean, baseUrlRequired = false): LlmProviderTraits =>
  Object.freeze({ intermediary, euEligible: !intermediary, baseUrlRequired });

export const LLM_PROVIDER_TRAITS: Readonly<Record<LlmProviderId, LlmProviderTraits>> =
  Object.freeze({
    anthropic: traits(false),
    openai: traits(false),
    google: traits(false),
    mistral: traits(false),
    openrouter: traits(true),
    openai_compatible: traits(false, true),
  });

export const llmProviderTraits = (id: LlmProviderId): LlmProviderTraits => LLM_PROVIDER_TRAITS[id];
