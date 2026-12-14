import { describe, expect, it } from "vitest";
import { createFormatter } from "../src/format.ts";
import {
  addCalendarDays,
  calendarDateIn,
  endOfCalendarDate,
  nextWallClockTime,
  startOfCalendarDate,
  zonedInstant,
} from "../src/time.ts";

describe("calendar dates and their time zone (KO-023)", () => {
  it("ends a sprint of 2026-02-17 in Lomé at 19:00 on the 17th for a person in Toronto", () => {
    const end = endOfCalendarDate("2026-02-17", "Africa/Lome");
    expect(end.toISOString()).toBe("2026-02-18T00:00:00.000Z");
    expect(createFormatter("en-US", "America/Toronto").dateTime(end)).toBe("Feb 17, 2026, 7:00 PM");
  });

  it("starts a day at its first instant, even when DST skips midnight", () => {
    expect(startOfCalendarDate("2026-03-29", "Europe/Paris").toISOString()).toBe(
      "2026-03-28T23:00:00.000Z",
    );
    // Santiago skips from 23:59:59 to 01:00 on 2026-09-06.
    expect(startOfCalendarDate("2026-09-06", "America/Santiago").toISOString()).toBe(
      "2026-09-06T04:00:00.000Z",
    );
  });

  it("moves calendar dates by days and finds the date of an instant in a zone", () => {
    expect(addCalendarDays("2026-02-27", 2)).toBe("2026-03-01");
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(calendarDateIn("2026-02-16T23:30:00Z", "Europe/Paris")).toBe("2026-02-17");
    expect(calendarDateIn(new Date("2026-02-16T23:30:00Z"), "America/Toronto")).toBe("2026-02-16");
  });

  it("moves a local time that DST skips forward", () => {
    expect(zonedInstant("2026-03-29", { hour: 2, minute: 30 }, "Europe/Paris").toISOString()).toBe(
      "2026-03-29T01:30:00.000Z",
    );
  });
});

describe("a morning summary at 8:00 for a person in Europe/Paris (KO-023)", () => {
  const paris = "Europe/Paris";

  it("is sent at 7:00 UTC in winter and 6:00 UTC in summer", () => {
    expect(nextWallClockTime("2026-01-15T10:00:00Z", paris, { hour: 8 }).toISOString()).toBe(
      "2026-01-16T07:00:00.000Z",
    );
    expect(nextWallClockTime("2026-07-15T03:00:00Z", paris, { hour: 8 }).toISOString()).toBe(
      "2026-07-15T06:00:00.000Z",
    );
  });

  it("moves when daylight saving time starts and ends", () => {
    // Saturday 28 March, after 8:00: the next one is Sunday 29, the first day of summer time.
    expect(nextWallClockTime("2026-03-28T08:00:00Z", paris, { hour: 8 }).toISOString()).toBe(
      "2026-03-29T06:00:00.000Z",
    );
    // Saturday 24 October, after 8:00: the next one is Sunday 25, back to winter time.
    expect(nextWallClockTime(Date.parse("2026-10-24T07:00:00Z"), paris, { hour: 8 })).toEqual(
      new Date("2026-10-25T07:00:00.000Z"),
    );
  });

  it("is strictly after the given instant", () => {
    expect(
      nextWallClockTime("2026-01-16T07:00:00Z", paris, { hour: 8, minute: 0 }).toISOString(),
    ).toBe("2026-01-17T07:00:00.000Z");
  });
});
