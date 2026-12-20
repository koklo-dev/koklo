import { llmCredential, trusted } from "@koklo/domain";
import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import { guardAgainstPastedKey, type ProposalCompleter, runProposal } from "../src/index.ts";

// Built at run time so that no key-shaped literal sits in the repository.
const ANTHROPIC = `sk-ant-${"api03-"}${"A1b2C3d4E5f6G7h8I9j0"}`;
const OPENAI = `sk-${"proj-"}${"A1b2C3d4E5f6G7h8I9j0K1l2"}`;
const GOOGLE = `AIza${"Sy".concat("A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p")}`;
const OPENROUTER = `sk-or-v1-${"a1b2c3d4e5f6a7b8c9d0e1f2"}`;

describe("refusal guard for a pasted AI key (KO-204)", () => {
  it.each([
    ["anthropic", `Here is my key ${ANTHROPIC}, use it`],
    ["openai", `key: ${OPENAI}`],
    ["google", `${GOOGLE}`],
    ["openrouter", `use ${OPENROUTER} please`],
    ["other", `my api key = ${"x9".repeat(16)}`],
  ])("refuses a %s key", (provider, message) => {
    const result = guardAgainstPastedKey(message);
    expect(result).toMatchObject({ refused: true, messageKey: "kit.agent.aiKeyRefused", provider });
  });

  it("sees a key hidden behind invisible characters and full-width letters", () => {
    expect(
      guardAgainstPastedKey(`${ANTHROPIC.slice(0, 8)}\u200b${ANTHROPIC.slice(8)}`).refused,
    ).toBe(true);
    expect(guardAgainstPastedKey(`ｓｋ-ant-${"api03-A1b2C3d4E5f6G7h8I9"}`).refused).toBe(true);
  });

  it("lets ordinary messages through, even about keys", () => {
    for (const message of [
      "Propose the pages of my idea",
      "How do I add my API key?",
      "The sky is blue, ask-me-anything",
      "ticket KO-204 and sk-short",
      "const apiKey = getOrganizationProviderKeyFromSettings();",
      "api_key: YOUR_ANTHROPIC_API_KEY_GOES_HERE",
      "access token: refresh-token-rotation-policy",
      "secret key = the-secret-key-rotation-checklist",
    ]) {
      expect(guardAgainstPastedKey(message).refused).toBe(false);
    }
  });

  it("sees a key hidden behind any default-ignorable character", () => {
    for (const hidden of [
      "\u034f",
      "\u115f",
      "\u180e",
      "\ufe0f",
      "\u{e0041}",
      "\u3164",
      "\u2064",
    ]) {
      const message = `${ANTHROPIC.slice(0, 12)}${hidden}${ANTHROPIC.slice(12)}`;
      expect(
        guardAgainstPastedKey(message).refused,
        `U+${hidden.codePointAt(0)?.toString(16)}`,
      ).toBe(true);
    }
  });

  it("never carries the key in its answer", () => {
    expect(JSON.stringify(guardAgainstPastedKey(`k ${ANTHROPIC}`))).not.toContain(
      ANTHROPIC.slice(10),
    );
  });
});

describe("the agent refuses a pasted key before any model call", () => {
  const request = {
    moduleInstructions: trusted`Propose pages.`,
    usage: "idea_space" as const,
    budget: {
      maxOutputTokens: 1000,
      timeoutMs: 10_000,
      maxPromptChars: 10_000,
      maxCostMicroUsd: 100_000,
    },
    correlationId: "run-key",
  };

  it.each([["request", { request: `use ${ANTHROPIC}` }]])(
    "in the %s: no call, no use of the key",
    async (_where, extra) => {
      let calls = 0;
      const complete: ProposalCompleter = async (call) => {
        calls += 1;
        return FakeLlm.replying({}).complete({
          model: "fake-model",
          credential: llmCredential("fake-credential-0001"),
          prompt: call.prompt,
          output: call.output,
          budget: call.budget,
          trace: call.trace,
        });
      };
      const result = await runProposal(complete, { ...request, ...extra });
      expect(calls).toBe(0);
      expect(result).toMatchObject({ status: "refused", messageKey: "kit.agent.aiKeyRefused" });
      expect(JSON.stringify(result)).not.toContain("A1b2C3d4E5f6");
    },
  );
});

describe("a key in a source or an already proposed text leaves only that text out", () => {
  const request = {
    moduleInstructions: trusted`Propose pages.`,
    usage: "idea_space" as const,
    budget: {
      maxOutputTokens: 1000,
      timeoutMs: 10_000,
      maxPromptChars: 10_000,
      maxCostMicroUsd: 100_000,
    },
    correlationId: "run-key",
  };

  it.each([
    ["source", { sources: [`notes: ${OPENAI}`, "the good source"] }],
    ["already proposed", { alreadyProposed: [`Page ${ANTHROPIC}`] }],
  ])("%s: the run goes on without it, with a notice", async (_where, extra) => {
    const prompts: string[] = [];
    const complete: ProposalCompleter = async (call) => {
      prompts.push(JSON.stringify(call.prompt));
      return FakeLlm.replying({ items: [], questions: [], leftOut: [] }).complete({
        model: "fake-model",
        credential: llmCredential("fake-credential-0001"),
        prompt: call.prompt,
        output: call.output,
        budget: call.budget,
        trace: call.trace,
      });
    };
    const result = await runProposal(complete, { ...request, request: "propose", ...extra });
    expect(result.status).toBe("proposal");
    if (result.status === "proposal")
      expect(result.notices).toEqual(["kit.agent.sourceKeyLeftOut"]);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain("A1b2C3d4E5f6");
  });
});
