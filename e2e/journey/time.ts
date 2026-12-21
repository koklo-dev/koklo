import type { Language } from "./texts.ts";

/**
 * "Local times" (acceptance criterion of KO-309): what the screens print is checked against the clock read in the
 * browser's own time zone, computed here with `Intl`, never against the machine's.
 */

/** The hour and minute of `date` in `timeZone`, as minutes since midnight. */
export function minutesOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return part("hour") * 60 + part("minute");
}

/** "03:07 p.m.", "3:07 PM" or "15:07" as minutes since midnight. */
export function minutesOfText(text: string): number {
  const match = text.match(/(\d{1,2})[:h](\d{2})\s*(a\.?m\.?|p\.?m\.?)?/i);
  if (!match) throw new Error(`No time in "${text}"`);
  let hour = Number(match[1]);
  const marker = match[3]?.toLowerCase().replace(/\./g, "");
  if (marker === "pm" && hour < 12) hour += 12;
  if (marker === "am" && hour === 12) hour = 0;
  return hour * 60 + Number(match[2]);
}

/** Whether a time printed by a screen is within `slack` minutes of `date` in `timeZone` (midnight wraps). */
export function isLocalTime(text: string, date: Date, timeZone: string, slack = 4): boolean {
  const gap = Math.abs(minutesOfText(text) - minutesOfDay(date, timeZone));
  return Math.min(gap, 1440 - gap) <= slack;
}

/** A pattern for today's date in `timeZone` as a screen writes it ("Dec 21", "December 21" or "21 déc."), whatever the order. */
export function todayPattern(language: Language, timeZone: string, now = new Date()): RegExp {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, day: "numeric" }).format(now);
  const month = new Intl.DateTimeFormat(language === "fr" ? "fr-FR" : "en-US", {
    timeZone,
    month: "short",
  })
    .format(now)
    .replace(/\.$/, "")
    .slice(0, 3);
  return new RegExp(`(?=.*(?<!\\d)${day}(?!\\d))(?=.*${month})`, "i");
}
