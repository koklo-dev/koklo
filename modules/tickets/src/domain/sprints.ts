/**
 * Pure rules of the Sprints page (sprint 9, KO-903): a sprint's state, the tickets that wait for a person and why, most
 * urgent first, and the tickets a search finds. The operations give the facts, the window gives the words.
 */
import { ticketKey } from "./tickets.ts";

/** A sprint's state on the page: `Terminé`, `En cours`, `À venir`. */
export const SPRINT_STATES = ["done", "in_progress", "upcoming"] as const;
export type SprintState = (typeof SPRINT_STATES)[number];

/**
 * Done once every one of its tickets is done; upcoming before its first day; else in progress (also past its last day
 * while tickets remain: a late sprint is still being built). `today` is a calendar date (`2027-02-19`).
 */
export function sprintState(
  sprint: { readonly startsOn: string; readonly total: number; readonly done: number },
  today: string,
): SprintState {
  if (sprint.total > 0 && sprint.done === sprint.total) return "done";
  return today < sprint.startsOn ? "upcoming" : "in_progress";
}

/**
 * Why a ticket waits for a person, the most urgent first: a blocking acceptance defect (KO-1007: the acceptance report
 * waits for its fix), its pull request waits for a human review (someone reads it
 * and the ticket is done), it is blocked (its reason, red), its built screen drifts from the validated one (the largest
 * drift in pixels, orange).
 */
export type WaitingReason =
  | { readonly kind: "defect" }
  | { readonly kind: "review" }
  | { readonly kind: "blocked"; readonly reason: string }
  | { readonly kind: "drift"; readonly pixels: number };

const URGENCY: Readonly<Record<WaitingReason["kind"], number>> = {
  defect: 0,
  review: 1,
  blocked: 2,
  drift: 3,
};

/**
 * A ticket as far as the page reads it. `review` and `drift` come from its pull request and its screen checks (KO-907,
 * KO-908): absent, they say nothing waits on them.
 */
export interface WaitingFact {
  readonly number: number;
  readonly title: string;
  readonly state: string;
  readonly assigneeId: string | null;
  readonly blockedReason: string | null;
  /** Its open pull request waits for a human review. */
  readonly review?: boolean;
  /** The largest drift of its last failed screen check, in pixels; null or absent when none failed. */
  readonly drift?: number | null;
  /** Its acceptance defect's kind (KO-1007); absent or null for a ticket of the breakdown. */
  readonly defect?: string | null;
}

export interface Waiting {
  readonly key: string;
  readonly number: number;
  readonly title: string;
  readonly assigneeId: string | null;
  readonly reason: WaitingReason;
}

/** The most urgent reason a ticket waits, or null: a done ticket never waits. */
export function reasonOf(ticket: WaitingFact): WaitingReason | null {
  if (ticket.state === "done") return null;
  if (ticket.defect === "blocking") return { kind: "defect" };
  if (ticket.review) return { kind: "review" };
  const blocked = ticket.blockedReason?.trim();
  if (blocked) return { kind: "blocked", reason: blocked };
  if (typeof ticket.drift === "number" && ticket.drift > 0) {
    return { kind: "drift", pixels: Math.round(ticket.drift) };
  }
  return null;
}

/** The tickets that wait for a person, one row each with its most urgent reason, most urgent first, then by number. */
export function waitingTickets(tickets: readonly WaitingFact[]): Waiting[] {
  return tickets
    .flatMap((ticket) => {
      const reason = reasonOf(ticket);
      return reason
        ? [
            {
              key: ticketKey(ticket.number),
              number: ticket.number,
              title: ticket.title,
              assigneeId: ticket.assigneeId,
              reason,
            },
          ]
        : [];
    })
    .sort((a, b) => URGENCY[a.reason.kind] - URGENCY[b.reason.kind] || a.number - b.number);
}

/** Lower case, without accents or extra spaces: `Créneau` and `creneau` are found alike. */
export function normalized(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The tickets whose number (`TK-110`, `tk-11`, `110`) or title holds what was typed, by number. Nothing is found for
 * an empty search.
 */
export function searchTickets<Ticket extends { readonly number: number; readonly title: string }>(
  tickets: readonly Ticket[],
  query: string,
): Ticket[] {
  const wanted = normalized(query);
  if (!wanted) return [];
  return tickets
    .filter(
      (ticket) =>
        normalized(ticketKey(ticket.number)).includes(wanted) ||
        normalized(ticket.title).includes(wanted),
    )
    .sort((a, b) => a.number - b.number);
}
