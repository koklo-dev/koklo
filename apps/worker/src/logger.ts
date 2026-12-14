import type { KitLogger } from "@koklo/kit";
import { trace } from "@opentelemetry/api";
import { type Logger, pino } from "pino";

/**
 * Structured logs for operators (KO-017): one JSON line per message, in English, with the trace and span ids of the
 * current span when traces are exported. `LOG_LEVEL` sets the level (`info` by default).
 */
export const logger: Logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: { service: "koklo-worker" },
  mixin() {
    const span = trace.getActiveSpan()?.spanContext();
    return span ? { trace_id: span.traceId, span_id: span.spanId } : {};
  },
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
