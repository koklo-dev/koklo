import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { afterAll, describe, expect, it } from "vitest";
import { inJobSpan } from "../src/job-tracing.ts";
import { startTelemetry } from "../src/telemetry.ts";

const exporter = new InMemorySpanExporter();
const telemetry = startTelemetry("koklo-worker", {
  env: { OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.invalid:4318" },
  exporter,
});

afterAll(async () => {
  await telemetry?.shutdown();
});

describe("traces of pg-boss jobs (KO-017)", () => {
  it("exports nothing without OTEL_EXPORTER_OTLP_ENDPOINT", () => {
    expect(startTelemetry("koklo-worker", { env: {} })).toBeUndefined();
  });

  it("gives each job a span with its queue, id and try, and rethrows its failure", async () => {
    expect(
      await inJobSpan(
        { queue: "sync", id: "job-1", retryCount: 0, attributes: { "koklo.project_id": "p1" } },
        async () => "done",
      ),
    ).toBe("done");
    await expect(
      inJobSpan({ queue: "sub", id: "job-2", retryCount: 2 }, async () => {
        throw new TypeError("boom");
      }),
    ).rejects.toThrow("boom");
    await telemetry?.flush();

    const spans = exporter.getFinishedSpans();
    expect(spans.map((span) => span.name)).toEqual(["job sync", "job sub"]);
    expect(spans[0]?.attributes).toMatchObject({
      "messaging.system": "pg-boss",
      "messaging.destination.name": "sync",
      "messaging.message.id": "job-1",
      "koklo.job.try": 1,
      "koklo.project_id": "p1",
      "koklo.result": "ok",
    });
    expect(spans[1]?.attributes).toMatchObject({
      "koklo.job.try": 3,
      "koklo.result": "error",
      "koklo.error": "TypeError",
    });
    expect(spans[0]?.resource.attributes["service.name"]).toBe("koklo-worker");
  });
});
