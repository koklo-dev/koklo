import {
  LlmAuthError,
  LlmContextTooLongError,
  LlmModelNotFoundError,
  type LlmProviderError,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmTimeoutError,
} from "@koklo/domain";
import { diagnosticOf, type ErrorContext, unavailable } from "./diagnostic.ts";

const SECOND_MS = 1_000;
/** Decimal seconds only (no HTTP date, sign, decimal point or exponent). */
const RETRY_AFTER = /^\d{1,15}$/;
const OUT_OF_CREDIT =
  /credit balance is too low|insufficient_quota|exceeded your current quota|insufficient credits/i;
const TOO_LONG =
  /prompt is too long|context length|context_length_exceeded|maximum context|too many tokens/i;

/** `retry-after` in milliseconds; any doubtful value counts as 0 (the domain caps it at 1 h). */
export const retryAfterMs = (value: string | null | undefined): number =>
  typeof value === "string" && RETRY_AFTER.test(value) ? Number(value) * SECOND_MS : 0;

const stringOf = (value: unknown): string => (typeof value === "string" ? value : "");

/** Message of an error body (`error.message` or `message`); used to recognize a cause. */
export const errorMessageOf = (text: string): string => {
  try {
    const body = JSON.parse(text) as { error?: { message?: unknown }; message?: unknown } | null;
    return stringOf(body?.error?.message) || stringOf(body?.message);
  } catch {
    return "";
  }
};

/** A 400 is only recognized for the credit balance and the context that is too long; otherwise unavailable. */
const badRequest = (context: ErrorContext, message: string): LlmProviderError => {
  if (OUT_OF_CREDIT.test(message)) {
    return new LlmQuotaExceededError(diagnosticOf(context, 400));
  }
  return TOO_LONG.test(message)
    ? new LlmContextTooLongError(diagnosticOf(context, 400))
    : unavailable(context, 400);
};

const rateLimited = (context: ErrorContext, retryAfter: string | undefined, message: string) =>
  OUT_OF_CREDIT.test(message)
    ? new LlmQuotaExceededError(diagnosticOf(context, 429))
    : new LlmRateLimitedError({
        ...diagnosticOf(context, 429),
        retryAfterMs: retryAfterMs(retryAfter),
      });

/**
 * Typed error of a failed HTTP status. `body` (text of the body) only serves to recognize a cause
 * (400, 429); `retryAfter` is the raw header. No upstream header, body or message is kept.
 */
export const errorForStatus = (
  context: ErrorContext,
  status: number,
  retryAfter: string | null | undefined,
  body: string,
): LlmProviderError => {
  const diagnostic = diagnosticOf(context, status);
  switch (status) {
    case 400:
      return badRequest(context, errorMessageOf(body));
    case 401:
    case 403:
      return new LlmAuthError(diagnostic);
    case 402:
      return new LlmQuotaExceededError(diagnostic);
    case 404:
      return new LlmModelNotFoundError(diagnostic);
    case 408:
      return new LlmTimeoutError(diagnostic);
    case 413:
      return new LlmContextTooLongError(diagnostic);
    case 429:
      return rateLimited(context, retryAfter ?? undefined, errorMessageOf(body));
    default:
      return unavailable(context, status);
  }
};
