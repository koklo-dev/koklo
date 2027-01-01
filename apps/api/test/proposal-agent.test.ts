import type { Database } from "@koklo/db";
import {
  LlmAuthError,
  LlmBudgetExceededError,
  type LlmProvider,
  LlmRateLimitedError,
  LlmTimeoutError,
  trusted,
} from "@koklo/domain";
import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import { proposalAgentOf } from "../src/koklo-agent/proposal-agent.ts";

/**
 * Koklo's draft on the platform's side (KO-702, KO-805): a provider that fails is said in Koklo's words by its kind,
 * no key, refused, too long, or any other failure, so a module keeps what it had and the person reads why.
 */
const budget = {
  meter: { month: async () => ({ costMicroUsd: 0 }), record: async () => undefined },
  capMicroUsd: undefined,
} as never;

const agentWith = (llm: LlmProvider) =>
  proposalAgentOf(
    { db: {} as Database, cipher: null, budget, llm },
    { organizationId: "org-a", userId: "awa" },
  );

const request = {
  module: "mockups",
  instructions: trusted`You draw the mockup of one screen.`,
  schema: { type: "object" },
  request: "",
  size: "document" as const,
};

describe("Koklo's draft on the platform (KO-805)", () => {
  it("answers the object the provider gave", async () => {
    const outcome = await agentWith(FakeLlm.replying({ documents: {} })).draft?.(request);
    expect(outcome).toMatchObject({ status: "draft", output: { documents: {} } });
  });

  it.each([
    ["an API key refused", new LlmAuthError({ operation: "complete" }), "kit.error.agentRefused"],
    [
      "a rate limit",
      new LlmRateLimitedError({ operation: "complete", retryAfterMs: 1000 }),
      "kit.error.agentRefused",
    ],
    [
      "a call past its time",
      new LlmTimeoutError({ operation: "complete" }),
      "kit.error.agentTooLong",
    ],
    [
      "an answer cut by the output cap",
      new LlmBudgetExceededError({ operation: "complete", limit: "output-tokens" }),
      "kit.error.agentTooLong",
    ],
    [
      "a call over its cost",
      new LlmBudgetExceededError({ operation: "complete", limit: "cost" }),
      "kit.error.agentFailed",
    ],
  ])("says %s in Koklo's words", async (_name, error, key) => {
    await expect(agentWith(FakeLlm.failing(error)).draft?.(request)).rejects.toMatchObject({
      messageKey: key,
    });
  });
});
