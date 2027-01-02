import { date, defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
import { SESSION_STATES, STEP_SOURCES } from "../domain/session.ts";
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

/**
 * An agent's session on a ticket (KO-906): opened when the agent takes it (`tickets.take`) with its personal token,
 * for the token's person, ended when the agent says so (`tickets.endSession`). `client` is the agent's product, read
 * from the token when the session opens (Claude Code, Codex, Cursor, another). A person or the Koklo agent taking a
 * ticket opens none.
 */
export const ticketsSessions = defineTable(
  "tickets_sessions",
  {
    projectId: uuid(),
    ticketId: uuid(),
    /** The personal agent token the agent acts with (`core_agent_tokens`). */
    agentTokenId: text(),
    personId: person(),
    client: text().default("other"),
    startedAt: timestamp(),
    endedAt: timestamp().optional(),
    state: text().default("working"),
  },
  {
    indexes: [
      { columns: ["organizationId", "ticketId", "state"] },
      { columns: ["organizationId", "projectId", "state"] },
    ],
    checks: [{ column: "state", oneOf: SESSION_STATES }],
  },
);

/**
 * A step of a session (KO-906), in order of `at`: a known step as a message key and its parameters, rendered in each
 * reader's language, or the agent's own words (200 characters at most); who added it (`agent`, `github`, `koklo`).
 */
export const ticketsSessionSteps = defineTable(
  "tickets_session_steps",
  {
    sessionId: uuid(),
    at: timestamp(),
    source: text(),
    messageKey: text().optional(),
    params: json<Record<string, string | number>>().optional(),
    words: text().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "sessionId", "at"] }],
    checks: [{ column: "source", oneOf: STEP_SOURCES }],
  },
);
