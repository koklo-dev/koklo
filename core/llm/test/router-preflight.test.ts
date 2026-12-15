import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import { AiCapReachedError, AiNotConfiguredError } from "../src/index.ts";
import { rejection } from "./support/harness.ts";
import { bench, ORG, REQUEST } from "./support/router-bench.ts";

/**
 * TK-95 D: `preflight` refuses BEFORE any audit or quota write of the caller (cap reached,
 * no usable provider), without a call to the model, without counting or key reporting.
 */
describe("TK-95 D · preliminary check of the engine", () => {
  it("cap reached: AiCapReachedError, no call, no key resolved", async () => {
    const anthropic = FakeLlm.replying("x");
    const { router, credentials } = bench({
      costMicroUsd: 1_000_000,
      routing: { monthlyCapMicroUsd: 1_000_000 },
      providers: { anthropic },
    });
    expect(await rejection(router.preflight(REQUEST()))).toBeInstanceOf(AiCapReachedError);
    expect(credentials.resolved).toEqual([]);
    expect(anthropic.calls).toHaveLength(0);
  });

  it("no usable key: AiNotConfiguredError", async () => {
    const { router } = bench({ keys: [], routing: { availableProviders: [] } });
    expect(await rejection(router.preflight(REQUEST()))).toBeInstanceOf(AiNotConfiguredError);
  });

  it("call possible: nothing is called, counted or reported", async () => {
    const anthropic = FakeLlm.replying("x");
    const used: string[] = [];
    const { router, meter } = bench({
      providers: { anthropic },
      hooks: { used: async (e) => void used.push(e.provider), rejected: async () => undefined },
    });
    await router.preflight(REQUEST());
    expect(anthropic.calls).toHaveLength(0);
    expect(meter.entries).toEqual([]);
    expect(used).toEqual([]);
  });

  it("at 80%: the alert is emitted only once, with the call's user", async () => {
    const { router, events } = bench({
      costMicroUsd: 850_000,
      routing: { monthlyCapMicroUsd: 1_000_000 },
    });
    await router.preflight(REQUEST({ userId: "user-0001" }));
    await router.preflight(REQUEST({ userId: "user-0001" }));
    expect(events.events).toEqual([
      { type: "ai.cap_warning", organizationId: ORG, userId: "user-0001" },
    ]);
  });
});
