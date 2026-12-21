import { CLIENT_PAGES } from "./pages.ts";

/** The longest comment or answer, in characters: a few paragraphs, not a document. */
export const MAX_COMMENT_LENGTH = 2000;

/** Comments a person may write on a project in a window of time. */
export interface CommentRate {
  /** At most this many in `shortWindowMinutes`... */
  readonly shortLimit: number;
  readonly shortWindowMinutes: number;
  /** ...and this many in a day. */
  readonly dayLimit: number;
}

/**
 * The throttle of each side (`idea.comment`, `idea.replyComment`). The client's words are rare and tell the whole team;
 * the team answers several threads in a row, so it gets a higher limit of its own.
 */
export const COMMENT_RATE = {
  client: { shortLimit: 5, shortWindowMinutes: 10, dayLimit: 30 },
  team: { shortLimit: 20, shortWindowMinutes: 10, dayLimit: 200 },
} as const satisfies Record<"client" | "team", CommentRate>;

export const COMMENT_SIDES = ["client", "team"] as const;
export type CommentSide = (typeof COMMENT_SIDES)[number];

export const COMMENT_STATUSES = ["open", "answered"] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

/** The pages the client may comment on: those she reads. */
export const COMMENT_PAGES = CLIENT_PAGES;

const UNWANTED =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * What the screen shows of a message: the text as written, with its line breaks. Control characters other than the new
 * line are dropped (a pasted escape sequence is not a message), and so are the invisible direction and zero-width
 * characters (U+200B-U+200F, U+202A-U+202E, U+2066-U+2069) that can reorder or hide what a person reads; the ends are
 * trimmed. Nothing else changes: the text is stored as plain text and shown as plain text, so angle brackets are only
 * characters.
 */
export function cleanCommentBody(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(UNWANTED, "").trim();
}

/** When a person who wrote `times` (newest first) may write again, in seconds; 0 when she may now. */
export function secondsUntilAllowed(times: readonly Date[], now: Date, rate: CommentRate): number {
  const ago = (minutes: number) => now.getTime() - minutes * 60_000;
  const within = (minutes: number) => times.filter((time) => time.getTime() > ago(minutes));
  const wait = (recent: readonly Date[], limit: number, minutes: number) => {
    if (recent.length < limit) return 0;
    // The oldest message that still counts leaves the window first.
    const blocking = recent[limit - 1] as Date;
    return Math.ceil((blocking.getTime() + minutes * 60_000 - now.getTime()) / 1000);
  };
  return Math.max(
    wait(within(rate.shortWindowMinutes), rate.shortLimit, rate.shortWindowMinutes),
    wait(within(24 * 60), rate.dayLimit, 24 * 60),
  );
}

/**
 * The French `d’` before a vowel or a silent h, `de ` before the rest: "L’équipe d’Atelier Lumière", "de Studio Nord".
 * Every h counts as silent: an aspirated h ("Hexagone") would need "de Hexagone", a limit a name list cannot settle.
 */
export const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";
