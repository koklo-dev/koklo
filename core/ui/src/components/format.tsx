import {
  createFormatter,
  type Formatter,
  type InstantInput,
  type Money as MoneyValue,
} from "@koklo/kit/format";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

/**
 * Dates, numbers and amounts on the screen, in the reader's locale and time zone (ADR 0007, KO-023): the same
 * formatters as `ctx.format` on the server (`@koklo/kit/format`). The host (the web app, the shell) sets the reader
 * once with `FormatProvider`; components read it with `useFormat()`.
 */
const FormatContext = createContext<Formatter>(createFormatter("en", "UTC"));

export interface FormatProviderProps {
  /** BCP 47, e.g. `fr-FR`. */
  locale: string;
  /** IANA, e.g. `Europe/Paris`. */
  timeZone: string;
  children?: ReactNode;
}

export function FormatProvider({ locale, timeZone, children }: FormatProviderProps) {
  const format = useMemo(() => createFormatter(locale, timeZone), [locale, timeZone]);
  return <FormatContext.Provider value={format}>{children}</FormatContext.Provider>;
}

/** The reader's formats; `en` and `UTC` outside a `FormatProvider`. */
export function useFormat(): Formatter {
  return useContext(FormatContext);
}

const isoOf = (value: InstantInput) => new Date(value).toISOString();

export interface DateTimeProps {
  value: InstantInput;
  /** What to show: the date and the time (default), the date alone, or the time alone. */
  part?: "dateTime" | "date" | "time";
  options?: Intl.DateTimeFormatOptions;
}

/** An instant in the reader's zone: "3 mars 2026 à 14:00", "Mar 3, 2026, 8:00 AM". */
export function DateTime({ value, part = "dateTime", options }: DateTimeProps) {
  const format = useFormat();
  return <time dateTime={isoOf(value)}>{format[part](value, options)}</time>;
}

/** Now, refreshed every `everyMs` so "il y a 5 minutes" does not freeze. */
function useNow(everyMs: number, fixed?: InstantInput): InstantInput {
  const [now, setNow] = useState<InstantInput>(() => fixed ?? Date.now());
  useEffect(() => {
    if (fixed !== undefined) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs, fixed]);
  return fixed ?? now;
}

export interface RelativeTimeProps {
  value: InstantInput;
  /** The reference instant; now by default, refreshed every minute. */
  now?: InstantInput;
  style?: Intl.RelativeTimeFormatStyle;
}

/** "il y a 5 minutes", with the exact date and time in its tooltip. */
export function RelativeTime({ value, now, style }: RelativeTimeProps) {
  const format = useFormat();
  const current = useNow(60_000, now);
  return (
    <time dateTime={isoOf(value)} title={format.dateTime(value)}>
      {format.relative(value, style ? { now: current, style } : { now: current })}
    </time>
  );
}

export interface MoneyProps {
  /** Minor units and ISO 4217 code: `{ amount: 123450, currency: "EUR" }`. */
  value: MoneyValue;
  options?: Intl.NumberFormatOptions;
}

/** "1 234,50 €", "€1,234.50". */
export function Money({ value, options }: MoneyProps) {
  const format = useFormat();
  return <span className="ko-money">{format.money(value, options)}</span>;
}

/** An ISO 8601 duration for `<time datetime>`: 5400 seconds is `PT1H30M`. */
export function isoDuration(seconds: number): string {
  const total = Math.round(Math.abs(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const parts = `${hours ? `${hours}H` : ""}${minutes ? `${minutes}M` : ""}${rest ? `${rest}S` : ""}`;
  return `PT${parts || "0S"}`;
}

export interface DurationProps {
  seconds: number;
  style?: "long" | "short" | "narrow";
}

/** "1 heure et 30 minutes", "1 hr, 30 min". */
export function Duration({ seconds, style }: DurationProps) {
  const format = useFormat();
  return (
    <time dateTime={isoDuration(seconds)}>
      {format.duration(seconds, style ? { style } : undefined)}
    </time>
  );
}
