import type { LlmProviderId, LlmUsage } from "@koklo/domain";
import { HIGHEST_PRICE, type ModelPrice, priceOf } from "../anthropic/anthropic-pricing.ts";

const NO_PRICE: ModelPrice = Object.freeze({ inputUsdPerMTok: 0, outputUsdPerMTok: 0 });

/**
 * Price of a model at a provider. Anthropic: recorded table (ADR 0015). Compatible
 * endpoint: 0, the price is entered by the organization (B48). Other providers: the price list is
 * not recorded, so the worst known price (never 0) until it is checked again (NEEDS-HUMAN).
 */
export const priceFor = (provider: LlmProviderId, model: string): ModelPrice => {
  if (provider === "anthropic") {
    return priceOf(model);
  }
  return provider === "openai_compatible" ? NO_PRICE : HIGHEST_PRICE;
};

/** Upper bound of the cost in micro-dollars before the call: 1 token <= 1 character in input. */
export const costUpperBoundFor = (
  provider: LlmProviderId,
  model: string,
  promptChars: number,
  maxOutputTokens: number,
): number => {
  const { inputUsdPerMTok, outputUsdPerMTok } = priceFor(provider, model);
  return Math.ceil(promptChars * inputUsdPerMTok + maxOutputTokens * outputUsdPerMTok);
};

/** Real cost in micro-dollars: price x real tokens, rounded up. */
export const actualCostMicroUsd = (
  provider: LlmProviderId,
  model: string,
  usage: LlmUsage,
): number => {
  const { inputUsdPerMTok, outputUsdPerMTok } = priceFor(provider, model);
  return Math.ceil(usage.inputTokens * inputUsdPerMTok + usage.outputTokens * outputUsdPerMTok);
};
