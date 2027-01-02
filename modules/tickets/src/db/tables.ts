import { date, defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
import { TICKET_STATES } from "../domain/tickets.ts";

/**
 * A ticket Koklo proposes in a breakdown (KO-902), in the order the journeys give: its title, the validated screen it
 * builds (null for a feature served by no screen), the features whose criteria it serves and the sprint it falls in.
 */
export interface ProposedTicket {
  readonly title: string;
  readonly screen: string | null;
  /** The screen's title when the breakdown was made (`Prestations`); null without screen. */
  readonly screenTitle?: string | null;
  readonly features: readonly string[];
  readonly sprint: number;
}

/**
 * The breakdowns of a signed version (sprint 9 decisions): what Koklo proposed, computed from the signed snapshot and
 * named by the rules or by Koklo's model (`named_by` `rules` | `koklo`), kept once applied (`applied_at`). Filled from
 * KO-902; KO-901 reads whether one waits (`Découpage proposé` and its count).
 */
export const ticketsBreakdowns = defineTable(
  "tickets_breakdowns",
  {
    projectId: uuid(),
    /** The signed version broken down (`0.1.0`). */
    version: text(),
    proposal: json<ProposedTicket[]>(),
    namedBy: text(),
    createdBy: person().optional(),
    appliedAt: timestamp().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "projectId", "version"] }],
    checks: [{ column: "namedBy", oneOf: ["rules", "koklo"] }],
  },
);

/**
 * The one-week sprints of a version (sprint 9 decisions): numbered from 1 in the version, their first and last days as
 * calendar dates in the project's time zone (ADR 0007).
 */
export const ticketsSprints = defineTable(
  "tickets_sprints",
  {
    projectId: uuid(),
    version: text(),
    number: integer(),
    startsOn: date(),
    endsOn: date(),
  },
  {
    indexes: [{ columns: ["organizationId", "projectId", "version", "number"], unique: true }],
  },
);

/**
 * The tickets (sprint 9 decisions): `TK-` + `number`, unique in the project and never reused, the first being 101; the
 * signed version and the sprint they belong to, the screen they build (`S-06`, null for a feature without screen) and
 * the features they carry (`F-016`); their state, one of the board's four columns, and their place in it; blocked when
 * `blocked_reason` is set (a flag, not a state); the person who holds them. Work tracking, never in the spec.
 */
export const ticketsTickets = defineTable(
  "tickets_tickets",
  {
    projectId: uuid(),
    number: integer(),
    title: text(),
    version: text(),
    /** The sprint's number in the version. */
    sprint: integer(),
    screenId: text().optional(),
    featureIds: json<string[]>(),
    state: text().default("to_do"),
    position: integer().default(0),
    blockedReason: text().optional(),
    assigneeId: person().optional(),
    createdBy: person().optional(),
    doneAt: timestamp().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "number"], unique: true },
      { columns: ["organizationId", "projectId", "version", "sprint"] },
    ],
    checks: [{ column: "state", oneOf: TICKET_STATES }],
  },
);
