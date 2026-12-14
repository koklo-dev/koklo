import type { LlmProvider, LlmRequest } from "@koklo/domain";
import {
  type Attributes,
  type Span,
  type SpanOptions,
  type SpanStatus,
  type Tracer,
  trace,
} from "@opentelemetry/api";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { actualCostMicroUsd } from "../src/index.ts";
import { tracedProvider } from "../src/router/traced-provider.ts";
import { bench, drain, REQUEST, spy, throwing } from "./support/router-bench.ts";

/** A span as the recording tracer keeps it. */
interface Recorded {
  readonly name: string;
  readonly attributes: Attributes;
  status?: SpanStatus;
  ended: number;
}

const recorded: Recorded[] = [];

/** Records spans in memory: the package has no OpenTelemetry SDK, only the API (KO-017). */
function recordingSpan(name: string, options: SpanOptions = {}): Span {
  const entry: Recorded = { name, attributes: { ...options.attributes }, ended: 0 };
  recorded.push(entry);
  const span = {
    setAttribute: (key: string, value: unknown) => {
      Object.assign(entry.attributes, { [key]: value });
      return span;
    },
    setAttributes: (attributes: Attributes) => {
      Object.assign(entry.attributes, attributes);
      return span;
    },
    setStatus: (status: SpanStatus) => {
      entry.status = status;
      return span;
    },
    end: () => {
      entry.ended += 1;
    },
    isRecording: () => entry.ended === 0,
  };
  return span as unknown as Span;
}

const tracer = { startSpan: recordingSpan } as unknown as Tracer;
trace.setGlobalTracerProvider({ getTracer: () => tracer });

afterAll(() => {
  trace.disable();
});

beforeEach(() => {
  recorded.length = 0;
});

const LLM_REQUEST = {
  model: "claude-sonnet-5-5",
  trace: { purpose: "idea-space" },
} as unknown as LlmRequest;

const streaming = (events: readonly unknown[], error?: Error): LlmProvider => ({
  id: "anthropic",
  complete: async () => {
    throw new Error("not used");
  },
  stream: async function* () {
    for (const event of events) yield event as never;
    if (error) throw error;
  },
});

const END = {
  type: "end",
  stop: "end",
  usage: { inputTokens: 10, outputTokens: 5 },
  provider: "anthropic",
  model: "claude-sonnet-5-5",
};

describe("one span per AI call (KO-017)", () => {
  it("carries the provider, the model, the purpose, the tokens and the metered cost", async () => {
    const { provider } = spy({ usage: { inputTokens: 1_000, outputTokens: 500 } });
    const anthropic: LlmProvider = { ...provider, id: "anthropic" };
    const { router } = bench({ providers: { anthropic } });
    await router.complete(REQUEST());
    expect(recorded).toHaveLength(1);
    const [span] = recorded;
    expect(span?.name).toBe("ai anthropic");
    expect(span?.ended).toBe(1);
    expect(span?.attributes).toMatchObject({
      "gen_ai.provider.name": "anthropic",
      "koklo.ai.purpose": "idea-space",
      "koklo.ai.streamed": false,
      "gen_ai.usage.input_tokens": 1_000,
      "gen_ai.usage.output_tokens": 500,
      "koklo.result": "ok",
    });
    const model = String(span?.attributes["gen_ai.response.model"]);
    expect(span?.attributes["koklo.ai.cost_micro_usd"]).toBe(
      actualCostMicroUsd("anthropic", model, { inputTokens: 1_000, outputTokens: 500 }),
    );
  });

  it("has no cost for the test provider, which has no price", async () => {
    const { provider } = spy();
    await tracedProvider(provider).complete(LLM_REQUEST);
    expect(recorded[0]?.attributes["gen_ai.usage.input_tokens"]).toBe(100);
    expect(recorded[0]?.attributes).not.toHaveProperty("koklo.ai.cost_micro_usd");
  });

  it("marks a failed call with the error's class and rethrows it", async () => {
    const error = new TypeError("boom");
    await expect(tracedProvider(throwing(error)).complete(LLM_REQUEST)).rejects.toBe(error);
    expect(recorded[0]?.attributes).toMatchObject({
      "koklo.result": "error",
      "koklo.error": "TypeError",
    });
    expect(recorded[0]?.status?.code).toBe(2);
    expect(recorded[0]?.ended).toBe(1);
  });

  it("names a thrown non-error by its type", async () => {
    const odd: LlmProvider = {
      id: "fake",
      complete: () => Promise.reject("refused"),
      stream: async function* () {},
    };
    await expect(tracedProvider(odd).complete(LLM_REQUEST)).rejects.toBe("refused");
    expect(recorded[0]?.attributes["koklo.error"]).toBe("string");
  });

  it("ends a stream's span with the usage of its end event", async () => {
    const text = { type: "text", text: "hi" };
    const events = await drain(tracedProvider(streaming([text, END])).stream(LLM_REQUEST));
    expect(events).toEqual([text, END]);
    expect(recorded[0]?.attributes).toMatchObject({
      "koklo.ai.streamed": true,
      "gen_ai.usage.output_tokens": 5,
      "koklo.result": "ok",
    });
    expect(recorded[0]?.ended).toBe(1);
  });

  it("marks a stream that fails before its end, and keeps a failure after it as is", async () => {
    const error = new Error("cut");
    await expect(drain(tracedProvider(streaming([], error)).stream(LLM_REQUEST))).rejects.toBe(
      error,
    );
    expect(recorded[0]?.attributes["koklo.result"]).toBe("error");
    await expect(drain(tracedProvider(streaming([END], error)).stream(LLM_REQUEST))).rejects.toBe(
      error,
    );
    expect(recorded[1]?.attributes["koklo.result"]).toBe("ok");
    expect(recorded.map((span) => span.ended)).toEqual([1, 1]);
  });

  it("ends the span when the caller stops reading", async () => {
    const stream = tracedProvider(streaming([{ type: "text", text: "a" }, END])).stream(
      LLM_REQUEST,
    );
    for await (const _event of stream) break;
    expect(recorded[0]?.ended).toBe(1);
    expect(recorded[0]?.attributes).not.toHaveProperty("koklo.result");
  });
});
