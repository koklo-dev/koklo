import {
  LlmAuthError,
  LlmContextTooLongError,
  LlmQuotaExceededError,
  LlmRateLimitedError,
} from "@koklo/domain";
import { APICallError, RetryError } from "ai";
import { errorForStatus } from "../common/errors.ts";

/** Why a conversation turn failed, as the person can act on it. */
export type KokloTurnFailureKind = "busy" | "credit" | "key" | "tooLong" | "unexpected";

/** A failed turn: the kind, the provider's HTTP status when there was one, and the Kit key the person reads. */
export interface KokloTurnFailure {
  readonly kind: KokloTurnFailureKind;
  readonly status?: number | undefined;
  readonly key: string;
}

const KEY_OF: Readonly<Record<KokloTurnFailureKind, string>> = {
  busy: "kit.error.kokloProviderBusy",
  credit: "kit.error.kokloProviderCredit",
  key: "kit.error.kokloProviderKey",
  tooLong: "kit.error.kokloTooLong",
  unexpected: "kit.error.unexpected",
};

/** Statuses a provider answers when it is overloaded (Anthropic's 529) or briefly down. */
const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 504, 529]);

/** The provider's HTTP error behind what the SDK threw, after its retries. */
function callErrorOf(error: unknown): APICallError | undefined {
  const last = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(last) ? last : undefined;
}

/**
 * The reason a turn failed, without the provider's message, URL, headers or body: only what the person can act on
 * (wait a minute, top up the credit, check the key, start a new conversation) and the status, for the logs.
 */
export function kokloTurnFailureOf(error: unknown): KokloTurnFailure {
  const call = callErrorOf(error);
  const status = call?.statusCode;
  const of = (kind: KokloTurnFailureKind): KokloTurnFailure => ({
    kind,
    status,
    key: KEY_OF[kind],
  });
  if (call === undefined || status === undefined) return of("unexpected");
  // The provider only serves to read the body's cause here: the error class is the same for every provider.
  const typed = errorForStatus(
    { provider: "anthropic", operation: "stream" },
    status,
    undefined,
    call.responseBody ?? "",
  );
  if (typed instanceof LlmQuotaExceededError) return of("credit");
  if (typed instanceof LlmRateLimitedError || BUSY_STATUSES.has(status)) return of("busy");
  if (typed instanceof LlmAuthError) return of("key");
  if (typed instanceof LlmContextTooLongError) return of("tooLong");
  return of("unexpected");
}
