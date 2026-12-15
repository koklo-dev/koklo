import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";
import {
  isLlmProviderId,
  isLlmServingProviderId,
  LLM_PROVIDER_IDS,
  LLM_TEST_PROVIDER_ID,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
  llmCredential,
  type Validated,
  validateLlmOutput,
} from "../src/index.ts";
import { makeRequest } from "./llm-helpers.ts";
import { minimalProvider } from "./llm-provider.fake.ts";

/** TK-50b: shape of the port, closed list of providers, public exports, boundary. */
describe("LlmProvider: shape of the port", () => {
  it("a minimal fake follows the port and returns a full response", async () => {
    const response = await minimalProvider.complete(makeRequest());
    expect(minimalProvider.id).toBe("fake");
    expect(response.stop).toBe("end");
    expect(response.usage).toEqual({ inputTokens: 1, outputTokens: 1 });
    expect(response.provider).toBe("fake");
    expect(response.model).toBe("claude-test-1");
  });

  it("the output of a response is untrusted: only validateLlmOutput makes it usable", async () => {
    const response = await minimalProvider.complete(makeRequest());
    // @ts-expect-error an unvalidated output is not assignable to Validated
    const direct: Validated<string> = response.output;
    expect(direct).toBeDefined();
    const proposal = validateLlmOutput(response.output, (raw) => String(raw));
    expect(proposal.status).toBe("proposal");
    expect(proposal.value).toBe("ok");
  });

  it("refuses at compile time a request without a budget", () => {
    const { budget: _omitted, ...withoutBudget } = makeRequest();
    // @ts-expect-error the budget is mandatory
    const request: LlmRequest = withoutBudget;
    expect(request).toBeDefined();
  });

  it("refuses at compile time a request without a trace, without a wrapped key or with a raw prompt", () => {
    const { trace: _t, ...noTrace } = makeRequest();
    // @ts-expect-error the trace is mandatory
    const a: LlmRequest = noTrace;
    // @ts-expect-error the key must be an LlmCredential, not a string
    const b: LlmRequest = { ...makeRequest(), credential: "sk-brut" };
    // @ts-expect-error the prompt must be a FramedPrompt, not a string
    const c: LlmRequest = { ...makeRequest(), prompt: "prompt brut" };
    // @ts-expect-error the wanted output is text or JSON with a schema
    const d: LlmRequest = { ...makeRequest(), output: { kind: "json" } };
    expect([a, b, c, d]).toHaveLength(4);
    expect(llmCredential("k")).toBeDefined();
  });

  it("refuses at compile time a response without a served model or usage", () => {
    // @ts-expect-error provider, model and usage are mandatory
    const bad: LlmResponse = { output: makeRequest(), stop: "end" };
    // @ts-expect-error a provider outside the closed list
    const unknown: LlmProvider = { id: "autre", complete: minimalProvider.complete };
    expect([bad, unknown]).toHaveLength(2);
  });
});

describe("providers: closed list", () => {
  it("sets the BYOK providers, without the fake", () => {
    expect([...LLM_PROVIDER_IDS]).toEqual([
      "anthropic",
      "openai",
      "google",
      "mistral",
      "openrouter",
      "openai_compatible",
    ]);
    expect(LLM_TEST_PROVIDER_ID).toBe("fake");
    expect(Object.isFrozen(LLM_PROVIDER_IDS) || Array.isArray(LLM_PROVIDER_IDS)).toBe(true);
  });

  it("isLlmProviderId: only the BYOK list, exact case", () => {
    for (const id of LLM_PROVIDER_IDS) expect(isLlmProviderId(id)).toBe(true);
    for (const bad of [
      "fake",
      "Anthropic",
      "OPENAI",
      " google",
      "",
      "constructor",
      "__proto__",
      1,
      null,
      undefined,
    ]) {
      expect(isLlmProviderId(bad), String(bad)).toBe(false);
    }
  });

  it("isLlmServingProviderId: BYOK plus the fake", () => {
    for (const id of [...LLM_PROVIDER_IDS, "fake"]) expect(isLlmServingProviderId(id)).toBe(true);
    for (const bad of ["Fake", "mock", "", "toString", {}, null]) {
      expect(isLlmServingProviderId(bad), String(bad)).toBe(false);
    }
  });
});

describe("public exports of the LLM port", () => {
  it("exports the values, classes and guards of 50b", () => {
    for (const name of [
      "LLM_PROVIDER_IDS",
      "LLM_TEST_PROVIDER_ID",
      "isLlmProviderId",
      "isLlmServingProviderId",
      "LlmCredential",
      "llmCredential",
      "isLlmCredential",
      "revealLlmCredential",
      "LLM_CREDENTIAL_MAX_LENGTH",
      "LLM_MAX_OUTPUT_TOKENS",
      "LLM_MAX_TIMEOUT_MS",
      "LLM_MAX_PROMPT_CHARS",
      "LLM_MAX_COST_MICRO_USD",
      "assertWithinBudget",
      "assertLlmRequest",
      "LLM_STOP_REASONS",
      "LLM_TRACE_PATTERN",
      "LLM_MODEL_PATTERN",
      "LLM_BUDGET_LIMITS",
      "LLM_PROVIDER_ERROR_NAMES",
      "LlmProviderError",
      "LlmAuthError",
      "LlmRateLimitedError",
      "LlmQuotaExceededError",
      "LlmTimeoutError",
      "LlmAbortedError",
      "LlmBudgetExceededError",
      "LlmContextTooLongError",
      "LlmRefusedError",
      "LlmModelNotFoundError",
      "LlmProviderUnavailableError",
      "InvalidLlmCredentialError",
      "InvalidLlmRequestError",
      "InvalidLlmBudgetError",
      "isFramedPrompt",
      "isValidated",
      "isUntrustedOrigin",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });
});

describe("boundary: no provider or SDK in the domain", () => {
  const root = resolve(import.meta.dirname, "..");
  const srcDir = resolve(root, "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
  const VENDOR = /anthropic|openai|gemini|@google|@ai-sdk|langchain/i;

  it("only llm-provider-id.ts names a provider", () => {
    expect(files).toContain("llm-provider.ts");
    for (const file of files.filter((f) => f !== "llm-provider-id.ts")) {
      expect(readFileSync(resolve(srcDir, file), "utf8"), file).not.toMatch(VENDOR);
    }
  });

  it("package.json has no runtime dependency or LLM SDK", () => {
    const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(JSON.stringify(pkg)).not.toMatch(VENDOR);
  });
});
