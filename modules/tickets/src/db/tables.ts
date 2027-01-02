import {
  boolean,
  date,
  defineTable,
  integer,
  json,
  person,
  type TableRef,
  text,
  timestamp,
  uuid,
} from "@koklo/kit";
import { type Checks, PULL_REQUEST_STATES, type PullRequestFacts } from "../domain/checks.ts";
import { type ElementDrift, type KeyBox, type MissingElement, SUPPORTS } from "../domain/screen.ts";
import { SESSION_STATES, STEP_SOURCES } from "../domain/session.ts";
import { DEFECT_KINDS, TICKET_STATES } from "../domain/tickets.ts";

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
    /**
     * An acceptance defect (sprint 10, KO-1007): `blocking` (a criterion of the signed version fails) or `minor`, and
     * the acceptance return it fixes; both null for a ticket of the breakdown.
     */
    defect: text().optional(),
    returnId: uuid().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "number"], unique: true },
      { columns: ["organizationId", "projectId", "version", "sprint"] },
      { columns: ["organizationId", "projectId", "returnId"] },
    ],
    checks: [
      { column: "state", oneOf: TICKET_STATES },
      { column: "defect", oneOf: DEFECT_KINDS },
    ],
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

/**
 * A ticket's pull request (KO-907), found by its head branch (`tk-110-…`) or its title (`(TK-110)`) through GitHub's
 * webhooks, or reported by the agent (`tickets.linkPullRequest`): its repository (`acme/portail`) and number, title,
 * head branch and commit, base, state (`open`, `merged` on GitHub by a person, `closed`), who opened it (an agent token
 * and its person, a person, or a GitHub login), and its five checks, recomputed from the facts on each event. Koklo never
 * merges it.
 */
export const ticketsPullRequests = defineTable(
  "tickets_pull_requests",
  {
    projectId: uuid(),
    ticketId: uuid(),
    repository: text(),
    number: integer(),
    title: text(),
    headBranch: text(),
    base: text(),
    headSha: text().optional(),
    state: text().default("open"),
    /** The agent token that opened it, when an agent did (its session's, or the caller's). */
    agentTokenId: text().optional(),
    /** The person who opened it, or whose agent did; null when only GitHub's login is known. */
    personId: person().optional(),
    /** The GitHub login that opened it, as the webhook says. */
    login: text().optional(),
    openedAt: timestamp(),
    mergedAt: timestamp().optional(),
    checks: json<Checks>(),
    facts: json<PullRequestFacts>(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "repository", "number"], unique: true },
      { columns: ["organizationId", "ticketId"] },
    ],
    checks: [{ column: "state", oneOf: PULL_REQUEST_STATES }],
  },
);

/**
 * A built screen pushed for a ticket (KO-908), one row per support: the pull request and head commit it was pushed for
 * (null before the pull request exists), the screen and the mockup's revision it is compared with, the support's
 * size, both pages' boxes by `data-k`, the drifts above the limit (largest first), the keys missing, the largest drift,
 * the limit and whether it passed; who pushed it (a person, or her agent's token) and when; the fix asked of the agent
 * (`Demander la correction à l’agent`), when and by whom. Its capture lives in `tickets_screen_captures`, read only by
 * the comparison page.
 */
export const ticketsScreenChecks = defineTable(
  "tickets_screen_checks",
  {
    projectId: uuid(),
    ticketId: uuid(),
    pullRequestId: uuid().optional(),
    headSha: text().optional(),
    screenId: text(),
    mockupRevision: integer().optional(),
    support: text(),
    width: integer(),
    height: integer(),
    mockupBoxes: json<KeyBox[]>(),
    builtBoxes: json<KeyBox[]>(),
    drifts: json<ElementDrift[]>(),
    missing: json<MissingElement[]>(),
    drift: integer(),
    limit: integer(),
    passed: boolean(),
    agentTokenId: text().optional(),
    pushedBy: person().optional(),
    pushedAt: timestamp(),
    fixRequestedAt: timestamp().optional(),
    fixRequestedBy: person().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "ticketId", "pushedAt"] },
      { columns: ["organizationId", "projectId", "pushedAt"] },
    ],
    checks: [{ column: "support", oneOf: SUPPORTS }],
  },
);

/** The built page's capture of a screen check (PNG in base64, 2 MB at most), apart so lists never read it. */
export const ticketsScreenCaptures = defineTable(
  "tickets_screen_captures",
  {
    checkId: uuid().references((): TableRef => ticketsScreenChecks, { onDelete: "cascade" }),
    png: text(),
  },
  { indexes: [{ columns: ["organizationId", "checkId"], unique: true }] },
);
