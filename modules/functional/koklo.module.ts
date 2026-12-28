import { defineApp, defineModule } from "@koklo/kit";
import { functionalRuns } from "./src/db/tables.ts";
import { FEATURE_KIND, GROUP_KIND } from "./src/domain/spec.ts";
import {
  createFeature,
  deleteFeature,
  moveFeature,
  updateFeature,
} from "./src/operations/features.ts";
import { createGroup, deleteGroup, updateGroup } from "./src/operations/groups.ts";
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
  permissions: ["functional.read", "functional.write"],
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
    stopProposal,
    acceptProposed,
    dismissProposed,
    reviewSummary,
    reviewGroups,
    acceptGroup,
    reviewProposal,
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
  // Koklo's proposal runs (KO-405). `functional.propose` queues the worker's job, so the API implements it.
  tables: [functionalRuns],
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
    }),
  ],
});
