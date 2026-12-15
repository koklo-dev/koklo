import { assertWithinBudget, type LlmBudget } from "./llm-budget.ts";
import { isLlmCredential, type LlmCredential } from "./llm-credential.ts";
import { InvalidLlmRequestError, type InvalidLlmRequestReason } from "./llm-errors.ts";
import type { Unvalidated } from "./llm-output.ts";
import { isPlainJson } from "./llm-plain-json.ts";
import { type FramedPrompt, isFramedPrompt } from "./llm-prompt.ts";
import { LlmAbortedError } from "./llm-provider-errors.ts";
import type { LlmServingProviderId } from "./llm-provider-id.ts";

/** Logging trace: never content (`/^[A-Za-z0-9._:-]{1,64}$/`). */
export const LLM_TRACE_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;
/**
 * A model is never a path (TK-50c): no `..`, no leading or trailing `/`, at most one
 * `/` between two segments (`provider/model` of intermediaries, TK-95). Adapters whose
 * model enters the URL refuse any `/`.
 */
export const LLM_MODEL_PATTERN = /^(?!.*\.\.)(?=.{1,128}$)[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._:-]+)?$/;

export interface LlmTrace {
  readonly purpose: string;
  readonly correlationId: string;
}

export type LlmOutputSpec =
  | { readonly kind: "text" }
  | { readonly kind: "json"; readonly schema: Readonly<Record<string, unknown>> };

export interface LlmRequest {
  readonly model: string;
  readonly credential: LlmCredential;
  readonly prompt: FramedPrompt;
  readonly output: LlmOutputSpec;
  readonly budget: LlmBudget;
  /** Base address of a compatible endpoint; checked by the adapter (anti-SSRF). */
  readonly baseUrl?: string;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
  readonly trace: LlmTrace;
}

export const LLM_STOP_REASONS = ["end", "max-tokens", "stop-sequence", "refusal"] as const;
export type LlmStopReason = (typeof LLM_STOP_REASONS)[number];

export interface LlmUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface LlmResponse {
  readonly output: Unvalidated<unknown>;
  readonly stop: LlmStopReason;
  readonly usage: LlmUsage;
  readonly provider: LlmServingProviderId;
  readonly model: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const matches = (pattern: RegExp, value: unknown): boolean =>
  typeof value === "string" && pattern.test(value);

const isValidOutput = (output: unknown): boolean => {
  if (!isRecord(output)) {
    return false;
  }
  if (output.kind === "text") {
    return true;
  }
  return output.kind === "json" && isRecord(output.schema) && !Array.isArray(output.schema);
};

/** Maximum length of an accepted base address. */
export const LLM_BASE_URL_MAX_LENGTH = 2048;

const isValidBaseUrl = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "string" && value.length > 0 && value.length <= LLM_BASE_URL_MAX_LENGTH);

const isValidTemperature = (value: unknown): boolean =>
  value === undefined || (typeof value === "number" && value >= 0 && value <= 2);

const isValidSignal = (value: unknown): boolean =>
  value === undefined || value instanceof AbortSignal;

const isValidTrace = (trace: unknown): boolean =>
  isRecord(trace) &&
  matches(LLM_TRACE_PATTERN, trace.purpose) &&
  matches(LLM_TRACE_PATTERN, trace.correlationId);

/** Shape checks in the imposed order; the first failure gives the reason. */
const SHAPE_CHECKS: readonly (readonly [
  InvalidLlmRequestReason,
  (request: LlmRequest) => boolean,
])[] = [
  ["model", (r) => matches(LLM_MODEL_PATTERN, r.model)],
  ["credential", (r) => isLlmCredential(r.credential)],
  ["prompt", (r) => isFramedPrompt(r.prompt)],
  ["output", (r) => isValidOutput(r.output)],
  ["temperature", (r) => isValidTemperature(r.temperature)],
  ["signal", (r) => isValidSignal(r.signal)],
  ["trace", (r) => isValidTrace(r.trace)],
  ["baseUrl", (r) => isValidBaseUrl(r.baseUrl)],
];

/** Reads each field only once (an accessor cannot answer differently to a 2nd read). */
const readFields = (request: LlmRequest): LlmRequest => {
  const source = (request ?? {}) as Partial<LlmRequest>;
  const { output, budget, trace } = source;
  return {
    model: source.model,
    credential: source.credential,
    prompt: source.prompt,
    output: isRecord(output)
      ? { kind: output.kind, schema: (output as { schema?: unknown }).schema }
      : output,
    budget: isRecord(budget)
      ? {
          maxOutputTokens: budget.maxOutputTokens,
          timeoutMs: budget.timeoutMs,
          maxPromptChars: budget.maxPromptChars,
          maxCostMicroUsd: budget.maxCostMicroUsd,
        }
      : budget,
    baseUrl: source.baseUrl,
    temperature: source.temperature,
    signal: source.signal,
    trace: isRecord(trace) ? { purpose: trace.purpose, correlationId: trace.correlationId } : trace,
  } as LlmRequest;
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

/** Frozen copy of the output: the schema is cloned (a non-clonable value is refused). */
const freezeOutput = (output: LlmOutputSpec): LlmOutputSpec => {
  if (output.kind === "text") {
    return Object.freeze({ kind: "text" });
  }
  try {
    if (isPlainJson(output.schema)) {
      return deepFreeze({ kind: "json", schema: structuredClone(output.schema) });
    }
  } catch {
    // a non-clonable value is refused like a value that is not JSON
  }
  throw new InvalidLlmRequestError("output");
};

const snapshotOf = (read: LlmRequest): LlmRequest => {
  const { temperature, signal, baseUrl } = read;
  return Object.freeze({
    model: read.model,
    credential: read.credential,
    prompt: read.prompt,
    output: freezeOutput(read.output),
    budget: Object.freeze({ ...read.budget }),
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(signal === undefined ? {} : { signal }),
    trace: Object.freeze({ ...read.trace }),
  });
};

/**
 * The single guard of an adapter before any network call (shape, trace, budget, cancellation).
 * Returns a deeply frozen snapshot, each field read only once: the adapter only uses
 * this snapshot, never the original request (TOCTOU, TK-50c).
 */
export const assertLlmRequest = (
  request: LlmRequest,
  operation: "complete" | "stream" = "complete",
): LlmRequest => {
  const read = readFields(request);
  for (const [reason, isValid] of SHAPE_CHECKS) {
    if (!isValid(read)) {
      throw new InvalidLlmRequestError(reason);
    }
  }
  assertWithinBudget(read);
  if (read.signal?.aborted) {
    throw new LlmAbortedError({ operation });
  }
  return snapshotOf(read);
};
