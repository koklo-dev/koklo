import { describe, expect, it } from "vitest";
import {
  assertLlmRequest,
  INVALID_LLM_REQUEST_REASONS,
  InvalidLlmRequestError,
  LLM_MODEL_PATTERN,
  LLM_STOP_REASONS,
  LLM_TRACE_PATTERN,
  LlmAbortedError,
  LlmBudgetExceededError,
  type LlmRequest,
} from "../src/index.ts";
import { BUDGET, makeRequest, PROMPT_TEXT, SECRET_KEY } from "./llm-helpers.ts";

/**
 * TK-50b: `assertLlmRequest` is the single guard of an adapter before any network call. Order:
 * shape (model, credential, prompt, output, temperature, signal, trace) -> budget -> cancellation.
 */
const reasonOf = (request: unknown): string => {
  try {
    assertLlmRequest(request as LlmRequest);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidLlmRequestError);
    return (error as InvalidLlmRequestError).reason;
  }
  return "ok";
};
const forge = (overrides: Record<string, unknown>) => ({ ...makeRequest(), ...overrides });

describe("constants of the port", () => {
  it("sets the closed list of stop reasons", () => {
    expect([...LLM_STOP_REASONS]).toEqual(["end", "max-tokens", "stop-sequence", "refusal"]);
  });

  it("sets the closed list of invalid request reasons", () => {
    expect([...INVALID_LLM_REQUEST_REASONS]).toEqual([
      "model",
      "credential",
      "prompt",
      "output",
      "temperature",
      "signal",
      "trace",
      "baseUrl",
    ]);
  });
});

describe("assertLlmRequest: valid request", () => {
  it("accepts a text or JSON request, with temperature and signal", () => {
    expect(reasonOf(makeRequest())).toBe("ok");
    expect(reasonOf(makeRequest({ output: { kind: "json", schema: { type: "object" } } }))).toBe(
      "ok",
    );
    expect(reasonOf(makeRequest({ temperature: 0 }))).toBe("ok");
    expect(reasonOf(makeRequest({ temperature: 2 }))).toBe("ok");
    expect(reasonOf(makeRequest({ signal: new AbortController().signal }))).toBe("ok");
  });
});

describe("assertLlmRequest: shape guard", () => {
  it("refuses a prompt that is not a FramedPrompt (string, object with the same shape)", () => {
    expect(reasonOf(forge({ prompt: "system+user concaténés" }))).toBe("prompt");
    expect(reasonOf(forge({ prompt: { system: "s", user: PROMPT_TEXT } }))).toBe("prompt");
    expect(reasonOf(forge({ prompt: undefined }))).toBe("prompt");
  });

  it("refuses a key that is not an LlmCredential", () => {
    expect(reasonOf(forge({ credential: SECRET_KEY }))).toBe("credential");
    expect(reasonOf(forge({ credential: { reveal: () => SECRET_KEY } }))).toBe("credential");
    expect(reasonOf(forge({ credential: undefined }))).toBe("credential");
  });

  it("refuses an empty, too long or out-of-alphabet model", () => {
    expect(LLM_MODEL_PATTERN.test("claude-sonnet-4.5")).toBe(true);
    for (const model of ["", " ", "a b", "x".repeat(129), "m\nodel", 5, undefined]) {
      expect(reasonOf(forge({ model }))).toBe("model");
    }
    expect(reasonOf(forge({ model: "x".repeat(128) }))).toBe("ok");
  });

  it("refuses an unknown wanted output or a schema that is not an object", () => {
    for (const output of [
      undefined,
      { kind: "xml" },
      { kind: "json" },
      { kind: "json", schema: "string" },
      { kind: "json", schema: [] },
      { kind: "json", schema: null },
    ]) {
      expect(reasonOf(forge({ output }))).toBe("output");
    }
  });

  it("bounds the temperature to [0, 2] and refuses non-finite values", () => {
    for (const temperature of [-0.1, 2.1, Number.NaN, Number.POSITIVE_INFINITY, "0.5"]) {
      expect(reasonOf(forge({ temperature }))).toBe("temperature");
    }
  });

  it("refuses a signal that is not an AbortSignal", () => {
    expect(reasonOf(forge({ signal: {} }))).toBe("signal");
    expect(reasonOf(forge({ signal: true }))).toBe("signal");
  });
});

describe("assertLlmRequest: trace without content", () => {
  it("sets the trace pattern", () => {
    expect(LLM_TRACE_PATTERN.test("brief-to-features")).toBe(true);
    expect(LLM_TRACE_PATTERN.test(PROMPT_TEXT)).toBe(false);
  });

  it("refuses a purpose or a correlationId that looks like content", () => {
    const base = { purpose: "brief", correlationId: "req-1" };
    for (const trace of [
      { ...base, purpose: PROMPT_TEXT },
      { ...base, correlationId: "avec espace" },
      { ...base, purpose: "" },
      { ...base, correlationId: "x".repeat(65) },
      { ...base, purpose: "a\nb" },
      { ...base, correlationId: SECRET_KEY + " suite" },
      { purpose: "brief" },
      undefined,
    ]) {
      expect(reasonOf(forge({ trace }))).toBe("trace");
    }
    expect(
      reasonOf(forge({ trace: { purpose: "p".repeat(64), correlationId: "c".repeat(64) } })),
    ).toBe("ok");
  });

  it("the error repeats neither the trace's content, nor the prompt, nor the key", () => {
    try {
      assertLlmRequest(forge({ trace: { purpose: PROMPT_TEXT, correlationId: "r" } }));
      expect.unreachable("la trace devait être refusée");
    } catch (error) {
      const e = error as InvalidLlmRequestError;
      const dump = JSON.stringify(e) + e.message + (e.stack ?? "");
      expect(dump).not.toContain("SENTINELLE");
      expect("cause" in e).toBe(false);
    }
  });
});

describe("assertLlmRequest: budget and abort", () => {
  it("applies the budget before any call", () => {
    expect(() =>
      assertLlmRequest(makeRequest({ budget: { ...BUDGET, maxPromptChars: 1 } })),
    ).toThrow(LlmBudgetExceededError);
  });

  it("throws LlmAbortedError when the signal is already aborted", () => {
    const controller = new AbortController();
    controller.abort();
    expect(() => assertLlmRequest(makeRequest({ signal: controller.signal }))).toThrow(
      LlmAbortedError,
    );
  });

  it("an invalid shape wins over the budget, the budget over the cancellation", () => {
    const controller = new AbortController();
    controller.abort();
    const badBudget = { ...BUDGET, maxPromptChars: 1 };
    expect(reasonOf(forge({ model: "", budget: badBudget, signal: controller.signal }))).toBe(
      "model",
    );
    expect(() =>
      assertLlmRequest(makeRequest({ budget: badBudget, signal: controller.signal })),
    ).toThrow(LlmBudgetExceededError);
  });
});
