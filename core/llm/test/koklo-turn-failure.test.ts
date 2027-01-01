import { trusted } from "@koklo/domain";
import { APICallError, RetryError, readUIMessageStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import {
  KOKLO_AGENT_MAX_OUTPUT_TOKENS,
  type KokloTurnFailure,
  kokloTurnFailureOf,
  operationToolsOf,
  streamKokloTurn,
} from "../src/index.ts";

const callError = (statusCode: number, message = "", retryable = true) =>
  new APICallError({
    message: "provider error",
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode,
    responseBody: JSON.stringify({ type: "error", error: { message } }),
    isRetryable: retryable && (statusCode === 429 || statusCode >= 500),
  });

const afterRetries = (error: APICallError) =>
  new RetryError({ message: "retries", reason: "maxRetriesExceeded", errors: [error, error] });

describe("Why a Koklo turn failed", () => {
  it("tells a provider that limits the key from a key with no credit, a refused key and a too long conversation", () => {
    expect(kokloTurnFailureOf(afterRetries(callError(429, "rate limit exceeded")))).toEqual({
      kind: "busy",
      status: 429,
      key: "kit.error.kokloProviderBusy",
    });
    expect(kokloTurnFailureOf(afterRetries(callError(529, "Overloaded"))).kind).toBe("busy");
    expect(
      kokloTurnFailureOf(callError(400, "Your credit balance is too low to access the API")).kind,
    ).toBe("credit");
    expect(kokloTurnFailureOf(callError(401, "invalid x-api-key")).kind).toBe("key");
    expect(kokloTurnFailureOf(callError(400, "prompt is too long: 250000 tokens")).kind).toBe(
      "tooLong",
    );
  });

  it("keeps anything else unexpected, without the provider's words", () => {
    expect(kokloTurnFailureOf(callError(400, "messages.3: something"))).toEqual({
      kind: "unexpected",
      status: 400,
      key: "kit.error.unexpected",
    });
    expect(kokloTurnFailureOf(new Error("boom"))).toEqual({
      kind: "unexpected",
      status: undefined,
      key: "kit.error.unexpected",
    });
  });
});

const tools = operationToolsOf(
  [
    {
      name: "example_hello",
      operationId: "example.hello",
      description: "Says hello.",
      inputSchema: { type: "object", properties: {} },
      effect: "read",
    },
    {
      name: "example_seal",
      operationId: "example.seal",
      description: "Seals.",
      inputSchema: { type: "object", properties: {} },
      effect: "irreversible",
    },
  ],
  async () => ({}),
);
const say: UIMessage = { id: "m1", role: "user", parts: [{ type: "text", text: "Hello" }] };

describe("What a Koklo turn asks the model", () => {
  it("marks the tools for the provider's cache and caps what one call may write", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "t" });
            controller.enqueue({ type: "text-delta", id: "t", delta: "Hi." });
            controller.enqueue({ type: "text-end", id: "t" });
            controller.enqueue({
              type: "finish",
              finishReason: { unified: "stop", raw: undefined },
              usage: {
                inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 1, text: 1, reasoning: 0 },
              },
            });
            controller.close();
          },
        }),
      }),
    });
    const stream = await streamKokloTurn({
      model,
      instructions: trusted`x`,
      tools,
      messages: [say],
    });
    for await (const _message of readUIMessageStream({ stream: stream as never })) {
      // read to the end
    }
    const call = model.doStreamCalls[0];
    expect(call?.maxOutputTokens).toBe(KOKLO_AGENT_MAX_OUTPUT_TOKENS);
    const sent = (call?.tools ?? []) as { name: string; providerOptions?: unknown }[];
    expect(sent.map((tool) => tool.name)).toEqual(["example_hello", "example_seal"]);
    expect(sent[0]?.providerOptions).toBeUndefined();
    expect(sent[1]?.providerOptions).toEqual({
      anthropic: { cacheControl: { type: "ephemeral" } },
    });
  });

  it("streams the reason of a failed call as a Kit key, and hands it to the caller for the logs", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => {
        // Not retried, so the test does not wait for the SDK's backoff.
        throw callError(429, "rate limit exceeded", false);
      },
    });
    const failures: KokloTurnFailure[] = [];
    const stream = await streamKokloTurn({
      model,
      instructions: trusted`x`,
      tools,
      messages: [say],
      onFailure: (failure) => failures.push(failure),
    });
    const chunks: unknown[] = [];
    const reader = (stream as ReadableStream<unknown>).getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      chunks.push(read.value);
    }
    const raw = JSON.stringify(chunks);
    expect(chunks).toContainEqual({ type: "error", errorText: "kit.error.kokloProviderBusy" });
    expect(raw).not.toContain("rate limit exceeded");
    expect(failures).toEqual([{ kind: "busy", status: 429, key: "kit.error.kokloProviderBusy" }]);
  });
});
