/**
 * `@koklo/kit/time`: calendar arithmetic and time-zone conversions with Temporal (ADR 0007, KO-023), through
 * `temporal-polyfill`, which uses the native `Temporal` where the runtime ships it. A calendar date (a deadline, a sprint
 * day) is a `date` column plus the time zone it belongs to; these helpers turn it into instants, and plan "8:00 for
 * Marie" in Marie's zone, across daylight saving time changes.
 *
 * A subpath of its own, not the Kit's server entry: the entry depends on zod alone (purity test), and a module that
 * only formats does not ship the polyfill.
 */
import { Temporal } from "temporal-polyfill";
import type { CalendarDate, InstantInput } from "./format.ts";

/** A local time of day: `{ hour: 8 }` is 8:00. */
export interface WallClockTime {
  readonly hour: number;
  readonly minute?: number;
}

function instantOf(value: InstantInput): Temporal.Instant {
  if (typeof value === "number") return Temporal.Instant.fromEpochMilliseconds(value);
  if (typeof value === "string") return Temporal.Instant.from(value);
  return Temporal.Instant.fromEpochMilliseconds(value.getTime());
}

const toDate = (instant: { readonly epochMilliseconds: number }) =>
  new Date(instant.epochMilliseconds);

/** The calendar date an instant falls on in a time zone: 23:30 UTC on 16 February is the 17th in Paris. */
export function calendarDateIn(value: InstantInput, timeZone: string): CalendarDate {
  return instantOf(value).toZonedDateTimeISO(timeZone).toPlainDate().toString();
}

/** The first instant of a calendar date in its time zone (midnight, or later when DST skips it). */
export function startOfCalendarDate(date: CalendarDate, timeZone: string): Date {
  return toDate(Temporal.PlainDate.from(date).toZonedDateTime({ timeZone }));
}

/**
 * The instant a calendar date ends in its time zone, exclusive: the start of the next day. A sprint that ends on
 * 2026-02-17 in Lomé ends at 2026-02-18T00:00Z, which is 19:00 on the 17th in Toronto.
 */
export function endOfCalendarDate(date: CalendarDate, timeZone: string): Date {
  return startOfCalendarDate(addCalendarDays(date, 1), timeZone);
}

/** A calendar date moved by whole days: `addCalendarDays("2026-02-27", 2)` is `2026-03-01`. */
export function addCalendarDays(date: CalendarDate, days: number): CalendarDate {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

/** The instant of a local time on a calendar date in a time zone; a time DST skips moves forward (2:30 → 3:30). */
export function zonedInstant(date: CalendarDate, at: WallClockTime, timeZone: string): Date {
  const plainTime = new Temporal.PlainTime(at.hour, at.minute ?? 0);
  return toDate(Temporal.PlainDate.from(date).toZonedDateTime({ timeZone, plainTime }));
}

/**
 * The next time the clock reads `at` in `timeZone`, strictly after `after`: "the next 8:00 for Marie". Computed on
 * the local calendar, not by adding 24 hours, so it stays at 8:00 when daylight saving time starts or ends: 7:00 UTC
 * in winter, 6:00 UTC in summer for `Europe/Paris`.
 */
export function nextWallClockTime(after: InstantInput, timeZone: string, at: WallClockTime): Date {
  const from = instantOf(after);
  const today = from.toZonedDateTimeISO(timeZone).toPlainDate().toString();
  const candidate = zonedInstant(today, at, timeZone);
  if (candidate.getTime() > from.epochMilliseconds) return candidate;
  return zonedInstant(addCalendarDays(today, 1), at, timeZone);
}
