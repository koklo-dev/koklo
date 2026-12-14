import {
  isLlmProviderId,
  type LlmProvider,
  type LlmRequest,
  type LlmStreamEvent,
  type LlmUsage,
} from "@koklo/domain";
import { type Span, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { actualCostMicroUsd } from "../common/pricing.ts";

const tracer = () => trace.getTracer("koklo-llm");

/** The span of one AI call (KO-017): the provider, the requested model and the call's purpose; never the prompt. */
function startCallSpan(provider: LlmProvider, request: LlmRequest, streamed: boolean): Span {
  return tracer().startSpan(`ai ${provider.id}`, {
    kind: SpanKind.CLIENT,
    attributes: {
      "gen_ai.provider.name": provider.id,
      "gen_ai.request.model": request.model,
      "koklo.ai.purpose": request.trace.purpose,
      "koklo.ai.streamed": streamed,
    },
  });
}

/** Tokens, and the cost as the meter counts it when the provider has a price (the test provider has none). */
function endWithUsage(span: Span, provider: LlmProvider, model: string, usage: LlmUsage): void {
  span.setAttributes({
    "gen_ai.response.model": model,
    "gen_ai.usage.input_tokens": usage.inputTokens,
    "gen_ai.usage.output_tokens": usage.outputTokens,
    "koklo.result": "ok",
  });
  if (isLlmProviderId(provider.id)) {
    span.setAttribute("koklo.ai.cost_micro_usd", actualCostMicroUsd(provider.id, model, usage));
  }
  span.end();
}

function endWithError(span: Span, error: unknown): never {
  const name = error instanceof Error ? error.name : typeof error;
  span.setAttributes({ "koklo.result": "error", "koklo.error": name });
  span.setStatus({ code: SpanStatusCode.ERROR, message: name });
  span.end();
  throw error;
}

async function* tracedStream(
  provider: LlmProvider,
  request: LlmRequest,
): AsyncGenerator<LlmStreamEvent> {
  const span = startCallSpan(provider, request, true);
  let ended = false;
  try {
    for await (const event of provider.stream(request)) {
      if (event.type === "end") {
        endWithUsage(span, provider, event.model, event.usage);
        ended = true;
      }
      yield event;
    }
  } catch (error) {
    if (!ended) endWithError(span, error);
    throw error;
  } finally {
    // The caller stopped reading, or the provider ended without usage.
    if (!ended && span.isRecording()) span.end();
  }
}

/**
 * The provider with one span per call (KO-017): tokens and cost on success, the error's class on failure. A no-op
 * until the app registers a tracer provider.
 */
export function tracedProvider(provider: LlmProvider): LlmProvider {
  return {
    id: provider.id,
    complete: async (request) => {
      const span = startCallSpan(provider, request, false);
      try {
        const response = await provider.complete(request);
        endWithUsage(span, provider, response.model, response.usage);
        return response;
      } catch (error) {
        return endWithError(span, error);
      }
    },
    stream: (request) => tracedStream(provider, request),
  };
}
