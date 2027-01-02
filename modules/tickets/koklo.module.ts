import { defineApp, defineModule, z } from "@koklo/kit";
import {
  ticketsBreakdowns,
  ticketsPullRequests,
  ticketsScreenCaptures,
  ticketsScreenChecks,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "./src/db/tables.ts";
import { readAgentActivity } from "./src/operations/agent-activity.ts";
import {
  assignTicket,
  blockTicket,
  moveTicketOperation,
  readSprint,
  unblockTicket,
} from "./src/operations/board.ts";
import { createTickets, proposeBreakdown, readBreakdown } from "./src/operations/breakdown.ts";
import { createDefect, readDefects } from "./src/operations/defects.ts";
import { readOverview } from "./src/operations/overview.ts";
import { readProgress } from "./src/operations/progress.ts";
import { linkPullRequest, readPullRequest, reportTests } from "./src/operations/pull-request.ts";
import { pushScreen, readScreenCheck, requestFix } from "./src/operations/screen.ts";
import {
  endSession,
  readMine,
  readSession,
  reportStep,
  takeTicket,
} from "./src/operations/session.ts";
import { readSprints, searchTicketsOperation } from "./src/operations/sprints.ts";
import { readBrief, readHistory, readTicket } from "./src/operations/ticket.ts";
import { privacy } from "./src/privacy.ts";
import { ticketReserves } from "./src/subscriptions.ts";

export {
  BLOCKED_REASON_MAX,
  changedPlaces,
  columnOf,
  type Destination,
  moveTicket,
  type PlacedTicket,
} from "./src/domain/board.ts";
export {
  breakDown,
  chunkFeatures,
  nameTickets,
  sprintsOf,
} from "./src/domain/breakdown.ts";
export {
  CHECK_IDS,
  CHECK_STATES,
  type CheckId,
  type CheckState,
  checksOf,
  PULL_REQUEST_STATES,
  type PullRequestState,
  placeAfter,
  reportOf,
  reviewCheck,
  SCREEN_CHECK_RUN,
  scenariosCheck,
  tagsOfTest,
  testsCheck,
  ticketOfPullRequest,
  versionCheck,
  withReview,
} from "./src/domain/checks.ts";
export {
  addDays,
  featureReadiness,
  groupReadiness,
  monthPartOf,
  READINESS,
  type Readiness,
  stepsOf,
  TRIAL_DAYS,
} from "./src/domain/progress.ts";
export {
  BOXES_MAX,
  CAPTURE_MAX_BYTES,
  compareScreens,
  DRIFT_KINDS,
  driftOf,
  ELEMENT_ROLES,
  type ElementRole,
  type KeyBox,
  type ScreenComparison,
} from "./src/domain/screen.ts";
export {
  AGENT_CLIENTS,
  type AgentClient,
  clientOfName,
  KNOWN_STEPS,
  knownStepMessage,
  readBriefMessage,
  STEP_WORDS_MAX,
  ticketOfBranch,
} from "./src/domain/session.ts";
export {
  reasonOf,
  SPRINT_STATES,
  type SprintState,
  searchTickets,
  sprintState,
  type WaitingReason,
  waitingTickets,
} from "./src/domain/sprints.ts";
export {
  branchOf,
  criterionTag,
  pullRequestSuffix,
  scenarioTag,
  screenPushCommand,
  slugOf,
  speaksOf,
} from "./src/domain/ticket.ts";
export {
  FIRST_TICKET_NUMBER,
  followedVersion,
  sprintCounts,
  TICKET_STATES,
  type TicketState,
  ticketKey,
} from "./src/domain/tickets.ts";
export { ticketsMessages } from "./src/messages.ts";
export {
  ACTIVITY_KINDS,
  type ActivityKind,
  type AgentActivityRead,
} from "./src/operations/agent-activity.ts";
export type { BoardTicketRead, SprintRead } from "./src/operations/board.ts";
export type { BreakdownRead } from "./src/operations/breakdown.ts";
export type { OverviewRead } from "./src/operations/overview.ts";
export type { ProgressRead } from "./src/operations/progress.ts";
export {
  applyGithubEvent,
  type GithubEvent,
  type PullRequestRead,
  pullRequestUrl,
} from "./src/operations/pull-request.ts";
export type { ScreenCheckRead } from "./src/operations/screen.ts";
export type { SessionRead } from "./src/operations/session.ts";
export type { SearchRead, SprintsRead } from "./src/operations/sprints.ts";
export type { TicketBriefRead, TicketRead } from "./src/operations/ticket.ts";

/** The app's id: the signed version's card in Versions opens it (`Générer les tickets`, KO-901). */
export const TICKETS_APP = "tickets";

/** The app's look: orange, the ticket (the dock's tile, boards FinTickets*). */
export const TICKETS_COLOR = "#e8590c";
export const TICKETS_ICON = "confirmation_number";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/tickets-screen.tsx");
/** Her `Avancement`: one screen for its pages too. */
const clientScreen = () => import("./src/ui/client/progress-screen.tsx");

/** Her `Avancement`'s tile (board FinMarieAvancement): the line of steps, in the Tickets' orange. */
export const PROGRESS_ICON = "timeline";

/**
 * The Tickets module (sprint 9, KO-901): a version Marie signed becomes the team's work in its own app, next to the
 * Versions it comes from. Its window follows the signed version the desktop follows (else the one being built), opens on
 * its sprints once its tickets exist (KO-903), else on the breakdown Koklo proposes (KO-902), and says so before any
 * version is signed. Tickets are work tracking, in the module's tables, never in the spec: a ticket names the spec by its
 * ids (`S-06`, `F-016`) and the signed version. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with
 * `versions` and `design`, which it requires).
 */
export const tickets = defineModule({
  id: "tickets",
  name: "Tickets",
  color: TICKETS_COLOR,
  spaces: ["product", "client"],
  // Read: the agency's roles. Manage (create the tickets, plan and move them): not the Designer, who takes tickets with
  // her agent (the product space's `DESIGNER_NOT_CODE`). Client read (her `Avancement`, KO-912): the client only.
  permissions: ["tickets.read", "tickets.manage", "tickets.clientRead"],
  clientOnly: ["tickets.clientRead"],
  // A ticket is drawn from a signed version (Versions), one per validated screen (the Design).
  requires: ["versions", "design"],
  operations: [
    readOverview,
    proposeBreakdown,
    readBreakdown,
    createTickets,
    readSprints,
    searchTicketsOperation,
    readSprint,
    moveTicketOperation,
    assignTicket,
    blockTicket,
    unblockTicket,
    readTicket,
    readBrief,
    readHistory,
    readMine,
    takeTicket,
    reportStep,
    endSession,
    readSession,
    readPullRequest,
    linkPullRequest,
    reportTests,
    pushScreen,
    readScreenCheck,
    requestFix,
    readAgentActivity,
    readProgress,
    createDefect,
    readDefects,
  ],
  // The client's reserves on the acceptance report become minor defects' tickets (KO-1010).
  subscriptions: [ticketReserves],
  events: {
    // A breakdown was proposed, the version's tickets were created (KO-902), or a ticket was moved, given, flagged or
    // cleared (KO-904), an agent took one or reported a step of its session (KO-906), its pull request or its checks
    // changed (KO-907), a built screen was pushed or its fix asked (KO-908): the open windows read again.
    "tickets.changed": z.object({ version: z.string(), tickets: z.number().int() }),
    // An acceptance defect's ticket entered `Terminé` or left it (KO-1007): the Acceptance module closes its return, or
    // opens it again.
    "tickets.defectChanged": z.object({
      returnId: z.uuid(),
      ticket: z.string(),
      done: z.boolean(),
    }),
  },
  tables: [
    ticketsBreakdowns,
    ticketsSprints,
    ticketsTickets,
    ticketsSessions,
    ticketsSessionSteps,
    ticketsPullRequests,
    ticketsScreenChecks,
    ticketsScreenCaptures,
  ],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  apps: [
    defineApp({
      id: TICKETS_APP,
      title: "tickets.app.title",
      subtitle: "tickets.app.subtitle",
      icon: TICKETS_ICON,
      color: TICKETS_COLOR,
      permission: "tickets.read",
      // `/` opens the sprints once the version has tickets, else the breakdown; each has its own address.
      routes: [
        { path: "/", load: screen },
        { path: "/sprints", load: screen },
        { path: "/breakdown", load: screen },
        // The team's agents (KO-910).
        { path: "/agents", load: screen },
        // A sprint's board, in columns or as a list (KO-904).
        { path: "/sprint/$sprint", load: screen },
        // A ticket's page: what it asks, its session, its pull request, its history (KO-905).
        { path: "/ticket/$ticket", load: screen },
        // The built screen beside or over the validated one (KO-908).
        { path: "/ticket/$ticket/compare", load: screen },
      ],
      start: "/",
      // The version, its sprints and the team's agents are content the screen gives.
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // The project's journey, after Versions (the dock of boards FinTickets*).
      desktop: { page: "journey", order: 5 },
      // Her `Avancement` (KO-912, boards FinMarieAvancement*): the construction of the version she signed, feature by
      // feature, never a ticket, a person or an agent. Its tile waits on the coming-up screen until the project is
      // built (the version broken down into tickets marks it `construction`, KO-902).
      client: {
        title: "tickets.client.title",
        subtitle: "tickets.client.subtitle",
        icon: PROGRESS_ICON,
        color: TICKETS_COLOR,
        permission: "tickets.clientRead",
        order: 20,
        stage: "construction",
        waiting: {
          purpose: "tickets.client.purpose",
          need: "tickets.client.need",
          stage: "tickets.client.stage",
        },
        routes: [
          { path: "/", load: clientScreen },
          { path: "/group/$group", load: clientScreen },
          { path: "/group/$group/$feature", load: clientScreen },
        ],
        sidebar: [
          { id: "overview", label: "tickets.client.overview", icon: "trending_up", route: "/" },
        ],
        // The groups of her site and their features ready come from the screen.
        dynamicSidebar: true,
      },
    }),
  ],
});
