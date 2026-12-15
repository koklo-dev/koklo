import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import { AiCapReachedError } from "../src/index.ts";
import { rejection } from "./support/harness.ts";
import { bench, drain, ORG, REQUEST } from "./support/router-bench.ts";

const CAP = 1_000_000;
const capped = (costMicroUsd: number, extra: Parameters<typeof bench>[0] = {}) =>
  bench({ costMicroUsd, routing: { monthlyCapMicroUsd: CAP }, ...extra });

describe("TK-95 B · single monthly cap: states", () => {
  it("without an entered cap (A1), no suspension whatever the usage", async () => {
    const { router } = bench({ costMicroUsd: 9_000_000_000 });
    expect(await router.capState(ORG)).toBe("ok");
    expect((await router.complete(REQUEST())).provider).toBe("anthropic");
  });

  it.each([
    [0, "ok"],
    [799_999, "ok"],
    [800_000, "warning"],
    [999_999, "warning"],
    [1_000_000, "suspended"],
    [2_000_000, "suspended"],
  ] as const)("consumption %i out of 1,000,000: %s", async (cost, state) => {
    expect(await capped(cost).router.capState(ORG)).toBe(state);
  });
});

describe("TK-95 B · cap: refused before any network call", () => {
  it("at 100%: AiCapReachedError, neither key resolved nor call", async () => {
    const anthropic = FakeLlm.replying("x");
    const { router, credentials } = capped(CAP, { providers: { anthropic } });
    const error = await rejection(router.complete(REQUEST()));
    expect(error).toBeInstanceOf(AiCapReachedError);
    expect(error.message).not.toMatch(/anthropic|openai|google|mistral|openrouter/i);
    expect(credentials.resolved).toEqual([]);
    expect(anthropic.calls).toHaveLength(0);
  });

  it("the stream is refused the same way, on the first read", async () => {
    const anthropic = FakeLlm.replying("x");
    const { router } = capped(CAP, { providers: { anthropic } });
    expect(await rejection(drain(router.stream(REQUEST())))).toBeInstanceOf(AiCapReachedError);
    expect(anthropic.calls).toHaveLength(0);
  });

  it("the cap is single: the usage of all providers adds up", async () => {
    const { router, meter } = capped(0);
    await meter.record({
      organizationId: ORG,
      provider: "openai",
      inputTokens: 1,
      outputTokens: 1,
      costMicroUsd: 600_000,
    });
    await meter.record({
      organizationId: ORG,
      provider: "mistral",
      inputTokens: 1,
      outputTokens: 1,
      costMicroUsd: 400_000,
    });
    expect(await rejection(router.complete(REQUEST()))).toBeInstanceOf(AiCapReachedError);
  });

  it("month change: starts again from zero, a new warning is possible", async () => {
    let now = new Date("2026-11-30T23:59:00Z");
    const { router, events } = capped(CAP, { now: () => now });
    await rejection(router.complete(REQUEST()));
    now = new Date("2026-12-01T00:00:00Z");
    expect(await router.capState(ORG)).toBe("ok");
    expect((await router.complete(REQUEST())).provider).toBe("anthropic");
    expect(events.events).toEqual([]);
  });
});

describe("TK-95 B · alert at 80%: only once a month", () => {
  it("in warning state: calls go through, a single ai.cap_warning event", async () => {
    const { router, events } = capped(850_000);
    await router.complete(REQUEST());
    await router.complete(REQUEST());
    await router.complete(REQUEST());
    expect(events.events).toEqual([{ type: "ai.cap_warning", organizationId: ORG }]);
  });

  it("the call that crosses 80% triggers the alert", async () => {
    const { router, events } = capped(799_999);
    await router.complete(REQUEST());
    expect(events.events).toEqual([{ type: "ai.cap_warning", organizationId: ORG }]);
  });

  it("persisted marker: another engine on the same counter does not replay it", async () => {
    const first = capped(850_000);
    await first.router.complete(REQUEST());
    const second = bench({ routing: { monthlyCapMicroUsd: CAP }, meter: first.meter });
    await second.router.complete(REQUEST());
    expect(second.events.events).toEqual([]);
  });

  it("already alerted this month: no new event", async () => {
    const { router, events } = capped(850_000, { warned: true });
    await router.complete(REQUEST());
    expect(events.events).toEqual([]);
  });

  it("below 80%: no event", async () => {
    const { router, events } = capped(100);
    await router.complete(REQUEST());
    expect(events.events).toEqual([]);
  });

  it("a failing log does not prevent the call", async () => {
    const { router, events } = capped(850_000);
    events.failing = true;
    expect((await router.complete(REQUEST())).provider).toBe("anthropic");
  });
});
