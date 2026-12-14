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
 * When a notification happened, in the reader's locale: the time today, "yesterday" (the locale's word), then the
 * day and month, with the year only when it is not this year.
 */
export function formatWhen(iso: string, locale: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const dayOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((dayOf(now) - dayOf(date)) / 86_400_000);
  if (days <= 0) {
    return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
  }
  if (days === 1) {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-1, "day");
  }
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(date);
}
