import {
  LLM_MAX_COST_MICRO_USD,
  LLM_MAX_OUTPUT_TOKENS,
  LLM_MAX_PROMPT_CHARS,
  LLM_MAX_TIMEOUT_MS,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { PROPOSAL_BUDGETS } from "../src/index.ts";

describe("PROPOSAL_BUDGETS (TK-99a batch B)", () => {
  it("covers the three purposes of proposal generation", () => {
    expect(Object.keys(PROPOSAL_BUDGETS).sort()).toEqual([
      "proposal-batch",
      "proposal-revise",
      "proposal-zones",
    ]);
  });

  it("stays under the domain's caps and leaves more output to a zone than to the list of zones", () => {
    for (const budget of Object.values(PROPOSAL_BUDGETS)) {
      expect(budget.maxOutputTokens).toBeLessThanOrEqual(LLM_MAX_OUTPUT_TOKENS);
      expect(budget.timeoutMs).toBeLessThanOrEqual(LLM_MAX_TIMEOUT_MS);
      expect(budget.maxPromptChars).toBeLessThanOrEqual(LLM_MAX_PROMPT_CHARS);
      expect(budget.maxCostMicroUsd).toBeLessThanOrEqual(LLM_MAX_COST_MICRO_USD);
    }
    expect(PROPOSAL_BUDGETS["proposal-batch"].maxOutputTokens).toBeGreaterThan(
      PROPOSAL_BUDGETS["proposal-zones"].maxOutputTokens,
    );
  });
});
