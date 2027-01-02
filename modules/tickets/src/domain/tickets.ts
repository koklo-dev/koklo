/**
 * Pure rules of the Tickets app (sprint 9, KO-901): a ticket's four states, its number, the version the app follows and
 * what each sprint counts. The operations give the facts, the window gives the words.
 */

/** A ticket's four states, in the board's order (`À faire`, `En cours`, `À relire`, `Terminé`). Blocked is a flag. */
export const TICKET_STATES = ["to_do", "in_progress", "in_review", "done"] as const;
export type TicketState = (typeof TICKET_STATES)[number];

/**
 * An acceptance defect's kinds (sprint 10, KO-1007): `blocking` (a criterion of the signed version fails: the report
 * waits for it) or `minor` (a flaw that blocks nothing). A ticket of the breakdown has none.
 */
export const DEFECT_KINDS = ["blocking", "minor"] as const;
export type DefectKind = (typeof DEFECT_KINDS)[number];

/** The number of a project's first ticket, as the boards draw it (`TK-101`). */
export const FIRST_TICKET_NUMBER = 101;

/** `TK-110`. */
export const ticketKey = (number: number): string => `TK-${number}`;

/** A version's states (ADR 0003), as `versions.list` names them. */
export type VersionState =
  | "ideas"
  | "framing"
  | "with_client"
  | "changes_requested"
  | "validated"
  | "construction"
  | "acceptance"
  | "delivered";

/** The states of a version the client signed: what the team breaks down into tickets (ADR 0003). */
const SIGNED: ReadonlySet<string> = new Set([
  "validated",
  "construction",
  "acceptance",
  "delivered",
]);
export const isSigned = (state: string): boolean => SIGNED.has(state);

/** A version as `versions.list` gives it, as far as the app reads it. */
export interface VersionFact {
  /** `0.1.0`. */
  readonly number: string;
  readonly state: string;
}

/** `0.10.0` after `0.9.0`: version numbers compared as numbers. */
export function compareNumbers(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The signed version the app follows: the one the person's desktop follows (the project's badge) when it is signed;
 * else the signed version being built, the lowest signed one not delivered yet (once Marie signed v0.1.0 the desktop
 * follows v0.2.0, in framing, while the team builds v0.1.0); else the last one delivered. Null before any signature.
 */
export function followedVersion<Version extends VersionFact>(
  versions: readonly Version[],
  asked: string | undefined,
): Version | null {
  const signed = versions
    .filter((version) => isSigned(version.state))
    .sort((a, b) => compareNumbers(a.number, b.number));
  const named = asked ? signed.find((version) => version.number === asked) : undefined;
  if (named) return named;
  return signed.find((version) => version.state !== "delivered") ?? signed.at(-1) ?? null;
}

/** A sprint, as `tickets_sprints` holds it. */
export interface SprintFact {
  readonly number: number;
  readonly startsOn: string;
  readonly endsOn: string;
}

/** A ticket, as far as the counts read it. */
export interface TicketFact {
  readonly sprint: number;
  readonly state: string;
}

export interface SprintCount extends SprintFact {
  /** Its tickets. */
  readonly total: number;
  /** Its tickets done (`7 sur 7`). */
  readonly done: number;
}

/** Each sprint in order with its tickets and those done; a sprint with no ticket counts none. */
export function sprintCounts(
  sprints: readonly SprintFact[],
  tickets: readonly TicketFact[],
): SprintCount[] {
  return [...sprints]
    .sort((a, b) => a.number - b.number)
    .map((sprint) => {
      const own = tickets.filter((ticket) => ticket.sprint === sprint.number);
      return {
        number: sprint.number,
        startsOn: sprint.startsOn,
        endsOn: sprint.endsOn,
        total: own.length,
        done: own.filter((ticket) => ticket.state === "done").length,
      };
    });
}
