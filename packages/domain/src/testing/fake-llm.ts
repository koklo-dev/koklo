import type { LlmBudget } from "../llm-budget.ts";
import { revealLlmCredential } from "../llm-credential.ts";
import { InvalidLlmRequestError } from "../llm-errors.ts";
import { unvalidated } from "../llm-output.ts";
import type { FramedPrompt } from "../llm-prompt.ts";
import type { LlmProvider, LlmStreamEvent } from "../llm-provider.ts";
import { LlmAbortedError, LlmAuthError, type LlmProviderError } from "../llm-provider-errors.ts";
import {
  assertLlmRequest,
  type LlmOutputSpec,
  type LlmRequest,
  type LlmResponse,
  type LlmStopReason,
  type LlmTrace,
} from "../llm-request.ts";

/** Fixed approximation: one token per four characters (deterministic, without a tokenizer). */
const CHARS_PER_TOKEN = 4;
const tokensOf = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

/** A recorded call: never the key (`credential` is absent by construction). */
export interface FakeLlmCall {
  readonly model: string;
  readonly prompt: FramedPrompt;
  readonly output: LlmOutputSpec;
  readonly budget: LlmBudget;
  readonly temperature?: number;
  readonly trace: LlmTrace;
}

export type FakeLlmReply = {
  readonly reply: unknown;
  readonly stop?: LlmStopReason;
};
export type FakeLlmFailure = { readonly fail: LlmProviderError };
/** `when` picks the step (the first unconsumed one that matches); without `when`, the next one. */
export type FakeLlmStep = (FakeLlmReply | FakeLlmFailure) & {
  readonly when?: (call: FakeLlmCall) => boolean;
};

export interface FakeLlmOptions {
  /** Served model returned in the response (default: the requested model). */
  readonly servedModel?: string;
  /** Keys the fake refuses with `LlmAuthError`. */
  readonly rejectedKeys?: readonly string[];
}

/** The script is exhausted: the caller made more calls than there are steps (never any content). */
export class FakeLlmScriptExhaustedError extends Error {
  constructor() {
    super("Le script du faux LLM est épuisé");
    this.name = "FakeLlmScriptExhaustedError";
  }
}

type FakeLlmOutcome = FakeLlmReply | (FakeLlmFailure & { readonly fresh?: true });

/** Copy of the error (same class, same own properties): a new instance per call. */
const freshCopy = (error: LlmProviderError): LlmProviderError =>
  Object.defineProperties(
    Object.create(Object.getPrototypeOf(error)),
    Object.getOwnPropertyDescriptors(error),
  );

/** Text truncated to the output budget: `[sortie, tronquée]`; a JSON is never truncated. */
const truncated = (reply: unknown, maxOutputTokens: number): [unknown, boolean] => {
  const limit = maxOutputTokens * CHARS_PER_TOKEN;
  return typeof reply === "string" && reply.length > limit
    ? [reply.slice(0, limit), true]
    : [reply, false];
};

/** Size of a text chunk of the simulated stream. */
const STREAM_CHUNK_CHARS = 16;

const charsOf = (reply: unknown): number =>
  typeof reply === "string" ? reply.length : (JSON.stringify(reply) ?? "").length;

/** Scripted, deterministic fake LLM: no clock, no randomness, no timer; never obeys the data. */
export class FakeLlm implements LlmProvider {
  readonly id = "fake" as const;

  readonly options: FakeLlmOptions;
  readonly #steps: FakeLlmStep[] = [];
  readonly #calls: FakeLlmCall[] = [];
  #always: FakeLlmOutcome | undefined;

  /** `options` is copied and frozen, `rejectedKeys` too: a later mutation has no effect. */
  constructor(options: FakeLlmOptions = {}) {
    this.options = Object.freeze({
      ...options,
      ...(options.rejectedKeys === undefined
        ? {}
        : { rejectedKeys: Object.freeze([...options.rejectedKeys]) }),
    });
  }

