import { InvalidLlmBudgetError, LlmBudgetExceededError } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import {
  ANTHROPIC_DEFAULT_MODEL,
  ANTHROPIC_PRICES,
  costUpperBoundMicroUsd,
  priceOf,
} from "../src/index.ts";
import { BUDGET, bench, makeRequest, PROMPT, rejection } from "./support/harness.ts";

const PROMPT_CHARS = PROMPT.system.length + PROMPT.user.length;
const UNKNOWN = "claude-modele-inconnu-9";

describe("price table", () => {
  const prices = Object.values(ANTHROPIC_PRICES);

  it("contains the default model and finite, positive prices", () => {
    expect(ANTHROPIC_PRICES).toHaveProperty([ANTHROPIC_DEFAULT_MODEL]);
    expect(prices.length).toBeGreaterThan(0);
    for (const { inputUsdPerMTok, outputUsdPerMTok } of prices) {
      expect(Number.isFinite(inputUsdPerMTok) && inputUsdPerMTok > 0).toBe(true);
      expect(Number.isFinite(outputUsdPerMTok) && outputUsdPerMTok > 0).toBe(true);
    }
  });

  it("a known model has its price", () => {
    expect(priceOf(ANTHROPIC_DEFAULT_MODEL)).toEqual(ANTHROPIC_PRICES[ANTHROPIC_DEFAULT_MODEL]);
  });

  it("an unknown model takes the highest price, component by component", () => {
    expect(priceOf(UNKNOWN)).toEqual({
      inputUsdPerMTok: Math.max(...prices.map((p) => p.inputUsdPerMTok)),
      outputUsdPerMTok: Math.max(...prices.map((p) => p.outputUsdPerMTok)),
    });
  });

  it.each(["__proto__", "constructor", "toString", "hasOwnProperty"])(
    "%s is not a known model (no read through the prototype)",
    (name) => {
      expect(priceOf(name)).toEqual(priceOf(UNKNOWN));
    },
  );
});

describe("cost upper bound", () => {
  it("equals characters x input price + output tokens x output price, rounded up", () => {
    const { inputUsdPerMTok, outputUsdPerMTok } = priceOf(UNKNOWN);
    const expected = Math.ceil(PROMPT_CHARS * inputUsdPerMTok + 1_000 * outputUsdPerMTok);
    expect(costUpperBoundMicroUsd(UNKNOWN, PROMPT_CHARS, 1_000)).toBe(expected);
  });

  it("is monotonic in characters and in output tokens", () => {
    expect(costUpperBoundMicroUsd(UNKNOWN, 200, 100)).toBeGreaterThan(
      costUpperBoundMicroUsd(UNKNOWN, 100, 100),
    );
    expect(costUpperBoundMicroUsd(UNKNOWN, 100, 200)).toBeGreaterThan(
      costUpperBoundMicroUsd(UNKNOWN, 100, 100),
    );
  });
});

describe("budget: refusal before the call", () => {
  const withCost = (maxCostMicroUsd: number) => ({ ...BUDGET, maxCostMicroUsd });
  const bound = costUpperBoundMicroUsd(UNKNOWN, PROMPT_CHARS, BUDGET.maxOutputTokens);

  it("upper bound above the cap: LlmBudgetExceededError{cost}, no call", async () => {
    const { transport, provider } = bench();
    const request = makeRequest({ model: UNKNOWN, budget: withCost(bound - 1) });
    const error = await rejection(provider.complete(request));
    expect(error).toBeInstanceOf(LlmBudgetExceededError);
    expect((error as LlmBudgetExceededError).limit).toBe("cost");
    expect(transport.calls()).toBe(0);
  });

  it("upper bound equal to the cap: the call goes out", async () => {
    const { transport, provider } = bench();
    transport.enqueue({ kind: "message", text: "ok" });
    await provider.complete(makeRequest({ model: UNKNOWN, budget: withCost(bound) }));
    expect(transport.calls()).toBe(1);
  });

  it("an unknown model is billed at the worst price: a cap just right for a known model refuses it", async () => {
    const known = costUpperBoundMicroUsd(
      ANTHROPIC_DEFAULT_MODEL,
      PROMPT_CHARS,
      BUDGET.maxOutputTokens,
    );
    if (known === bound) return; // single-price table: nothing to tell apart
    const { transport, provider } = bench();
    const request = makeRequest({ model: UNKNOWN, budget: withCost(known) });
    expect(await rejection(provider.complete(request))).toBeInstanceOf(LlmBudgetExceededError);
    expect(transport.calls()).toBe(0);
  });

  it("invalid budget or above the domain's caps: refused before the call", async () => {
    const { transport, provider } = bench();
    const invalid = { ...BUDGET, timeoutMs: 0 };
    expect(await rejection(provider.complete(makeRequest({ budget: invalid })))).toBeInstanceOf(
      InvalidLlmBudgetError,
    );
    const over = { ...BUDGET, maxOutputTokens: 10 ** 6 };
    expect(await rejection(provider.complete(makeRequest({ budget: over })))).toBeInstanceOf(
      LlmBudgetExceededError,
    );
    expect(transport.calls()).toBe(0);
  });

  it("the domain guard comes before the cost: prompt too long -> prompt-chars", async () => {
    const { transport, provider } = bench();
    const budget = { ...BUDGET, maxPromptChars: PROMPT_CHARS - 1 };
    const error = await rejection(provider.complete(makeRequest({ budget })));
    expect((error as LlmBudgetExceededError).limit).toBe("prompt-chars");
    expect(transport.calls()).toBe(0);
  });
});
