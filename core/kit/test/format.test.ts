import { describe, expect, expectTypeOf, it } from "vitest";
import { currencyDigits, dateStyleOf, daysBetween } from "../src/format.ts";
import {
  createFormatter,
  defineTable,
  money,
  moneySchema,
  type NewRowOf,
  text,
} from "../src/index.ts";

// Expected strings are the exact output of Intl on Node 22 and 24 (ICU 78). Older ICU versions (72-73) put a narrow
// no-break space (U+202F) before AM/PM; French separates thousands with U+202F and the euro sign with U+00A0.
const NNBSP = " ";
const NBSP = " ";

const marie = createFormatter("fr-FR", "Europe/Paris");
const toronto = createFormatter("en-US", "America/Toronto");

describe("dates in the reader's locale and time zone (KO-023)", () => {
  const instant = "2026-03-03T13:00:00Z";

  it("shows the same instant as Marie in Paris and a person in Toronto read it", () => {
    expect(marie.dateTime(instant)).toBe("3 mars 2026 à 14:00");
    expect(toronto.dateTime(instant)).toBe("Mar 3, 2026, 8:00 AM");
  });

  it("accepts a Date, an ISO string or epoch milliseconds", () => {
    const date = new Date(instant);
    expect(marie.dateTime(date)).toBe(marie.dateTime(date.getTime()));
    expect(() => marie.dateTime("not a date")).toThrow(RangeError);
  });

  it("writes the day and the time alone, and takes Intl options", () => {
    expect(marie.date(instant)).toBe("3 mars 2026");
    expect(toronto.date(instant)).toBe("Mar 3, 2026");
    expect(marie.time(instant)).toBe("14:00");
    expect(toronto.time(instant)).toBe("8:00 AM");
    expect(marie.date(instant, { weekday: "long", day: "numeric", month: "long" })).toBe(
      "mardi 3 mars",
    );
  });

  it("uses each language's house style", () => {
    expect(dateStyleOf("fr-TG")).toBe("long");
    expect(dateStyleOf("en-GB")).toBe("medium");
  });

  it("gives the calendar date an instant falls on in the reader's zone", () => {
    expect(marie.calendarDateOf("2026-02-16T23:30:00Z")).toBe("2026-02-17");
    expect(toronto.calendarDateOf("2026-02-16T23:30:00Z")).toBe("2026-02-16");
  });
});

describe("calendar dates (KO-023)", () => {
  it("shows a sprint ending on 2026-02-17 in Lomé as 17 February in Toronto", () => {
    const end = "2026-02-17";
    expect(toronto.calendarDate(end)).toBe("Feb 17, 2026");
    expect(createFormatter("fr-CA", "America/Toronto").calendarDate(end)).toBe("17 février 2026");
    expect(marie.calendarDate(end, { day: "numeric", month: "long" })).toBe("17 février");
    // What a midnight timestamp in Lomé would have shown: the 16th. Calendar dates are never instants.
    expect(toronto.date("2026-02-17T00:00:00Z")).toBe("Feb 16, 2026");
  });

  it("refuses what is not a calendar date", () => {
    expect(() => marie.calendarDate("2026-02-30")).toThrow(RangeError);
    expect(() => marie.calendarDate("17/02/2026")).toThrow(RangeError);
  });

  it("counts the days between two calendar dates", () => {
    expect(daysBetween("2026-02-17", "2026-03-02")).toBe(13);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });
});

