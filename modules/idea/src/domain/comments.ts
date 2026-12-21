import { CLIENT_PAGES } from "./pages.ts";

/** The longest comment or answer, in characters: a few paragraphs, not a document. */
export const MAX_COMMENT_LENGTH = 2000;

/** Comments a person may write on a project in a window of time (`idea.comment`, `idea.replyComment`). */
export const COMMENT_RATE = {
  /** At most this many in `shortWindowMinutes`... */
  shortLimit: 5,
  shortWindowMinutes: 10,
  /** ...and this many in a day. */
  dayLimit: 30,
} as const;

export const COMMENT_SIDES = ["client", "team"] as const;
export type CommentSide = (typeof COMMENT_SIDES)[number];

export const COMMENT_STATUSES = ["open", "answered"] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

/** The pages the client may comment on: those she reads. */
export const COMMENT_PAGES = CLIENT_PAGES;

/**
 * What the screen shows of a message: the text as written, with its line breaks. Control characters other than the new
 * line are dropped (a pasted escape sequence is not a message) and the ends are trimmed. Nothing else changes: the
 * text is stored as plain text and shown as plain text, so angle brackets are only characters.
 */
export function cleanCommentBody(raw: string): string {
  return (
    raw
      .replace(/\r\n?/g, "\n")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
      .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/g, "")
      .trim()
  );
}

/** When a person who wrote `times` (newest first) may write again, in seconds; 0 when she may now. */
export function secondsUntilAllowed(times: readonly Date[], now: Date): number {
  const ago = (minutes: number) => now.getTime() - minutes * 60_000;
  const within = (minutes: number) => times.filter((time) => time.getTime() > ago(minutes));
  const wait = (recent: readonly Date[], limit: number, minutes: number) => {
    if (recent.length < limit) return 0;
    // The oldest message that still counts leaves the window first.
    const blocking = recent[limit - 1] as Date;
    return Math.ceil((blocking.getTime() + minutes * 60_000 - now.getTime()) / 1000);
  };
  return Math.max(
    wait(
      within(COMMENT_RATE.shortWindowMinutes),
      COMMENT_RATE.shortLimit,
      COMMENT_RATE.shortWindowMinutes,
    ),
    wait(within(24 * 60), COMMENT_RATE.dayLimit, 24 * 60),
  );
}

/** The French `d’` before a vowel or a silent h, `de ` before the rest: "L’équipe d’Atelier Lumière", "de Studio Nord". */
export const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";
