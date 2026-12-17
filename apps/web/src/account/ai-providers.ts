import type { LlmProvider } from "@koklo/contract";
import type { WebMessages } from "../lib/i18n.tsx";

/** The six providers of the AI step, in the order of its board. */
export const AI_PROVIDERS = [
  "anthropic",
  "openai",
  "google",
  "mistral",
  "openrouter",
  "openai_compatible",
] as const satisfies readonly LlmProvider[];

/** Brand names are written the same in every language; only the server of her own has a message. */
const BRAND_NAMES: Record<Exclude<LlmProvider, "openai_compatible">, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google Gemini",
  mistral: "Mistral",
  openrouter: "OpenRouter",
};

export const providerName = (provider: LlmProvider, m: WebMessages): string =>
  provider === "openai_compatible" ? m["web.aiStep.ownServer"]() : BRAND_NAMES[provider];

/** The small line under a provider's name on its card, if the board has one. */
export const providerNote = (provider: LlmProvider, m: WebMessages): string | null => {
  switch (provider) {
    case "anthropic":
      return m["web.aiStep.recommended"]();
    case "mistral":
      return m["web.aiStep.hostedInEurope"]();
    case "openrouter":
      return m["web.aiStep.severalModels"]();
    case "openai_compatible":
      return m["web.aiStep.compatible"]();
    default:
      return null;
  }
};
