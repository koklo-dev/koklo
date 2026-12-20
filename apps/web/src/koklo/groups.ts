import type { KokloConversation } from "@koklo/contract";

export type ConversationGroupKey = "today" | "yesterday" | "week" | "earlier";

export interface ConversationGroup {
  readonly key: ConversationGroupKey;
  readonly conversations: readonly KokloConversation[];
}

/** The calendar day of a moment in a time zone, as `YYYY-MM-DD`: the day a person would say it was. */
function dayOf(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
}

const DAY_MS = 86_400_000;

/** Whole calendar days between two `YYYY-MM-DD` days. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * The conversation list's groups (FinKokloPleinEcran): today, yesterday, the last week, then what is older. Each
 * group keeps the order it was given (most recent first); an empty group is left out.
 */
export function groupConversations(
  conversations: readonly KokloConversation[],
  now: Date,
  timeZone: string,
): ConversationGroup[] {
  const today = dayOf(now, timeZone);
  const groups: Record<ConversationGroupKey, KokloConversation[]> = {
    today: [],
    yesterday: [],
    week: [],
    earlier: [],
  };
  for (const conversation of conversations) {
    const age = daysBetween(dayOf(new Date(conversation.updatedAt), timeZone), today);
    const key: ConversationGroupKey =
      age <= 0 ? "today" : age === 1 ? "yesterday" : age < 7 ? "week" : "earlier";
    groups[key].push(conversation);
  }
  return (["today", "yesterday", "week", "earlier"] as const)
    .filter((key) => groups[key].length > 0)
    .map((key) => ({ key, conversations: groups[key] }));
}

/** Stable React keys for a list of strings that may repeat: the text plus its occurrence number. */
export function keysOf(texts: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return texts.map((text) => {
    const n = (seen.get(text) ?? 0) + 1;
    seen.set(text, n);
    return `${text}#${n}`;
  });
}
