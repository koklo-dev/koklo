import { daysBetween, type Formatter, relativeTimeFormat } from "@koklo/kit/format";

/**
 * Up to two initials, as on the boards' avatar: "Awa Diallo" → "AD", "josias-koffi" → "JK". Any run of characters
 * that are neither letters nor digits separates words; one word gives its first letter.
 */
export function initialsOf(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words.slice(0, 1);
  return letters
    .map((word) => Array.from(word ?? "")[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/** Avatar backgrounds (FinActionsRapides): the same name always gets the same one. No purple: it is Koklo's. */
export const AVATAR_TONES = ["amber", "teal", "pink", "blue", "green", "orange"] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];

export function avatarToneOf(name: string): AvatarTone {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? "amber";
}

/**
 * When a notification happened, in the reader's locale and time zone (KO-023): the time today, "yesterday" (the
 * locale's word), then the day and month, with the year only when it is not this year. "Today" is the reader's day,
 * not the browser's.
 */
export function formatWhen(iso: string, format: Formatter, now: Date = new Date()): string {
  const day = format.calendarDateOf(iso);
  const today = format.calendarDateOf(now);
  const days = daysBetween(day, today);
  if (days <= 0) return format.time(iso);
  if (days === 1) return relativeTimeFormat(format.locale, { numeric: "auto" }).format(-1, "day");
  return format.date(iso, {
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

/** An hour of the day as people say it: "18 h" on the hour, "18:30" otherwise, in the reader's time zone. */
export function formatHour(iso: string, format: Formatter): string {
  const onTheHour = Number(format.time(iso, { minute: "numeric" })) === 0;
  return onTheHour ? format.time(iso, { hour: "numeric" }) : format.time(iso);
}
