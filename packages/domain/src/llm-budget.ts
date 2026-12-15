import { InvalidLlmBudgetError } from "./llm-errors.ts";
import { LlmBudgetExceededError, type LlmBudgetLimit } from "./llm-provider-errors.ts";
import type { LlmRequest } from "./llm-request.ts";

/** Caps of the domain: no budget can exceed them. */
export const LLM_MAX_OUTPUT_TOKENS = 32_000;
export const LLM_MAX_TIMEOUT_MS = 120_000;
export const LLM_MAX_PROMPT_CHARS = 400_000;
/** Maximum cost per call, in millionths of a US dollar ($5). */
export const LLM_MAX_COST_MICRO_USD = 5_000_000;

/** Mandatory budget of every call: no implicit value on the adapter's side. */
export interface LlmBudget {
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly maxPromptChars: number;
  readonly maxCostMicroUsd: number;
}

type BudgetField = keyof LlmBudget;

/** Fields examined in this order, with the associated limit and cap. */
const BUDGET_RULES: readonly {
  readonly field: BudgetField;
  readonly limit: LlmBudgetLimit;
  readonly ceiling: number;
}[] = [
  { field: "maxOutputTokens", limit: "output-tokens", ceiling: LLM_MAX_OUTPUT_TOKENS },
  { field: "timeoutMs", limit: "timeout", ceiling: LLM_MAX_TIMEOUT_MS },
  { field: "maxCostMicroUsd", limit: "cost", ceiling: LLM_MAX_COST_MICRO_USD },
  { field: "maxPromptChars", limit: "prompt-chars", ceiling: LLM_MAX_PROMPT_CHARS },
];

const isPositiveInteger = (value: unknown): boolean => Number.isInteger(value) && Number(value) > 0;

const exceeded = (limit: LlmBudgetLimit): LlmBudgetExceededError =>
  new LlmBudgetExceededError({ operation: "complete", limit });

/** Checks a request's budget before any network call (shape, caps, prompt size). */
export const assertWithinBudget = ({
  prompt,
  budget,
}: Pick<LlmRequest, "prompt" | "budget">): void => {
  if (typeof budget !== "object" || budget === null) {
    throw new InvalidLlmBudgetError("budget");
  }
  for (const field of [
    "maxOutputTokens",
    "timeoutMs",
    "maxPromptChars",
    "maxCostMicroUsd",
  ] as const) {
    if (!isPositiveInteger(budget[field])) {
      throw new InvalidLlmBudgetError(field);
    }
  }
  for (const { field, limit, ceiling } of BUDGET_RULES) {
    if (budget[field] > ceiling) {
      throw exceeded(limit);
    }
  }
  if (prompt.system.length + prompt.user.length > budget.maxPromptChars) {
    throw exceeded("prompt-chars");
  }
};
