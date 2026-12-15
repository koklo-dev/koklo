import { AI_USAGES, type QualifiedModel, type QualifiedModelCatalog } from "@koklo/domain";
import { ANTHROPIC_DEFAULT_MODEL } from "../anthropic/constants.ts";

/**
 * Catalog qualified at launch (decision A4): a single model, Anthropic Sonnet, for the four
 * uses. Any other entry will come from a real qualification (`pnpm --filter @koklo/llm test:real`),
 * recorded by a human: the code never declares qualified a model it has not seen pass.
 */
const LAUNCH_MODELS: readonly QualifiedModel[] = Object.freeze([
  Object.freeze({
    provider: "anthropic",
    model: ANTHROPIC_DEFAULT_MODEL,
    usages: Object.freeze([...AI_USAGES]),
    economy: false,
  }),
]);

export const launchCatalog = (): QualifiedModelCatalog => ({ list: () => LAUNCH_MODELS });
