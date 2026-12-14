/**
 * `@koklo/kit/format`: dates, numbers and amounts in the reader's locale and time zone (ADR 0007, KO-023). Thin
 * wrappers over `Intl`, with no dependency: the same code formats in the browser, the API, the worker and emails. Every
 * `Intl` object is built once per locale, time zone and options, then reused.
 *
 * This is the only place where Koklo turns an instant into words. Modules use `ctx.format` on the server and
 * `useFormat()` (or `<DateTime>`, `<RelativeTime>`, `<Money>`, `<Duration>`) from `@koklo/ui` on the screen; the lint
 * forbids `toLocaleString()`, local `Date` getters and `Date` calendar arithmetic everywhere else.
 */

/** An instant: a `Date`, an ISO 8601 string with its offset (`2026-03-03T13:00:00Z`), or epoch milliseconds. */
export type InstantInput = Date | string | number;

/** A calendar date without time or time zone, as stored in a `date` column: `2026-02-17`. */
export type CalendarDate = string;

/** An amount of money: an integer in the currency's minor units (cents) and its ISO 4217 code (ADR 0007). */
export interface Money {
  readonly amount: number;
  readonly currency: string;
}

export type DateStyle = "short" | "medium" | "long" | "full";

export interface DurationOptions {
  /** `long`: "1 hour, 30 minutes"; `short`: "1 hr, 30 min"; `narrow`: "1h 30m". Defaults to `long`. */
  readonly style?: "long" | "short" | "narrow";
}

export interface RelativeTimeOptions {
  /** The reference instant; now by default. */
  readonly now?: InstantInput;
  /** `long`: "il y a 5 minutes"; `short`: "il y a 5 min". Defaults to `long`. */
  readonly style?: Intl.RelativeTimeFormatStyle;
}

/** The formats of one reader: `ctx.format` on the server, `useFormat()` on the screen. */
export interface Formatter {
  /** BCP 47, e.g. `fr-FR`. */
  readonly locale: string;
  /** IANA, e.g. `Europe/Paris`. */
  readonly timeZone: string;
  /** Date and time of an instant in the reader's zone: "3 mars 2026 à 14:00", "Mar 3, 2026, 8:00 AM". */
  dateTime(value: InstantInput, options?: Intl.DateTimeFormatOptions): string;
  /** The day of an instant in the reader's zone: "3 mars 2026", "Mar 3, 2026". */
  date(value: InstantInput, options?: Intl.DateTimeFormatOptions): string;
  /** The time of an instant in the reader's zone: "14:00", "8:00 AM". */
  time(value: InstantInput, options?: Intl.DateTimeFormatOptions): string;
  /**
   * A calendar date (`2026-02-17`, a deadline or a sprint day): the same day for every reader, whatever their time
   * zone: "17 février 2026", "Feb 17, 2026".
   */
  calendarDate(value: CalendarDate, options?: Intl.DateTimeFormatOptions): string;
  /** The calendar date an instant falls on in the reader's zone, as `YYYY-MM-DD`. */
  calendarDateOf(value: InstantInput): CalendarDate;
  /** How long ago or how soon: "il y a 5 minutes", "in 2 days", "hier". */
  relative(value: InstantInput, options?: RelativeTimeOptions): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** A ratio as a percentage: `0.25` gives "25 %" in French, "25%" in English. */
  percent(ratio: number, options?: Intl.NumberFormatOptions): string;
  /** An amount in minor units: `{ amount: 123450, currency: "EUR" }` gives "1 234,50 €". */
  money(value: Money, options?: Intl.NumberFormatOptions): string;
  /** A measure with a unit (`kilometer`, `megabyte`, `hour`…): "12 km". */
  unit(value: number, unit: string, options?: Intl.NumberFormatOptions): string;
  /** A duration in seconds: "1 heure et 30 minutes", "1 hr, 30 min". */
  duration(seconds: number, options?: DurationOptions): string;
  /** "Awa, Moussa et Léa", "Awa, Moussa, or Léa". */
  list(items: readonly string[], options?: Intl.ListFormatOptions): string;
}

const cache = new Map<string, unknown>();

function cached<T>(kind: string, locale: string, options: object, build: () => T): T {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  let value = cache.get(key) as T | undefined;
  if (value === undefined) {
    value = build();
    cache.set(key, value);
  }
  return value;
}

/** A cached `Intl.DateTimeFormat`. */
export function dateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return cached("dt", locale, options, () => new Intl.DateTimeFormat(locale, options));
}

/** A cached `Intl.NumberFormat`. */
export function numberFormat(locale: string, options: Intl.NumberFormatOptions = {}) {
  return cached("nf", locale, options, () => new Intl.NumberFormat(locale, options));
}

/** A cached `Intl.RelativeTimeFormat`. */
export function relativeTimeFormat(locale: string, options: Intl.RelativeTimeFormatOptions = {}) {
  return cached("rt", locale, options, () => new Intl.RelativeTimeFormat(locale, options));
}

/** A cached `Intl.ListFormat`. */
export function listFormat(locale: string, options: Intl.ListFormatOptions = {}) {
  return cached("lf", locale, options, () => new Intl.ListFormat(locale, options));
}