  /** Always answers the same output (text or JSON), never exhausted. */
  static replying(output: unknown, options: FakeLlmOptions = {}): FakeLlm {
    const fake = new FakeLlm(options);
    fake.#always = { reply: structuredClone(output) };
    return fake;
  }

  /** Always fails with this typed error (`timingOut` = `failing(new LlmTimeoutError(...))`). */
  static failing(error: LlmProviderError, options: FakeLlmOptions = {}): FakeLlm {
    const fake = new FakeLlm(options);
    fake.#always = { fail: error, fresh: true };
    return fake;
  }

  /** Steps consumed once; exhausted -> `FakeLlmScriptExhaustedError`. */
  script(steps: readonly FakeLlmStep[]): this {
    this.#steps.push(...steps);
    return this;
  }

  get calls(): readonly FakeLlmCall[] {
    return [...this.#calls];
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    return this.#answer(assertLlmRequest(request));
  }

  /** Text stream: 16-character chunks then `end`; same guards as `complete`, JSON refused. */
  async *stream(request: LlmRequest): AsyncGenerator<LlmStreamEvent> {
    const snapshot = assertLlmRequest(request, "stream");
    if (snapshot.output.kind !== "text") {
      throw new InvalidLlmRequestError("output");
    }
    const response = await this.#answer(snapshot);
    const text = String(response.output as unknown);
    for (let at = 0; at < text.length; at += STREAM_CHUNK_CHARS) {
      if (snapshot.signal?.aborted) {
        throw new LlmAbortedError({ operation: "stream", provider: this.id });
      }
      yield { type: "text", text: text.slice(at, at + STREAM_CHUNK_CHARS) };
    }
    if (snapshot.signal?.aborted) {
      throw new LlmAbortedError({ operation: "stream", provider: this.id });
    }
    yield {
      type: "end",
      stop: response.stop,
      usage: response.usage,
      provider: response.provider,
      model: response.model,
    };
  }

  async #answer(snapshot: LlmRequest): Promise<LlmResponse> {
    if (this.options.rejectedKeys?.includes(revealLlmCredential(snapshot.credential))) {
      throw new LlmAuthError({ operation: "complete", provider: this.id });
    }
    const call: FakeLlmCall = Object.freeze({
      model: snapshot.model,
      prompt: snapshot.prompt,
      output: snapshot.output,
      budget: snapshot.budget,
      trace: snapshot.trace,
      ...(snapshot.temperature === undefined ? {} : { temperature: snapshot.temperature }),
    });
    this.#calls.push(call);
    const outcome = this.#next(call);
    if ("fail" in outcome) {
      throw "fresh" in outcome ? freshCopy(outcome.fail) : outcome.fail;
    }
    return this.#respond(snapshot, outcome);
  }

  /** First unconsumed step whose `when` accepts the call, otherwise the permanent output. */
  #next(call: FakeLlmCall): FakeLlmOutcome {
    const index = this.#steps.findIndex((step) => step.when?.(call) ?? true);
    if (index >= 0) {
      return this.#steps.splice(index, 1)[0] as FakeLlmStep;
    }
    if (this.#always === undefined) {
      throw new FakeLlmScriptExhaustedError();
    }
    return this.#always;
  }

  #respond(request: LlmRequest, outcome: FakeLlmReply): LlmResponse {
    const { prompt, budget } = request;
    const [output, cut] = truncated(structuredClone(outcome.reply), budget.maxOutputTokens);
    return {
      output: unvalidated(output),
      stop: cut ? "max-tokens" : (outcome.stop ?? "end"),
      usage: {
        inputTokens: tokensOf(prompt.system.length + prompt.user.length),
        outputTokens: Math.min(tokensOf(charsOf(output)), budget.maxOutputTokens),
      },
      provider: this.id,
      model: this.options.servedModel ?? request.model,
    };
  }
}
