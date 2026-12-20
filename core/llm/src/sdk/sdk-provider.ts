import {
  assertLlmRequest,
  InvalidLlmRequestError,
  LlmAbortedError,
  LlmBudgetExceededError,
  type LlmProvider,
  type LlmProviderId,
  type LlmRequest,
  type LlmResponse,
  type LlmStopReason,
  type LlmStreamEvent,
  revealLlmCredential,
  unvalidated,
} from "@koklo/domain";
import {
  generateText,
  jsonSchema,
  type LanguageModel,
  NoObjectGeneratedError,
  Output,
  streamText,
} from "ai";
import { type CallOperation, diagnosticOf, type ErrorContext } from "../common/diagnostic.ts";
import { systemHostResolver } from "../common/dns-resolver.ts";
import type { FetchLike } from "../common/fetch-like.ts";
import { guardedFetch } from "../common/guarded-fetch.ts";
import { costUpperBoundFor } from "../common/pricing.ts";
import { assertResolvesPublic, assertSafeBaseUrl, type HostResolver } from "../common/ssrf.ts";
import { createModel } from "./create-model.ts";
import { type FailureSignals, toPortError } from "./sdk-errors.ts";
import { servedModelOf, stopOf, usageOf } from "./sdk-result.ts";

// The SDK writes its warnings to the process console: they have no place in our logs.
(globalThis as { AI_SDK_LOG_WARNINGS?: boolean }).AI_SDK_LOG_WARNINGS = false;

export interface SdkProviderOptions {
  /** Injectable transport; `globalThis.fetch` by default, read on each call. */
  readonly fetch?: FetchLike | undefined;
  /** DNS resolution of the rebinding guard (default: the system); injected by tests. */
  readonly resolveHost?: HostResolver | undefined;
  /** Test only, set by the code: allows `http://127.0.0.1` for a fake server. */
  readonly allowInsecureLoopbackForTests?: boolean | undefined;
}

/** Providers whose model does not enter the URL path: `provider/model` allowed. */
const SLASH_MODELS: ReadonlySet<LlmProviderId> = new Set(["openrouter", "openai_compatible"]);

interface Prepared {
  readonly snapshot: LlmRequest;
  readonly context: ErrorContext;
  readonly deadline: AbortSignal;
  readonly signals: FailureSignals;
  readonly model: ReturnType<typeof createModel>;
}

const noop = (): void => undefined;

/** SDK response before it is shaped for the port. */
interface Answer {
  readonly output: unknown;
  readonly stop: LlmStopReason;
  readonly usage: Parameters<typeof usageOf>[0];
  readonly modelId: unknown;
}

/**
 * JSON output cut by the token cap: the SDK throws it as an unreadable object. It is not an invalid
 * output: the response says "max-tokens", with the usage and the model the error carries (TK-115b).
 */
const truncatedOf = (error: unknown): Answer | undefined => {
  if (!NoObjectGeneratedError.isInstance(error) || error.finishReason !== "length") {
    return undefined;
  }
  return {
    output: undefined,
    stop: "max-tokens",
    usage: error.usage ?? { inputTokens: undefined, outputTokens: undefined },
    modelId: error.response?.modelId,
  };
};

/** Requested output: the parsed object (JSON), otherwise the text. */
const outputOf = (request: LlmRequest, result: { output: unknown; text: string }): unknown =>
  request.output.kind === "json" ? result.output : result.text;

/** Adapter of the `LlmProvider` port on top of the SDK: one class, six providers. */
export class SdkLlmProvider implements LlmProvider {
  readonly id: LlmProviderId;
  readonly #options: SdkProviderOptions;

