import { defineApp, defineModule } from "@koklo/kit";
import {
  functionalChangeRequests,
  functionalFeatureValidations,
  functionalRuns,
  functionalValidations,
} from "./src/db/tables.ts";
import { FEATURE_KIND, GROUP_KIND } from "./src/domain/spec.ts";
import { answerChange, listChanges, requestChange } from "./src/operations/changes.ts";
import {
  clientChanges,
  clientSpec,
  validateChange,
  validateGroup,
  validationProgress,
} from "./src/operations/client.ts";
import { diffVersions, requestedFeatures } from "./src/operations/diff.ts";
import {
  createFeature,
  deleteFeature,
  moveFeature,
  removeEvolution,
  updateFeature,
} from "./src/operations/features.ts";
import { createGroup, deleteGroup, updateGroup } from "./src/operations/groups.ts";
import { planRequest } from "./src/operations/plan-request.ts";
import { getFeature, listSpec } from "./src/operations/read.ts";
import {
  acceptGroup,
  acceptProposed,
  dismissProposed,
  reviewGroups,
  reviewProposal,
  reviewSummary,
} from "./src/operations/review.ts";
import { stopProposal } from "./src/operations/run.ts";
import { searchFeatures } from "./src/operations/search.ts";
import { signedSpec } from "./src/operations/signed.ts";
import { privacy } from "./src/privacy.ts";

export { PURPOSES } from "./src/agent/calls.ts";
export { functionalRuns } from "./src/db/tables.ts";
export {
  isRunning,
  PROPOSAL_QUEUE,
  PROPOSAL_QUEUE_OPTIONS,
  type ProposalJob,
  type RunMode,
  type RunStatus,
  seenAs,
} from "./src/domain/run.ts";
export { FEATURE_KIND, GROUP_KIND } from "./src/domain/spec.ts";
export { functionalMessages } from "./src/messages.ts";
export { proposeSpec } from "./src/operations/run.ts";
export { lockSpec } from "./src/operations/shared.ts";
export {
  type RunContext,
  type RunOutcome,
  type RunPorts,
  runProposalRun,
} from "./src/run/engine.ts";

/** One screen for every route, so the window keeps what it holds (the version shown) from one page to the next. */
const screen = () => import("./src/ui/app/functional-screen.tsx");

/** The client's pages of the spec (KO-507), one screen for the list, a group and a feature. */
const clientScreen = () => import("./src/ui/client/client-spec-screen.tsx");

/**
 * The Functional module (KO-403): what the site will do, as groups of features with their acceptance criteria, written
 * by hand or proposed by Koklo (KO-405). A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, and then it takes the place of the minimal
 * Functional app of v0.1.0. It is opened from the Framing folder.
 */
export const functional = defineModule({
  id: "functional",
  name: "Functional",
  color: "#1e40af",
  spaces: ["product", "client"],
  permissions: ["functional.read", "functional.write", "functional.validate", "functional.comment"],
  // The client's own decision and her own words: no role of the agency holds them, `*` included (KO-507, KO-508).
  clientOnly: ["functional.validate", "functional.comment"],
  operations: [
    listSpec,
    getFeature,
    searchFeatures,
    createGroup,
    updateGroup,
    deleteGroup,
    createFeature,
    updateFeature,
    moveFeature,
    deleteFeature,
    removeEvolution,
    stopProposal,
    acceptProposed,
    dismissProposed,
    reviewSummary,
    reviewGroups,
    acceptGroup,
    reviewProposal,
    clientSpec,
    signedSpec,
    validateGroup,
    validationProgress,
    clientChanges,
    validateChange,
    requestChange,
    answerChange,
    planRequest,
    listChanges,
    diffVersions,
    requestedFeatures,
  ],
  // What Koklo proposes here is reviewed in the Review app (KO-501 to KO-503): it asks these operations for its counts,
  // the groups and their proposals, accepts a whole group, then reads, accepts and sets aside one proposal.
  review: {
    deliverable: "functional",
    summary: "functional.reviewSummary",
    groups: "functional.reviewGroups",
    acceptGroup: "functional.acceptGroup",
    proposal: "functional.reviewProposal",
    acceptProposal: "functional.acceptProposed",
    dismissProposal: "functional.dismissProposed",
  },
  // The Versions page ("Chez Marie") asks how far the client got validating the spec of a version (KO-507), lists the
  // changes she asked for and answers them (KO-508).
  validation: {
    deliverable: "functional",
    progress: "functional.validationProgress",
    changes: "functional.changes",
    answerChange: "functional.answerChange",
  },
  // The Changes tab of a version (KO-607) asks what changes in the spec from one version to another, and which features
  // a version holds because the client asked for them (an answer that planned her change).
  versionChanges: {
    deliverable: "functional",
    diff: "functional.diff",
    requested: "functional.requested",
  },
  // Koklo's proposal runs (KO-405), the client's validations of the groups (KO-507), her change requests (KO-508) and
  // her validations of the features a later version changes (KO-608). `functional.propose` queues the worker's job, so
  // the API implements it.
  tables: [
    functionalRuns,
    functionalValidations,
    functionalChangeRequests,
    functionalFeatureValidations,
  ],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  // The codecs are registered in `core/sync` (`functionalGroupCodec`, `functionalFeatureCodec`).
  entities: [{ kind: GROUP_KIND }, { kind: FEATURE_KIND }],
  apps: [
    defineApp({
      id: "functional",
      title: "functional.app.title",
      subtitle: "functional.app.subtitle",
      icon: "checklist",
      color: "#1e40af",
      permission: "functional.read",
      routes: [
        { path: "/", load: screen },
        { path: "/group/$group", load: screen },
        { path: "/feature/$feature", load: screen },
      ],
      // The groups are content: the screen gives them to the window's sidebar.
      sidebar: [],
      dynamicSidebar: true,
      // The page and the "Planned for" filter of the list are in the address.
      pathInUrl: true,
      desktop: { page: "hidden" },
      // "Ce que fera votre site" in the client's "Votre projet", under her idea (KO-507), once a version was handed to
      // her: the groups planned for it with their state, each group's features and what must work, and "Valider ce
      // groupe". The desktop counts the validation as reached from then on (`versionHanded`), even when the current
      // version is back in framing with her changes or is the next one once she signed (`clientVersionOf`).
      clientGroup: {
        joins: "idea",
        label: "functional.client.group",
        stage: "validation",
        start: "/functional",
        routes: [
          { path: "/functional", load: clientScreen },
          { path: "/functional/$group", load: clientScreen },
          { path: "/functional/$group/$feature", load: clientScreen },
        ],
        // The groups are content: the section draws them, with their state, whatever page the window shows.
        sidebar: [],
        section: () => import("./src/ui/client/client-spec-sidebar.tsx"),
        // The desktop's "waiting for your opinion" card: what is left to validate (`functional.clientSpec`).
        attention: {
          operation: "functional.clientSpec",
          permission: "functional.validate",
          load: () => import("./src/ui/client/attention.ts"),
        },
      },
    }),
  ],
});
