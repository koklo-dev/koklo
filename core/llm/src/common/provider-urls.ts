import type { LlmProviderId } from "@koklo/domain";

/**
 * Base addresses of the APIs: constants in the code, never configurable (except `openai_compatible`,
 * whose address goes through the anti-SSRF guard). Always passed to the SDK, which would otherwise read
 * `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` from the environment.
 */
export const PROVIDER_BASE_URLS: Readonly<
  Record<Exclude<LlmProviderId, "openai_compatible">, string>
> = Object.freeze({
  anthropic: "https://api.anthropic.com/v1",
  openai: "https://api.openai.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta",
  mistral: "https://api.mistral.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
});