  constructor(id: LlmProviderId, options: SdkProviderOptions = {}) {
    this.id = id;
    this.#options = options;
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const call = await this.#prepare(assertLlmRequest(request, "complete"), "complete");
    const { snapshot } = call;
    try {
      const result = await generateText({
        ...this.#settings(call, AbortSignal.any(this.#abortSignals(call))),
        output:
          snapshot.output.kind === "json"
            ? Output.object({ schema: jsonSchema(snapshot.output.schema) })
            : Output.text(),
      });
      const stop = stopOf(result, call.context);
      // Cut JSON response: the SDK has no output (reading it would throw), the partial text is of no use.
      const cut = stop === "max-tokens" && snapshot.output.kind === "json";
      return this.#response(call.context, {
        output: cut ? undefined : outputOf(snapshot, result),
        stop,
        usage: result.totalUsage,
        modelId: result.response.modelId,
      });
    } catch (error) {
      const cut = truncatedOf(error);
      if (cut !== undefined) return this.#response(call.context, cut);
      throw toPortError(error, call.context, call.signals);
    }
  }

  async *stream(request: LlmRequest): AsyncGenerator<LlmStreamEvent> {
    const snapshot = assertLlmRequest(request, "stream");
    if (snapshot.output.kind !== "text") {
      throw new InvalidLlmRequestError("output");
    }
    const call = await this.#prepare(snapshot, "stream");
    const stop = new AbortController();
    try {
      const result = streamText({
        ...this.#settings(call, AbortSignal.any([...this.#abortSignals(call), stop.signal])),
        onError: noop,
      });
      let end: LlmStreamEvent | undefined;
      for await (const part of result.fullStream) {
        if (part.type === "text-delta") {
          yield { type: "text", text: part.text };
        } else if (part.type === "error") {
          throw part.error;
        } else if (part.type === "finish") {
          end = {
            type: "end",
            stop: stopOf(part, call.context),
            usage: usageOf(part.totalUsage),
            provider: this.id,
            model: servedModelOf((await result.response).modelId, call.context),
          };
        }
      }
      if (snapshot.signal?.aborted) {
        throw new LlmAbortedError(diagnosticOf(call.context));
      }
      if (end === undefined) {
        throw new Error("flux sans fin");
      }
      yield end;
    } catch (error) {
      throw toPortError(error, call.context, call.signals);
    } finally {
      stop.abort();
    }
  }

  /**
   * The SDK model of a conversation (KO-206): the same checks as a call (model name, base address, no network
   * resolution to a private address) and the same guarded transport, for the agent loop that needs a model, not a
   * one-shot call. The key is read here, at the last moment.
   */
  async languageModel(target: {
    readonly model: string;
    readonly credential: LlmRequest["credential"];
    readonly baseUrl?: string | undefined;
  }): Promise<LanguageModel> {
    const context: ErrorContext = { provider: this.id, operation: "stream" };
    this.#assertModel(target.model);
    const baseUrl = await this.#checkedBaseUrl(target.baseUrl);
    return createModel(
      this.id,
      {
        apiKey: revealLlmCredential(target.credential),
        ...(baseUrl === undefined ? {} : { baseUrl }),
        fetch: guardedFetch(this.#options.fetch, context),
      },
      target.model,
    );
  }

  #response(context: ErrorContext, answer: Answer): LlmResponse {
    return {
      output: unvalidated(answer.output),
      stop: answer.stop,
      usage: usageOf(answer.usage),
      provider: this.id,
      model: servedModelOf(answer.modelId, context),
    };
  }

  #abortSignals({ snapshot, deadline }: Prepared): AbortSignal[] {
    return snapshot.signal === undefined ? [deadline] : [snapshot.signal, deadline];
  }

  /** Common call settings: a single attempt, without tools; the key is read here, at the last moment. */
  #settings({ snapshot, model }: Prepared, abortSignal: AbortSignal) {
    return {
      model,
      system: snapshot.prompt.system,
      prompt: snapshot.prompt.user,
      maxOutputTokens: snapshot.budget.maxOutputTokens,
      maxRetries: 0,
      abortSignal,
      ...(snapshot.temperature === undefined ? {} : { temperature: snapshot.temperature }),
    };
  }

  async #prepare(snapshot: LlmRequest, operation: CallOperation): Promise<Prepared> {
    const context: ErrorContext = { provider: this.id, operation };
    this.#assertModel(snapshot.model);
    const baseUrl = await this.#checkedBaseUrl(snapshot.baseUrl);
    this.#assertCostWithinBudget(snapshot, context);
    const deadline = AbortSignal.timeout(snapshot.budget.timeoutMs);
    const model = createModel(
      this.id,
      {
        apiKey: revealLlmCredential(snapshot.credential),
        ...(baseUrl === undefined ? {} : { baseUrl }),
        fetch: guardedFetch(this.#options.fetch, context),
      },
      snapshot.model,
    );
    return { snapshot, context, deadline, signals: { caller: snapshot.signal, deadline }, model };
  }

  #assertModel(model: string): void {
    if (model.includes("/") && !SLASH_MODELS.has(this.id)) {
      throw new InvalidLlmRequestError("model");
    }
  }

  /** `baseUrl`: required and checked for `openai_compatible`, refused elsewhere (anti-SSRF). */
  async #checkedBaseUrl(raw: string | undefined): Promise<string | undefined> {
    if ((this.id === "openai_compatible") !== (raw !== undefined)) {
      throw new InvalidLlmRequestError("baseUrl");
    }
    if (raw === undefined) {
      return undefined;
    }
    try {
      const url = assertSafeBaseUrl(raw, {
        allowInsecureLoopbackForTests: this.#options.allowInsecureLoopbackForTests === true,
      });
      await assertResolvesPublic(url, this.#options.resolveHost ?? systemHostResolver);
      return raw.replace(/\/+$/, "");
    } catch {
      throw new InvalidLlmRequestError("baseUrl");
    }
  }

  #assertCostWithinBudget(request: LlmRequest, context: ErrorContext): void {
    const { model, prompt, budget } = request;
    const bound = costUpperBoundFor(
      this.id,
      model,
      prompt.system.length + prompt.user.length,
      budget.maxOutputTokens,
    );
    if (bound > budget.maxCostMicroUsd) {
      throw new LlmBudgetExceededError({ ...diagnosticOf(context), limit: "cost" });
    }
  }
}

export const createSdkProvider = (
  id: LlmProviderId,
  options: SdkProviderOptions = {},
): LlmProvider => new SdkLlmProvider(id, options);
