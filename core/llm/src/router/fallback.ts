import {
  type AiFallbackReason,
  LlmAuthError,
  LlmProviderUnavailableError,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmTimeoutError,
} from "@koklo/domain";

type ErrorClass = abstract new (...args: never[]) => Error;

/**
 * The only errors that justify a fallback: authentication, limit, quota, unavailability,
 * timeout. Never cancellation, budget, refusal, context too long, invalid output,
 * rejected prompt, model not found or an untyped error.
 */
const TRIGGERS: readonly (readonly [ErrorClass, AiFallbackReason])[] = [
  [LlmAuthError, "auth"],
  [LlmRateLimitedError, "rate_limited"],
  [LlmQuotaExceededError, "quota"],
  [LlmProviderUnavailableError, "unavailable"],
  [LlmTimeoutError, "timeout"],
];

export const fallbackReasonOf = (error: unknown): AiFallbackReason | undefined =>
  TRIGGERS.find(([type]) => error instanceof type)?.[1];
