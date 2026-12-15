import {
  InvalidLlmRequestError,
  LlmInvalidOutputError,
  LlmProviderUnavailableError,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmRefusedError,
  LlmTimeoutError,
  llmCredential,
  unvalidated,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { boundedResponse } from "../src/common/bounded-body.ts";
import { errorForStatus, errorMessageOf, retryAfterMs } from "../src/common/errors.ts";
import { guardedFetch } from "../src/common/guarded-fetch.ts";
import {
  assertResolvesPublic,
  assertSafeBaseUrl,
  runQualification,
  systemHostResolver,
  UnsafeBaseUrlError,
} from "../src/index.ts";
import { toPortError } from "../src/sdk/sdk-errors.ts";
import { servedModelOf, stopOf, usageOf } from "../src/sdk/sdk-result.ts";
import { rejection } from "./support/harness.ts";
import { providerFor, requestFor, scripted } from "./support/sdk-bench.ts";
import { okResponse } from "./support/sdk-bodies.ts";

const ctx = { provider: "openai", operation: "complete" } as const;

describe("common HTTP errors", () => {
  it('429 "quota exhausted" (billing) is a quota, not a rate limit', () => {
    expect(
      errorForStatus(
        ctx,
        429,
        null,
        JSON.stringify({ error: { message: "You exceeded your current quota" } }),
      ),
    ).toBeInstanceOf(LlmQuotaExceededError);
    expect(errorForStatus(ctx, 429, "abc", "")).toBeInstanceOf(LlmRateLimitedError);
    expect(errorForStatus(ctx, 418, null, "")).toBeInstanceOf(LlmProviderUnavailableError);
  });
  it("retry-after: whole seconds only", () => {
    expect(retryAfterMs("12")).toBe(12_000);
    for (const bad of ["-1", "1.5", "1e3", "Wed, 21 Oct", "", null, undefined]) {
      expect(retryAfterMs(bad)).toBe(0);
    }
  });
  it("error message: error.message, then message, otherwise empty", () => {
    expect(errorMessageOf('{"message":"m"}')).toBe("m");
    expect(errorMessageOf('{"error":{"message":"e"}}')).toBe("e");
    expect(errorMessageOf("pas du json")).toBe("");
    expect(errorMessageOf("null")).toBe("");
  });
});

describe("guarded transport", () => {
  it("reads globalThis.fetch on each call, accepts URL and Request, forces redirect error", async () => {
    const seen: RequestInit[] = [];
    const inner = async (_url: string, init: RequestInit) => {
      seen.push(init);
      return new Response(null, { status: 204 });
    };
    const send = guardedFetch(inner, ctx);
    await send(new URL("https://a.test/x"));
    await send(new Request("https://a.test/y"), { redirect: "follow" });
    expect(seen.map((i) => i.redirect)).toEqual(["error", "error"]);
    await expect(guardedFetch(undefined, ctx)("https://a.test")).rejects.toThrow(
      "fetch global interdit",
    );
  });
  it("a missing body passes as is; a body cancelled by the reader is released", async () => {
    const empty = new Response(null, { status: 204 });
    expect(await boundedResponse(empty, ctx)).toBe(empty);
    const wrapped = await boundedResponse(new Response("abc"), ctx);
    await wrapped.body?.cancel();
    expect(wrapped.status).toBe(200);
  });
});

describe("SDK results", () => {
  it("stop reasons", () => {
    expect(stopOf({ finishReason: "stop" }, ctx)).toBe("end");
    expect(stopOf({ finishReason: "stop", rawFinishReason: "stop_sequence" }, ctx)).toBe(
      "stop-sequence",
    );
    expect(stopOf({ finishReason: "length" }, ctx)).toBe("max-tokens");
    expect(() => stopOf({ finishReason: "other" }, ctx)).toThrow(LlmProviderUnavailableError);
    expect(() => stopOf({ finishReason: "other", rawFinishReason: "refusal" }, ctx)).toThrow(
      LlmRefusedError,
    );
  });
  it("tokens: only positive safe integers count; served model outside the pattern refused", () => {
    expect(usageOf({ inputTokens: 3, outputTokens: undefined })).toEqual({
      inputTokens: 3,
      outputTokens: 0,
    });
    expect(usageOf({ inputTokens: -1, outputTokens: 1.5 })).toEqual({
      inputTokens: 0,
      outputTokens: 0,
    });
    expect(servedModelOf("a/b", ctx)).toBe("a/b");
    expect(() => servedModelOf("../x", ctx)).toThrow(LlmProviderUnavailableError);
    expect(() => servedModelOf(undefined, ctx)).toThrow(LlmProviderUnavailableError);
  });
  it("SDK errors: timeout named TimeoutError, invalid output, unknown", () => {
    const signals = { caller: undefined, deadline: new AbortController().signal };
    const timeout = Object.assign(new Error("x"), { name: "TimeoutError" });
    expect(toPortError(timeout, ctx, signals)).toBeInstanceOf(LlmTimeoutError);
    expect(toPortError(new Error("boum"), ctx, signals)).toBeInstanceOf(
      LlmProviderUnavailableError,
    );
    expect(
      toPortError(
        { cause: { cause: new LlmRefusedError({ operation: "complete" }) } },
        ctx,
        signals,
      ),
    ).toBeInstanceOf(LlmRefusedError);
    expect(toPortError(null, ctx, signals)).toBeInstanceOf(LlmProviderUnavailableError);
  });
});

describe("adapter: edge cases", () => {
  it('a model "a/b" is refused when it enters the URL, allowed at intermediaries', async () => {
    const t = scripted(() => okResponse("openai", "ok"));
    const slash = { model: "vendeur/modele" };
    for (const id of ["google", "openai", "anthropic", "mistral"] as const) {
      expect(
        await rejection(providerFor(id, t.fetch).complete(requestFor(id, slash))),
      ).toBeInstanceOf(InvalidLlmRequestError);
    }
    await providerFor("openrouter", t.fetch).complete(requestFor("openrouter", slash));
    expect(t.calls).toHaveLength(1);
  });
  it("the temperature is passed as is", async () => {
    const t = scripted(() => okResponse("openai", "ok"));
    await providerFor("openai", t.fetch).complete(requestFor("openai", { temperature: 0.25 }));
    expect(String(t.calls[0]?.init.body)).toContain('"temperature":0.25');
  });
  it("a stream that stops without a final reason is unusable", async () => {
    const t = scripted(
      () =>
        new Response("data: [DONE]\n\n", {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        }),
    );
    const run = async () => {
      for await (const _ of providerFor("openai", t.fetch).stream(requestFor("openai"))) {
        // vidé
      }
    };
    expect(await rejection(run())).toBeInstanceOf(LlmProviderUnavailableError);
  });
  it("stream error (status 500) -> typed error", async () => {
    const t = scripted(() => new Response("boum", { status: 500 }));
    const run = async () => {
      for await (const _ of providerFor("anthropic", t.fetch).stream(requestFor("anthropic"))) {
        // vidé
      }
    };
    expect(await rejection(run())).toBeInstanceOf(LlmProviderUnavailableError);
  });
});

describe("anti-SSRF: resolution", () => {
  it("the system resolver sees localhost as private; a failing name is refused", async () => {
    const url = assertSafeBaseUrl("https://exemple.test");
    await expect(assertResolvesPublic(url, systemHostResolver)).rejects.toBeInstanceOf(
      UnsafeBaseUrlError,
    );
    await expect(
      assertResolvesPublic(url, async () => {
        throw new Error("NXDOMAIN");
      }),
    ).rejects.toBeInstanceOf(UnsafeBaseUrlError);
    await expect(
      assertResolvesPublic(assertSafeBaseUrl("https://93.184.216.34"), async () => []),
    ).resolves.toBeUndefined();
  });
});

describe("qualification: edge cases", () => {
  const contracts = {
    idea_space: { jsonSchema: {}, accepts: () => true },
    spec_deliverables: { jsonSchema: {}, accepts: () => true },
    baseline_summary: { jsonSchema: {}, accepts: () => true },
    ticket_breakdown: { jsonSchema: {}, accepts: () => true },
  };
  const run = (complete: () => Promise<unknown>) =>
    runQualification({
      provider: { id: "fake", stream: async function* () {}, complete: complete as never },
      providerId: "openai_compatible",
      model: "m",
      credential: llmCredential("k"),
      baseUrl: "https://x.test/v1",
      contracts,
    });
  const response = (stop: string) => async () => ({
    output: unvalidated({}),
    stop,
    usage: { inputTokens: 1, outputTokens: 1 },
    provider: "fake",
    model: "m",
  });
  it('classifies refusal, invalid JSON, "refusal" stop and errors', async () => {
    const reasons = async (complete: () => Promise<unknown>) =>
      (await run(complete)).usages.idea_space.failures.map((f) => f.reason);
    expect(
      await reasons(async () => {
        throw new LlmRefusedError({ operation: "complete" });
      }),
    ).toEqual(["refused", "refused", "refused"]);
    expect(
      await reasons(async () => {
        throw new LlmInvalidOutputError("shape");
      }),
    ).toEqual(["invalid-json", "invalid-json", "invalid-json"]);
    expect(await reasons(response("refusal"))).toEqual(["refused", "refused", "refused"]);
    expect(await reasons(response("stop-sequence"))).toEqual([]);
  });
});
