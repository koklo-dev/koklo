import type { LlmProvider } from "@koklo/domain";
import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import {
  AiCapReachedError,
  actualCostMicroUsd,
  assertWithinBudget,
  budgetedProvider,
  cappedRouting,
  type MonthlyBudget,
} from "../src/index.ts";
import { InMemoryRoutingStore, InMemoryUsageMeter } from "../src/testing/index.ts";
import { makeRequest, rejection } from "./support/harness.ts";
import { drain, ORG } from "./support/router-bench.ts";

/** A scripted provider standing for Anthropic, so its calls have a price. */
function anthropicLike(reply = "Proposition") {
  const fake = FakeLlm.replying(reply);
  const provider: LlmProvider = {
    id: "anthropic",
    complete: (request) => fake.complete(request),
    stream: (request) => fake.stream(request),
  };
  return { fake, provider };
}

const budget = (costMicroUsd: number, capMicroUsd: number | undefined) => {
  const meter = new InMemoryUsageMeter({ costMicroUsd });
  return { meter, budget: { meter, capMicroUsd } satisfies MonthlyBudget };
};

describe("the monthly AI budget of an organization (KO-026)", () => {
  it("refuses before any provider call once the month's spending reached the ceiling", async () => {
    const { fake, provider } = anthropicLike();
    const { budget: full } = budget(1_000_000, 1_000_000);
    const guarded = budgetedProvider(provider, ORG, full);
    expect(await rejection(guarded.complete(makeRequest()))).toBeInstanceOf(AiCapReachedError);
    expect(await rejection(drain(guarded.stream(makeRequest())))).toBeInstanceOf(AiCapReachedError);
    expect(fake.calls).toHaveLength(0);
  });

  it("records each call's tokens and metered cost, which feeds the next check", async () => {
    const { fake, provider } = anthropicLike();
    const { meter, budget: room } = budget(0, 1);
    const guarded = budgetedProvider(provider, ORG, room);
    const response = await guarded.complete(makeRequest());
    expect(meter.entries).toEqual([
      {
        organizationId: ORG,
        provider: "anthropic",
        inputTokens: response.usage.inputTokens,
        outputTokens: response.usage.outputTokens,
        costMicroUsd: actualCostMicroUsd("anthropic", response.model, response.usage),
      },
    ]);
    expect(await rejection(guarded.complete(makeRequest()))).toBeInstanceOf(AiCapReachedError);
    expect(fake.calls).toHaveLength(1);
  });

  it("records a streamed call at its end, and nothing for the unpriced test provider", async () => {
    const { provider } = anthropicLike("A longer proposal, streamed in several parts.");
    const { meter, budget: open } = budget(0, undefined);
    const events = await drain(budgetedProvider(provider, ORG, open).stream(makeRequest()));
    expect(events.at(-1)?.type).toBe("end");
    expect(meter.entries).toHaveLength(1);
    const test = FakeLlm.replying("x");
    await budgetedProvider(test, ORG, open).complete(makeRequest());
    expect(meter.entries).toHaveLength(1);
  });

  it("has no ceiling when none is set", async () => {
    const { budget: open } = budget(9_000_000_000, undefined);
    await expect(assertWithinBudget(open, ORG)).resolves.toBeUndefined();
  });

  it("puts the router under the instance's ceiling, the lower of the two winning", async () => {
    const store = new InMemoryRoutingStore({
      fallbackEnabled: false,
      usageModels: {},
      availableProviders: [],
    });
    expect(cappedRouting(store, undefined)).toBe(store);
    expect((await cappedRouting(store, 5).load(ORG)).monthlyCapMicroUsd).toBe(5);
    store.routing = { ...store.routing, monthlyCapMicroUsd: 3 };
    expect((await cappedRouting(store, 5).load(ORG)).monthlyCapMicroUsd).toBe(3);
    expect((await cappedRouting(store, 2).load(ORG)).monthlyCapMicroUsd).toBe(2);
  });
});
