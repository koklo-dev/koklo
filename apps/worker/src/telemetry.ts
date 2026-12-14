import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, type SpanExporter, TracerProvider } from "@opentelemetry/sdk-trace";

/** The trace export of a running process; flush before reading an exporter, shut down before exiting. */
export interface Telemetry {
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

export interface TelemetryOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Replaces the OTLP exporter (tests: an in-memory exporter, no network). */
  readonly exporter?: SpanExporter;
}

/**
 * Trace export (KO-017): off by default, on when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (OTLP over HTTP; the exporter
 * also reads `OTEL_EXPORTER_OTLP_HEADERS` and the other standard variables). Without it, spans are no-ops and cost
 * nothing. `OTEL_SERVICE_NAME` overrides the service name.
 */
export function startTelemetry(
  serviceName: string,
  options: TelemetryOptions = {},
): Telemetry | undefined {
  const env = options.env ?? process.env;
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) return undefined;
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": env.OTEL_SERVICE_NAME || serviceName }),
    spanProcessors: [
      new BatchSpanProcessor({ exporter: options.exporter ?? new OTLPTraceExporter() }),
    ],
  });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(provider);
  return {
    flush: () => provider.forceFlush(),
    shutdown: async () => {
      await provider.shutdown();
      trace.disable();
      context.disable();
    },
  };
}