describe("relative times (KO-023)", () => {
  const now = "2026-03-03T13:00:00Z";

  it("picks the unit from the gap", () => {
    expect(marie.relative("2026-03-03T12:55:00Z", { now })).toBe("il y a 5 minutes");
    expect(marie.relative("2026-03-03T12:55:00Z", { now, style: "short" })).toBe(
      `il y a 5${NBSP}min`,
    );
    expect(toronto.relative("2026-03-05T13:00:00Z", { now })).toBe("in 2 days");
    expect(marie.relative("2026-03-02T13:00:00Z", { now })).toBe("hier");
    expect(toronto.relative("2026-03-03T12:59:58Z", { now })).toBe("2 seconds ago");
    expect(toronto.relative("2026-03-03T10:00:00Z", { now })).toBe("3 hours ago");
    expect(toronto.relative("2026-02-17T13:00:00Z", { now })).toBe("2 weeks ago");
    expect(toronto.relative("2025-12-03T13:00:00Z", { now })).toBe("3 months ago");
    expect(toronto.relative("2024-03-03T13:00:00Z", { now })).toBe("2 years ago");
  });

  it("measures from now by default", () => {
    expect(toronto.relative(new Date())).toBe("now");
  });
});

describe("numbers, money, units, durations and lists (KO-023)", () => {
  it("writes numbers and percentages", () => {
    expect(marie.number(1234.5)).toBe(`1${NNBSP}234,5`);
    expect(toronto.number(1234.5)).toBe("1,234.5");
    expect(marie.percent(0.25)).toBe(`25${NBSP}%`);
    expect(toronto.percent(0.255, { maximumFractionDigits: 1 })).toBe("25.5%");
  });

  it("writes amounts stored in minor units, with the currency's digits", () => {
    expect(marie.money({ amount: 123450, currency: "EUR" })).toBe(`1${NNBSP}234,50${NBSP}€`);
    expect(toronto.money({ amount: 123450, currency: "EUR" })).toBe("€1,234.50");
    expect(createFormatter("fr-TG", "Africa/Lome").money({ amount: 15000, currency: "XOF" })).toBe(
      `15${NNBSP}000${NBSP}F${NNBSP}CFA`,
    );
    expect(currencyDigits("XOF")).toBe(0);
    expect(currencyDigits("KWD")).toBe(3);
  });

  it("writes units", () => {
    expect(marie.unit(12, "kilometer")).toBe(`12${NNBSP}km`);
    expect(toronto.unit(3, "hour", { unitDisplay: "long" })).toBe("3 hours");
  });

  it("writes durations", () => {
    expect(marie.duration(5400)).toBe(`1${NBSP}heure et 30 minutes`);
    expect(toronto.duration(5400)).toBe("1 hour, 30 minutes");
    expect(toronto.duration(3725, { style: "short" })).toBe("1 hr, 2 min, 5 sec");
    expect(toronto.duration(0)).toBe("0 seconds");
  });

  it("writes lists", () => {
    expect(marie.list(["Awa", "Moussa", "Léa"])).toBe("Awa, Moussa et Léa");
    expect(toronto.list(["Awa", "Moussa", "Léa"], { type: "disjunction" })).toBe(
      "Awa, Moussa, or Léa",
    );
  });

  it("builds one formatter per locale and time zone", () => {
    expect(createFormatter("fr-FR", "Europe/Paris")).toBe(marie);
    expect(createFormatter("fr-FR", "Africa/Lome")).not.toBe(marie);
  });
});

describe("money columns (KO-023)", () => {
  const invoices = defineTable("billing_invoices", { title: text(), ...money("total") });

  it("stores the amount in minor units and its ISO 4217 code", () => {
    expect(invoices.allColumns.map((col) => [col.name, col.spec.type])).toContainEqual([
      "total_amount",
      "bigint",
    ]);
    expect(invoices.allColumns.map((col) => [col.name, col.spec.type])).toContainEqual([
      "total_currency",
      "text",
    ]);
    expectTypeOf<NewRowOf<typeof invoices>>().toEqualTypeOf<{
      title: string;
      totalAmount: number;
      totalCurrency: string;
      id?: string;
      organizationId?: string;
      spaceId?: string;
    }>();
  });

  it("validates amounts: whole minor units, a known currency", () => {
    expect(moneySchema.safeParse({ amount: 12345, currency: "EUR" }).success).toBe(true);
    expect(moneySchema.safeParse({ amount: 123.45, currency: "EUR" }).success).toBe(false);
    expect(moneySchema.safeParse({ amount: 100, currency: "ZZZ" }).success).toBe(false);
  });
});
