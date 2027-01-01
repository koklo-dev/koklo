import type { bindMessages, Formatter, ReviewableDeliverable } from "@koklo/kit";
import type { reviewMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof reviewMessages>>;

/** A deliverable's name, in the reader's language. */
export const nameOf = (m: Messages, id: ReviewableDeliverable): string =>
  m[`review.deliverable.${id}`]();

/**
 * A proposal's number as the team reads it: `F-016`, or an engine deliverable's item key without its section
 * (`tables.rendez_vous` reads `rendez_vous`, KO-1306).
 */
export const shownId = (id: string): string => {
  const dot = id.indexOf(".");
  return dot > 0 ? id.slice(dot + 1) : id;
};

export const paginationLabels = (m: Messages, navigation: string) => ({
  navigation,
  previous: m["review.page.previous"](),
  next: m["review.page.next"](),
  page: (page: number) => m["review.page.page"]({ page }),
});

type Part = "morning" | "afternoon" | "evening" | "yesterday" | "other";

const dayOf = (date: string) =>
  Date.UTC(...(date.split("-").map(Number) as [number, number, number]));
const DAY_MS = 86_400_000;

/**
 * When Koklo proposed, as the line under the title says it: "ce matin", "cet après-midi", "ce soir" on the same day,
 * "hier", else the date; the day and the hour are the reader's.
 */
export function proposedWhen(
  iso: string,
  format: Formatter,
  now: Date = new Date(),
): { when: Part; date: string } {
  const days = Math.round(
    (dayOf(format.calendarDateOf(now)) - dayOf(format.calendarDateOf(iso))) / DAY_MS,
  );
  const date = format.date(iso, { day: "numeric", month: "short" });
  if (days === 1) return { when: "yesterday", date };
  if (days !== 0) return { when: "other", date };
  const hour = Number(format.time(iso, { hour: "numeric", hourCycle: "h23" }).replace(/\D/g, ""));
  return { when: hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening", date };
}

/** The lead under a deliverable's title: how much is reviewed, and when Koklo proposed. */
export function leadOf(
  m: Messages,
  counts: { readonly toReview: number; readonly reviewed: number; readonly total: number },
  proposedAt: string | null,
  format: Formatter,
): string {
  const done = counts.total > 0 && counts.toReview === 0;
  const reviewed = { reviewed: counts.reviewed, total: counts.total };
  const first = done ? m["review.page.allReviewed"](reviewed) : m["review.page.counts"](reviewed);
  return proposedAt
    ? `${first} · ${m["review.page.proposedAt"](proposedWhen(proposedAt, format))}`
    : first;
}
