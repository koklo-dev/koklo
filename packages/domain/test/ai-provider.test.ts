import { describe, expect, it } from "vitest";
import {
  AI_USAGES,
  type AiProvider,
  type AiRequest,
  isAiUsage,
  isLlmProviderId,
  LLM_PROVIDER_IDS,
  LLM_PROVIDER_TRAITS,
  type LlmStreamEvent,
  llmProviderTraits,
} from "../src/index.ts";

describe("TK-95 · provider identifiers", () => {
  it("closed list of six providers", () => {
    expect([...LLM_PROVIDER_IDS]).toEqual([
      "anthropic",
      "openai",
      "google",
      "mistral",
      "openrouter",
      "openai_compatible",
    ]);
  });

  it.each(["mistral", "openrouter", "openai_compatible"])("recognizes %s", (id) => {
    expect(isLlmProviderId(id)).toBe(true);
  });

  it.each(["fake", "constructor", "__proto__", "OpenAI", ""])("refuses %j", (id) => {
    expect(isLlmProviderId(id)).toBe(false);
  });
});

describe("TK-95 · usages d'IA", () => {
  it("four closed usages", () => {
    expect([...AI_USAGES]).toEqual([
      "idea_space",
      "spec_deliverables",
      "baseline_summary",
      "ticket_breakdown",
    ]);
  });

  it("isAiUsage refuses everything else, prototype included", () => {
    expect(isAiUsage("idea_space")).toBe(true);
    for (const value of ["verify", "constructor", "__proto__", undefined, 3, null]) {
      expect(isAiUsage(value)).toBe(false);
    }
  });
});

describe("TK-95 · provider traits", () => {
  it("one entry per provider, frozen", () => {
    expect(Object.keys(LLM_PROVIDER_TRAITS).sort()).toEqual([...LLM_PROVIDER_IDS].sort());
    expect(Object.isFrozen(LLM_PROVIDER_TRAITS)).toBe(true);
    for (const id of LLM_PROVIDER_IDS) {
      expect(Object.isFrozen(llmProviderTraits(id))).toBe(true);
    }
  });

  it("only OpenRouter is an intermediary and only it is dropped in EU mode (A5, cautious reading)", () => {
    for (const id of LLM_PROVIDER_IDS) {
      expect(llmProviderTraits(id).intermediary, id).toBe(id === "openrouter");
      expect(llmProviderTraits(id).euEligible, id).toBe(id !== "openrouter");
    }
  });

  it("only the compatible endpoint requires a base address", () => {
    for (const id of LLM_PROVIDER_IDS) {
      expect(llmProviderTraits(id).baseUrlRequired, id).toBe(id === "openai_compatible");
    }
  });
});

describe("TK-95 · shape of the AiProvider port", () => {
  it("a caller gives a use, never a provider or a model", () => {
    const provider: AiProvider = {
      complete: async () => {
        throw new Error("non utilisé");
      },
      stream: async function* (): AsyncGenerator<LlmStreamEvent> {},
      preflight: async () => {},
    };
    // @ts-expect-error a use request has no `provider` field
    const bad: AiRequest = { provider: "anthropic" };
    expect(typeof provider.stream).toBe("function");
    expect(bad).toBeDefined();
  });
});

describe("TK-95 · baseUrl in the request", () => {
  it("accepts a string of 2048 characters at most, refuses the rest with the baseUrl reason", async () => {
    const { assertLlmRequest } = await import("../src/index.ts");
    const { makeRequest } = await import("./llm-helpers.ts");
    expect(assertLlmRequest(makeRequest({ baseUrl: "https://llm.exemple.test/v1" })).baseUrl).toBe(
      "https://llm.exemple.test/v1",
    );
    expect(assertLlmRequest(makeRequest()).baseUrl).toBeUndefined();
    for (const baseUrl of [3, "", "x".repeat(2049), {}] as unknown[]) {
      expect(() => assertLlmRequest(makeRequest({ baseUrl: baseUrl as string }))).toThrow(
        expect.objectContaining({ name: "InvalidLlmRequestError", reason: "baseUrl" }),
      );
    }
  });
});

describe('TK-95 · "provider/model" model of intermediaries', () => {
  it("accepts a single / between two segments, refuses paths", async () => {
    const { LLM_MODEL_PATTERN } = await import("../src/index.ts");
    for (const ok of ["anthropic/claude-sonnet-5-5", "meta-llama/llama-3.1:free", "gpt-x"]) {
      expect(LLM_MODEL_PATTERN.test(ok), ok).toBe(true);
    }
    for (const bad of ["/x", "x/", "a/b/c", "../x", "a/../b", "a//b", ""]) {
      expect(LLM_MODEL_PATTERN.test(bad), bad).toBe(false);
    }
  });
});
