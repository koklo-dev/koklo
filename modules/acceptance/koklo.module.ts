import { defineApp, defineModule, z } from "@koklo/kit";
import {
  acceptanceAttachments,
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceReleaseNotes,
  acceptanceReports,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "./src/db/tables.ts";
import { classify, proposeClass } from "./src/operations/classify.ts";
import { readClientNotes } from "./src/operations/client-notes.ts";
import { markWorks, readTrials } from "./src/operations/client-trials.ts";
import { readClientWindow } from "./src/operations/client-window.ts";
import { editNotes, readNotes, writeNotes } from "./src/operations/notes.ts";
import { openCampaign } from "./src/operations/open.ts";
import { readOverview } from "./src/operations/overview.ts";
import { readFeature, readGroup } from "./src/operations/pages.ts";
import { proposeCampaign } from "./src/operations/proposal.ts";
import { readProposal } from "./src/operations/read-proposal.ts";
import { readReport, sendReport, withdrawReport } from "./src/operations/report.ts";
import { recordResult, reportRun } from "./src/operations/results.ts";
import { sendReturn } from "./src/operations/returns.ts";
import { addReturn, readReturn, readReturns } from "./src/operations/returns-list.ts";
import { searchAcceptance } from "./src/operations/search.ts";
import { readClientReport, sign } from "./src/operations/sign.ts";
import { readSigned } from "./src/operations/signed.ts";
import { readTrial } from "./src/operations/trial.ts";
import { addTrial, editTrial, removeTrial } from "./src/operations/trials.ts";
import { privacy } from "./src/privacy.ts";
import { closeFixedReturn } from "./src/subscriptions.ts";

export {
  CAMPAIGN_STATES,
  type CampaignState,
  campaignKey,
  followedVersion,
  groupCounts,
  isBuilt,
  type Landing,
  landingOf,
  PLAYERS,
  type Player,
  REPORT_STATES,
  type ReportState,
} from "./src/domain/campaign.ts";
export {
  ruleTrials,
  scenarioIdOf,
  scenariosOf,
  testEnvironmentOf,
  trialKey,
  trialsOf,
} from "./src/domain/proposal.ts";
export {
  countRun,
  type RunCount,
  scenarioAfterRun,
  tagsOfScenario,
  toReplay,
} from "./src/domain/results.ts";
export {
  isFullSha,
  sameCommit,
  VERSION_CHECK,
  type VersionCheck,
  type VersionCheckFacts,
  versionCheckOn,
} from "./src/domain/version-check.ts";
export { acceptanceMessages } from "./src/messages.ts";
export type { ClientNotesRead } from "./src/operations/client-notes.ts";
export type { TrialsRead } from "./src/operations/client-trials.ts";
export type { ClientWindowRead } from "./src/operations/client-window.ts";
export type { NotesRead } from "./src/operations/notes.ts";
export type { OverviewRead } from "./src/operations/overview.ts";
export type { FeatureRead, GroupRead } from "./src/operations/pages.ts";
export type { ProposalRead } from "./src/operations/read-proposal.ts";
export type { ReportRead } from "./src/operations/report.ts";
export type {
  ClassificationRead,
  ReturnItemRead,
  ReturnRead,
  ReturnsRead,
} from "./src/operations/returns-list.ts";
export { applyPullRequest, type PullRequestEvent } from "./src/operations/version-check.ts";

/** The app's id: the Tickets app and Koklo open it once the version is built. */
export const ACCEPTANCE_APP = "acceptance";

/** The app's look: green, the rocket (the dock of boards FinRecette*). */
export const ACCEPTANCE_COLOR = "#16a34a";
export const ACCEPTANCE_ICON = "rocket_launch";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/acceptance-screen.tsx");
/** Her `Vos essais` (KO-1005): one screen for its overview, a group and a trial. */
const clientScreen = () => import("./src/ui/client/trials-screen.tsx");

/**
 * The Acceptance module (sprint 10, KO-1001): a version that is built is tried before it goes live, in its own app next
 * to the Tickets it comes from. Its window follows the version the desktop follows when it is being built or in
 * acceptance (else the lowest one being built), opens on the campaign once one is open, else on the campaign Koklo
 * proposes (KO-1002), and says why it waits while the version is not built or not signed. Acceptance is work tracking,
 * in the module's tables, never in the spec. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with
 * `versions` and `tickets`, which it requires).
 */
export const acceptance = defineModule({
  id: "acceptance",
  name: "Acceptance",
  color: ACCEPTANCE_COLOR,
  spaces: ["product", "client"],
  // Read and comment (a return found while reviewing): the agency's roles. Manage (open the campaign, record results,
  // classify, edit the notes, send the report): not the Designer (the product space's `DESIGNER_NOT_CODE`). The client's
  // own verbs (her trials and returns, her signature) are hers only.
  permissions: [
    "acceptance.read",
    "acceptance.manage",
    "acceptance.comment",
    "acceptance.clientRead",
    "acceptance.clientTry",
    "acceptance.sign",
  ],
  clientOnly: ["acceptance.clientRead", "acceptance.clientTry", "acceptance.sign"],
  // A campaign tries a signed version (Versions) once its tickets are done (Tickets).
  requires: ["versions", "tickets"],
  operations: [
    readOverview,
    proposeCampaign,
    readProposal,
    openCampaign,
    addTrial,
    editTrial,
    removeTrial,
    reportRun,
    recordResult,
    readGroup,
    readFeature,
    searchAcceptance,
    readTrials,
    markWorks,
    readTrial,
    sendReturn,
    readReturns,
    readReturn,
    addReturn,
    proposeClass,
    classify,
    writeNotes,
    editNotes,
    readNotes,
    readClientNotes,
    readReport,
    sendReport,
    withdrawReport,
    readClientReport,
    sign,
    readClientWindow,
    readSigned,
  ],
  // A defect's ticket done closes its return and sends her trial back to replay (KO-1007).
  subscriptions: [closeFixedReturn],
  events: {
    // Something of the acceptance changed (one event per write, one for a whole CI run): only the Acceptance queries
    // read again (KO-1280).
    "acceptance.changed": z.object({}),
    // The client signed with reserves (KO-1010): the Tickets module makes each one's minor defect ticket, as she may not.
    "acceptance.reservesSigned": z.object({
      projectId: z.uuid(),
      version: z.string(),
      reserves: z.array(z.object({ returnId: z.uuid(), title: z.string() })),
    }),
  },
  tables: [
    acceptanceCampaigns,
    acceptanceProposals,
    acceptanceScenarios,
    acceptanceTrials,
    acceptanceRuns,
    acceptanceReturns,
    acceptanceAttachments,
    acceptanceReleaseNotes,
    acceptanceReports,
  ],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  apps: [
    defineApp({
      id: ACCEPTANCE_APP,
      title: "acceptance.app.title",
      subtitle: "acceptance.app.subtitle",
      icon: ACCEPTANCE_ICON,
      color: ACCEPTANCE_COLOR,
      permission: "acceptance.read",
      // `/` opens the campaign once one is open, else the proposal; each has its own address.
      routes: [
        { path: "/", load: screen },
        { path: "/proposal", load: screen },
        { path: "/campaign", load: screen },
        // A group (journey) and its checks, a feature and its scenarios (KO-1004).
        { path: "/group/$group", load: screen },
        { path: "/feature/$feature", load: screen },
        // A trial of the client, as the team reads it (KO-1006).
        { path: "/trial/$trial", load: screen },
        // The returns, and one return found while reviewing or by a scenario, to classify (KO-1007).
        { path: "/returns", load: screen },
        { path: "/return/$return", load: screen },
        // The release notes (KO-1008).
        { path: "/notes", load: screen },
        // The acceptance report (KO-1009).
        { path: "/report", load: screen },
      ],
      start: "/",
      // The campaign, its groups and what is left to finish are content the screen gives.
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // The project's journey, after Tickets (the dock of boards FinRecette*).
      desktop: { page: "journey", order: 6 },
      // Her `Vos essais` (KO-1005, boards FinMarieEssais*): her trials on the test version, in her words. It takes the
      // place of the client desktop's coming-up app of the same id.
      client: {
        title: "acceptance.client.title",
        subtitle: "acceptance.client.subtitle",
        icon: ACCEPTANCE_ICON,
        color: ACCEPTANCE_COLOR,
        permission: "acceptance.clientRead",
        order: 30,
        stage: "acceptance",
        // The desktop's "waiting for your opinion" card: the trials left and the report to sign (KO-1009, KO-1012),
        // read from the small `acceptance.clientWindow`; a Viewer, who neither plays nor signs, is not asked.
        attention: {
          operation: "acceptance.clientWindow",
          permission: "acceptance.clientTry",
          load: () => import("./src/ui/client/attention.ts"),
        },
        waiting: {
          purpose: "acceptance.client.purpose",
          need: "acceptance.client.need",
          stage: "acceptance.client.stage",
        },
        routes: [
          { path: "/", load: clientScreen },
          { path: "/group/$group", load: clientScreen },
          { path: "/group/$group/$trial", load: clientScreen },
          // Her thanks once she signed the acceptance report, or declined it (KO-1010).
          { path: "/report", load: clientScreen },
          { path: "/report/declined", load: clientScreen },
        ],
        sidebar: [
          { id: "overview", label: "acceptance.client.overview", icon: "checklist", route: "/" },
        ],
        // The groups holding her trials, and how many she played, come from the screen.
        dynamicSidebar: true,
      },
    }),
  ],
});
