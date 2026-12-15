/** Price of a model in US dollars per million tokens (= micro-dollars per token). */
export interface ModelPrice {
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
}

/**
 * Price table per model, taken on 2026-10-06 (public prices, direct API). To be checked again on
 * each price change (NEEDS-HUMAN): a price that is too low weakens the cost guard.
 * Haiku 5.5: price beyond 100,000 prompt tokens (the upper bound assumes the worst case).
 */
export const ANTHROPIC_PRICES: Readonly<Record<string, ModelPrice>> = Object.freeze({
  "claude-fable-5-1": { inputUsdPerMTok: 10, outputUsdPerMTok: 50 },
  "claude-fable-5": { inputUsdPerMTok: 10, outputUsdPerMTok: 50 },
  "claude-opus-5-5": { inputUsdPerMTok: 4, outputUsdPerMTok: 20 },
  "claude-opus-5": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-opus-4-8": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-opus-4-7": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-opus-4-6": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-sonnet-5-5": { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  "claude-sonnet-5": { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  "claude-sonnet-4-6": { inputUsdPerMTok: 3, outputUsdPerMTok: 15 },
  "claude-haiku-5-5": { inputUsdPerMTok: 0.5, outputUsdPerMTok: 2.5 },
  "claude-haiku-4-5": { inputUsdPerMTok: 1, outputUsdPerMTok: 5 },
});

const prices = Object.values(ANTHROPIC_PRICES);
/** Component-wise maximum of the table: price of unknown models. */
export const HIGHEST_PRICE: ModelPrice = {
  inputUsdPerMTok: Math.max(...prices.map((price) => price.inputUsdPerMTok)),
  outputUsdPerMTok: Math.max(...prices.map((price) => price.outputUsdPerMTok)),
};

/** Price of the model; unknown model = component-wise maximum of the table. */
export const priceOf = (model: string): ModelPrice =>
  Object.hasOwn(ANTHROPIC_PRICES, model) ? (ANTHROPIC_PRICES[model] as ModelPrice) : HIGHEST_PRICE;

/** Upper bound of the cost in micro-dollars: 1 token <= 1 character in input, `maxOutputTokens` in output. */
export const costUpperBoundMicroUsd = (
  model: string,
  promptChars: number,
  maxOutputTokens: number,
): number => {
  const { inputUsdPerMTok, outputUsdPerMTok } = priceOf(model);
  return Math.ceil(promptChars * inputUsdPerMTok + maxOutputTokens * outputUsdPerMTok);
};
