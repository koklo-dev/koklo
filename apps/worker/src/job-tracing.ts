import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { logger } from "./logger.ts";

/** A pg-boss job, as its span describes it. */
export interface TracedJob {
  readonly queue: string;
  readonly id: string;
  readonly retryCount: number;
  /** Extra attributes: the project synced, the subscription delivered. */
  readonly attributes?: Readonly<Record<string, string>>;
}

const log = logger.child({ component: "jobs" });

/**
 * One span per pg-boss job (KO-017): `messaging.system=pg-boss`, the queue, the job id, `koklo.job.try`,
 * `koklo.duration_ms` and `koklo.result`. A no-op until a tracer provider is registered (`startTelemetry`). The job's
 * error is rethrown, so pg-boss retries it.
 */
export async function inJobSpan<T>(job: TracedJob, run: () => Promise<T>): Promise<T> {
  const attributes = {
    "messaging.system": "pg-boss",
    "messaging.destination.name": job.queue,
    "messaging.message.id": job.id,
    "koklo.job.try": job.retryCount + 1,
    ...job.attributes,
  };
  const tracer = trace.getTracer("koklo-worker");
  const options = { kind: SpanKind.CONSUMER, attributes };
  return tracer.startActiveSpan(`job ${job.queue}`, options, async (span) => {
    const started = performance.now();
    const end = (result: "ok" | "error") => {
      const duration = Math.round(performance.now() - started);
      span.setAttributes({ "koklo.duration_ms": duration, "koklo.result": result });
      log.debug({ ...attributes, durationMs: duration, result }, "job done");
      span.end();
    };
    try {
      const output = await run();
      end("ok");
      return output;
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      span.setAttribute("koklo.error", name);
      span.setStatus({ code: SpanStatusCode.ERROR, message: name });
      end("error");
      throw error;
    }
  });
}
