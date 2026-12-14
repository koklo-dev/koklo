import type { Database } from "@koklo/db";
import { describe, expect, it } from "vitest";
import { RETENTION_QUEUE, RETENTION_SCHEDULE, startRetention } from "../src/retention.ts";

describe("retention job (KO-027)", () => {
  it("plans the purge once a day on its own queue", async () => {
    const calls: string[] = [];
    await startRetention(
      {
        createQueue: async (name) => calls.push(`queue ${name}`),
        schedule: async (name, cron) => {
          calls.push(`schedule ${name} ${cron}`);
        },
        work: async (name) => {
          calls.push(`work ${name}`);
          return "worker";
        },
      },
      {} as Database,
    );
    expect(RETENTION_SCHEDULE).toBe("0 3 * * *");
    expect(calls).toEqual([
      `queue ${RETENTION_QUEUE}`,
      `schedule ${RETENTION_QUEUE} 0 3 * * *`,
      `work ${RETENTION_QUEUE}`,
    ]);
  });
});
