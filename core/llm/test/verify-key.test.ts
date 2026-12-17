import {
  LlmAuthError,
  type LlmProvider,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmTimeoutError,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { AI_KEY_CHECK_MODELS, checkAiKey } from "../src/index.ts";
import { PUBLIC_RESOLVER, scripted } from "./support/sdk-bench.ts";
import { COMPAT_BASE_URL, errorResponse, okResponse } from "./support/sdk-bodies.ts";

const KEY = "sk-ant-SENTINEL-KEY-0000-4f2a";

const failing = (error: Error): ((id: string) => LlmProvider) => {
  return (id) => ({
    id: id as LlmProvider["id"],
    complete: async () => {
      throw error;
    },
    stream: () => {
      throw error;
    },
  });
};

describe("checkAiKey", () => {
  it("accepts a key that writes a sentence, with the model that was used", async () => {
    const t = scripted(() => okResponse("anthropic", "I am ready to help."));
    const check = await checkAiKey(
      { provider: "anthropic", apiKey: KEY },
      { fetch: t.fetch, resolveHost: PUBLIC_RESOLVER },
    );
    expect(check).toMatchObject({ ok: true, sentence: "I am ready to help." });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(t.calls[0]?.init.redirect).toBe("error");
  });

  it("a 401 is a refusal, whatever the provider says, and the key is nowhere in the answer", async () => {
    const t = scripted(() =>
      errorResponse(401, `invalid x-api-key ${KEY} PROVIDER-WORDS-SENTINEL`),
    );
    const check = await checkAiKey(
      { provider: "anthropic", apiKey: KEY },
      { fetch: t.fetch, resolveHost: PUBLIC_RESOLVER },
    );
    expect(check).toEqual({ ok: false, reason: "refused" });
    expect(JSON.stringify(check)).not.toContain(KEY);
    expect(JSON.stringify(check)).not.toContain("PROVIDER-WORDS-SENTINEL");
  });

  it("one attempt only, even on a failure the SDK would retry", async () => {
    const t = scripted(
      () => errorResponse(500, "boom"),
      () => okResponse("anthropic", "never reached"),
    );
    const check = await checkAiKey(
      { provider: "anthropic", apiKey: KEY },
      { fetch: t.fetch, resolveHost: PUBLIC_RESOLVER },
    );
    expect(check).toEqual({ ok: false, reason: "unreachable" });
    expect(t.calls).toHaveLength(1);
  });

  it("an empty answer with HTTP 200 still accepts the key", async () => {
    const t = scripted(() => okResponse("anthropic", "   "));
    expect(
      await checkAiKey(
        { provider: "anthropic", apiKey: KEY },
        { fetch: t.fetch, resolveHost: PUBLIC_RESOLVER },
      ),
    ).toMatchObject({ ok: true, sentence: "" });
  });

  it.each([
    [new LlmAuthError({ operation: "complete" }), "refused"],
    [new LlmQuotaExceededError({ operation: "complete" }), "quota"],
    [new LlmRateLimitedError({ operation: "complete", retryAfterMs: 0 }), "rate_limited"],
    [new LlmTimeoutError({ operation: "complete" }), "timeout"],
    [new Error("socket hang up with KEY"), "unreachable"],
  ] as const)("%s becomes %s", async (error, reason) => {
    expect(
      await checkAiKey({ provider: "openai", apiKey: KEY }, { providerFor: failing(error) }),
    ).toEqual({ ok: false, reason });
  });

  it("a server of the person's own needs its address and a model; an unsafe address is refused before any call", async () => {
    const t = scripted(() => okResponse("openai", "ready"));
    const options = { fetch: t.fetch, resolveHost: PUBLIC_RESOLVER };
    expect(await checkAiKey({ provider: "openai_compatible", apiKey: KEY }, options)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(
      await checkAiKey(
        {
          provider: "openai_compatible",
          apiKey: KEY,
          model: "local-1",
          baseUrl: "https://127.0.0.1/v1",
        },
        options,
      ),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(t.calls).toHaveLength(0);
    expect(
      await checkAiKey(
        { provider: "openai_compatible", apiKey: KEY, model: "local-1", baseUrl: COMPAT_BASE_URL },
        options,
      ),
    ).toMatchObject({ ok: true });
  });

  it("a key with a control character is invalid, not an exception", async () => {
    expect(await checkAiKey({ provider: "openai", apiKey: "sk-\n-bad" })).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("every provider but the compatible server has a default model", () => {
    for (const [provider, model] of Object.entries(AI_KEY_CHECK_MODELS)) {
      expect(model === null, provider).toBe(provider === "openai_compatible");
    }
  });
});
