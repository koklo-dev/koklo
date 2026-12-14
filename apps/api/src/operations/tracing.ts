import { isKitError } from "@koklo/kit";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { currentRequestId, logger } from "../logger.ts";
import { ConfirmationPending, type OperationMiddleware } from "./invoke.ts";

/** How a call ended, on its span and its log line. */
type CallResult = "ok" | "error" | "pending";

/** The error's code for a Kit error (`FORBIDDEN`), its class name otherwise: never its message, which may hold data. */
function errorNameOf(error: unknown): string {
  if (isKitError(error)) return error.code;
  return error instanceof Error ? error.name : typeof error;
}

/**
 * One span per operation call, on every door, checks included (KO-017): `koklo.door`, `koklo.operation`,
 * `koklo.module`, `koklo.duration_ms`, `koklo.result`, `koklo.request_id` when a request carries the call (KO-028)
 * and, on failure, `koklo.error`. A no-op until a tracer provider
 * is registered (`startTelemetry`).
 */
export function operationTracing(): OperationMiddleware {
  const tracer = trace.getTracer("koklo-api");
  const log = logger.child({ component: "operations" });
  return (invocation, next) => {
    const { door, entry } = invocation;
    const attributes = {
      "koklo.door": door,
      "koklo.operation": entry.operation.id,
      "koklo.module": entry.ownerId,
    };
    const requestId = currentRequestId();
    return tracer.startActiveSpan(
      `operation ${entry.operation.id}`,
      { attributes: requestId ? { ...attributes, "koklo.request_id": requestId } : attributes },
      async (span) => {
        const started = performance.now();
        const end = (result: CallResult, error?: unknown) => {
          const duration = Math.round(performance.now() - started);
          span.setAttributes({ "koklo.duration_ms": duration, "koklo.result": result });
          const fields = { ...attributes, durationMs: duration, result };
          if (error === undefined) log.debug(fields, "operation called");
          else {
            const name = errorNameOf(error);
            span.setAttribute("koklo.error", name);
            if (result === "error") span.setStatus({ code: SpanStatusCode.ERROR, message: name });
            log.info({ ...fields, error: name }, "operation refused or failed");
          }
          span.end();
        };
        try {
          const output = await next();
          end("ok");
          return output;
        } catch (error) {
          end(error instanceof ConfirmationPending ? "pending" : "error", error);
          throw error;
        }
      },
    );
  };
}
