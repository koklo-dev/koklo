import { LlmAuthError } from "@koklo/domain";
import { FakeLlm } from "@koklo/domain/testing";
import { describe, expect, it } from "vitest";
import { AiNotConfiguredError } from "../src/index.ts";
import { rejection } from "./support/harness.ts";
import { bench, REQUEST, throwing } from "./support/router-bench.ts";

const op = { operation: "complete", provider: "anthropic" } as const;

describe("TK-95 B · exclusion of OpenRouter with euOnly (A5, cautious reading)", () => {
  const viaOpenRouter = { idea_space: { provider: "openrouter", model: "a/b" } } as const;

  it("use provider: dropped, falls back to the primary", async () => {
    const openrouter = FakeLlm.replying("x");
    const anthropic = FakeLlm.replying("x");
    const { router } = bench({
      providers: { openrouter, anthropic },
      routing: { usageModels: viaOpenRouter },
    });
    const response = await router.complete(REQUEST({ euOnly: true }));
    expect(response.provider).toBe("anthropic");
    expect(openrouter.calls).toHaveLength(0);
  });

  it("without euOnly, OpenRouter can be used as a use provider", async () => {
    const openrouter = FakeLlm.replying("x");
    const { router } = bench({
      providers: { openrouter },
      routing: { usageModels: viaOpenRouter },
    });
    expect((await router.complete(REQUEST())).provider).toBe("openrouter");
  });

  it("primary: dropped, never tried", async () => {
    const openrouter = FakeLlm.replying("x");
    const { router, credentials } = bench({
      providers: { openrouter },
      routing: { primary: "openrouter", fallback: undefined },
    });
    const response = await router.complete(REQUEST({ euOnly: true }));
    expect(response.provider).toBe("anthropic");
    expect(openrouter.calls).toHaveLength(0);
    expect(credentials.resolved).not.toContain("openrouter");
  });

  it("backup: never chosen or tried, the original error is returned", async () => {
    const failure = new LlmAuthError(op);
    const openrouter = FakeLlm.replying("x");
    const { router } = bench({
      providers: { anthropic: throwing(failure), openrouter },
      routing: { fallback: "openrouter" },
    });
    expect(await rejection(router.complete(REQUEST({ euOnly: true })))).toBe(failure);
    expect(openrouter.calls).toHaveLength(0);
  });

  it("without euOnly, OpenRouter is a valid backup", async () => {
    const { router } = bench({
      providers: { anthropic: throwing(new LlmAuthError(op)) },
      routing: { fallback: "openrouter" },
    });
    expect((await router.complete(REQUEST())).provider).toBe("openrouter");
  });

  it("OpenRouter alone and euOnly: not configured, without a call", async () => {
    const openrouter = FakeLlm.replying("x");
    const { router } = bench({
      providers: { openrouter },
      keys: ["openrouter"],
      routing: { primary: "openrouter", fallback: undefined, availableProviders: ["openrouter"] },
    });
    const error = await rejection(router.complete(REQUEST({ euOnly: true })));
    expect(error).toBeInstanceOf(AiNotConfiguredError);
    expect((error as AiNotConfiguredError).reason).toBe("eu-restricted");
    expect(openrouter.calls).toHaveLength(0);
  });

  it("the stream follows the same exclusion", async () => {
    const openrouter = FakeLlm.replying("x");
    const { router } = bench({
      providers: { openrouter },
      routing: { primary: "openrouter" },
    });
    const events = [];
    for await (const event of router.stream(REQUEST({ euOnly: true }))) events.push(event);
    expect(openrouter.calls).toHaveLength(0);
    expect(events.at(-1)).toMatchObject({ type: "end", provider: "anthropic" });
  });
});
