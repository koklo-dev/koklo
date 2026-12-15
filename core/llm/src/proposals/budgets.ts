import type { LlmBudget } from "@koklo/domain";

/** Purposes (`trace.purpose`) of the calls of proposal generation (TK-99a, B314). */
export type ProposalPurpose = "proposal-zones" | "proposal-batch" | "proposal-revise";

const COMMON = { maxPromptChars: 60_000, maxCostMicroUsd: 500_000 } as const;

/**
 * Server budget of each call, never read from an input: the worker (zones, one zone per call) and the API
 * (synchronous revision) share the same table.
 */
export const PROPOSAL_BUDGETS: Readonly<Record<ProposalPurpose, LlmBudget>> = {
  /** Step 1: list of the deliverable's zones (twelve at most, one title each). */
  "proposal-zones": { maxOutputTokens: 1500, timeoutMs: 60_000, ...COMMON },
  /** Step 2: one zone = one call, up to 25 proposals. */
  "proposal-batch": { maxOutputTokens: 8000, timeoutMs: 120_000, ...COMMON },
  /** Revision of a proposal: one proposal goes in, one proposal comes out. */
  "proposal-revise": { maxOutputTokens: 2500, timeoutMs: 60_000, ...COMMON },
};
