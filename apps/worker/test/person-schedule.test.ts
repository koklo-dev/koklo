import type { PreferencesOwner } from "@koklo/db";
import { describe, expect, it } from "vitest";
import { nextRunAt, type PersonScheduleDeps, schedulePersonJob } from "../src/person-schedule.ts";

function deps(now: string, timeZone = "Europe/Paris") {
  const sent: { name: string; data: object; options: object }[] = [];
  const asked: PreferencesOwner[] = [];
  const value: PersonScheduleDeps = {
    boss: {
      send: async (name, data, options) => {
        sent.push({ name, data, options });
        return `job-${sent.length}`;
      },
    },
    preferences: async (owner) => {
      asked.push(owner);
      return { locale: "fr-FR", timeZone };
    },
    now: () => new Date(now),
  };
  return { value, sent, asked };
}

const summary = {
  queue: "digest.morning",
  person: { userId: "u-marie", organizationId: "salon" },
  at: { hour: 8 },
  data: { kind: "morning" },
};

describe("a morning summary at 8:00 for a person in Europe/Paris (KO-023)", () => {
  it("is sent at 7:00 UTC in winter and 6:00 UTC in summer", () => {
    const paris = "Europe/Paris";
    expect(nextRunAt(paris, { hour: 8 }, new Date("2026-01-15T10:00:00Z")).toISOString()).toBe(
      "2026-01-16T07:00:00.000Z",
    );
    expect(nextRunAt(paris, { hour: 8 }, new Date("2026-07-15T03:00:00Z")).toISOString()).toBe(
      "2026-07-15T06:00:00.000Z",
    );
  });

  it("queues the next run in the person's time zone, once per local day", async () => {
    const { value, sent, asked } = deps("2026-03-28T08:00:00Z");
    const run = await schedulePersonJob(value, summary);
    expect(asked).toEqual([{ userId: "u-marie", organizationId: "salon" }]);
    // Saturday after 8:00 in Paris: Sunday 29 March, the first day of summer time.
    expect(run).toEqual({
      jobId: "job-1",
      startAfter: new Date("2026-03-29T06:00:00.000Z"),
      timeZone: "Europe/Paris",
    });
    expect(sent).toEqual([
      {
        name: "digest.morning",
        data: { kind: "morning" },
        options: { startAfter: run.startAfter, singletonKey: "u-marie:2026-03-29" },
      },
    ]);
  });

  it("follows the person's own zone: 8:00 in Lomé is 8:00 UTC all year", async () => {
    const { value } = deps("2026-07-15T03:00:00Z", "Africa/Lome");
    expect((await schedulePersonJob(value, summary)).startAfter.toISOString()).toBe(
      "2026-07-15T08:00:00.000Z",
    );
  });
});
