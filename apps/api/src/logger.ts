import { AsyncLocalStorage } from "node:async_hooks";
import type { KitLogger } from "@koklo/kit";
import { trace } from "@opentelemetry/api";
import { type Logger, pino } from "pino";

/** The correlation id of the request being served (KO-028), set by `requestIds()` around each request. */
export const requestScope = new AsyncLocalStorage<string>();

/** The correlation id of the request being served, if any. */
export function currentRequestId(): string | undefined {
  return requestScope.getStore();
}

/** What every log line adds: the current trace and span, and the request's correlation id. */
export function logContext(): Record<string, string> {
  const span = trace.getActiveSpan()?.spanContext();
  const requestId = currentRequestId();
  return {
    ...(span ? { trace_id: span.traceId, span_id: span.spanId } : {}),
    ...(requestId ? { request_id: requestId } : {}),
  };
}

/**
 * Structured logs for operators (KO-017): one JSON line per message, in English, with the trace and span ids of the
 * current span when traces are exported, and the request's correlation id (`request_id`, KO-028). `LOG_LEVEL` sets
 * the level (`info` by default).
 */
export const logger: Logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: { service: "koklo-api" },
  mixin: logContext,
});

/** The Kit's logger (`ctx.log`) on a pino logger. */
export function kitLoggerOf(target: Logger): KitLogger {
  return {
    debug: (message, data) => target.debug(data ?? {}, message),
    info: (message, data) => target.info(data ?? {}, message),
    warn: (message, data) => target.warn(data ?? {}, message),
    error: (message, data) => target.error(data ?? {}, message),
  };
}