/**
 * Koklo's house style for "a date" and "a date and a time", per language. `Intl`'s styles do not read the same way in
 * every language: French UIs write the month in full with "à" before the time ("3 mars 2026 à 14:00", CLDR `long`),
 * English ones abbreviate it ("Mar 3, 2026, 8:00 AM", CLDR `medium`).
 */
const DATE_STYLES: Readonly<Record<string, DateStyle>> = { fr: "long" };
const DEFAULT_DATE_STYLE: DateStyle = "medium";

export function dateStyleOf(locale: string): DateStyle {
  const language = locale.split("-")[0]?.toLowerCase() ?? "";
  return DATE_STYLES[language] ?? DEFAULT_DATE_STYLE;
}

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Throws on anything but a valid `YYYY-MM-DD`. */
function parseCalendarDate(value: CalendarDate): Date {
  const match = CALENDAR_DATE.exec(value);
  const date = new Date(`${value}T00:00:00Z`);
  if (!match || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`Not a calendar date (YYYY-MM-DD): ${value}`);
  }
  return date;
}

function toDate(value: InstantInput): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Not an instant: ${String(value)}`);
  return date;
}

/** Days from one calendar date to another: `daysBetween("2026-02-17", "2026-02-20")` is 3. */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return Math.round((parseCalendarDate(to).getTime() - parseCalendarDate(from).getTime()) / DAY);
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The unit "il y a 5 minutes" is said in, from the gap in milliseconds. */
function relativeUnit(gap: number): [number, Intl.RelativeTimeFormatUnit] {
  const size = Math.abs(gap);
  if (size < MINUTE) return [Math.round(gap / SECOND), "second"];
  if (size < HOUR) return [Math.round(gap / MINUTE), "minute"];
  if (size < DAY) return [Math.round(gap / HOUR), "hour"];
  if (size < 7 * DAY) return [Math.round(gap / DAY), "day"];
  if (size < 30 * DAY) return [Math.round(gap / (7 * DAY)), "week"];
  if (size < 365 * DAY) return [Math.round(gap / (30 * DAY)), "month"];
  return [Math.round(gap / (365 * DAY)), "year"];
}

/** Digits after the decimal point in a currency (ISO 4217): 2 for EUR, 0 for XOF and JPY, 3 for KWD. */
export function currencyDigits(currency: string): number {
  return (
    numberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
  );
}

function durationParts(seconds: number): [number, string][] {
  const total = Math.round(Math.abs(seconds));
  const parts: [number, string][] = [
    [Math.floor(total / 3600), "hour"],
    [Math.floor((total % 3600) / 60), "minute"],
    [total % 60, "second"],
  ];
  const shown = parts.filter(([value]) => value > 0);
  return shown.length > 0 ? shown : [[0, "second"]];
}

function buildFormatter(locale: string, timeZone: string): Formatter {
  const style = dateStyleOf(locale);
  const zoned = (options: Intl.DateTimeFormatOptions) =>
    dateTimeFormat(locale, { ...options, timeZone });
  const isoDay = dateTimeFormat("en-CA-u-ca-iso8601-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return Object.freeze({
    locale,
    timeZone,
    dateTime: (value, options) =>
      zoned(options ?? { dateStyle: style, timeStyle: "short" }).format(toDate(value)),
    date: (value, options) => zoned(options ?? { dateStyle: style }).format(toDate(value)),
    time: (value, options) => zoned(options ?? { timeStyle: "short" }).format(toDate(value)),
    calendarDate: (value, options) =>
      dateTimeFormat(locale, { ...(options ?? { dateStyle: style }), timeZone: "UTC" }).format(
        parseCalendarDate(value),
      ),
    calendarDateOf: (value) => {
      const parts = isoDay.formatToParts(toDate(value));
      const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
      return `${part("year")}-${part("month")}-${part("day")}`;
    },
    relative: (value, options = {}) => {
      const now = options.now === undefined ? Date.now() : toDate(options.now).getTime();
      const [amount, unit] = relativeUnit(toDate(value).getTime() - now);
      const format = relativeTimeFormat(locale, {
        numeric: "auto",
        style: options.style ?? "long",
      });
      return format.format(amount, unit);
    },
    number: (value, options) => numberFormat(locale, options).format(value),
    percent: (ratio, options) =>
      numberFormat(locale, { style: "percent", ...options }).format(ratio),
    money: ({ amount, currency }, options) =>
      numberFormat(locale, { style: "currency", currency, ...options }).format(
        amount / 10 ** currencyDigits(currency),
      ),
    unit: (value, unit, options) =>
      numberFormat(locale, { style: "unit", unit, ...options }).format(value),
    duration: (seconds, options = {}) => {
      const unitDisplay = options.style ?? "long";
      const parts = durationParts(seconds).map(([value, unit]) =>
        numberFormat(locale, { style: "unit", unit, unitDisplay }).format(value),
      );
      return listFormat(locale, { type: "unit", style: unitDisplay }).format(parts);
    },
    list: (items, options) => listFormat(locale, { type: "conjunction", ...options }).format(items),
  } satisfies Formatter);
}

/**
 * The formats of a reader, built once per locale and time zone. `ctx.format` is `createFormatter(ctx.locale,
 * ctx.timeZone)`; the screen gets the same from `useFormat()`.
 */
export function createFormatter(locale: string, timeZone: string): Formatter {
  return cached("formatter", locale, { timeZone }, () => buildFormatter(locale, timeZone));
}
