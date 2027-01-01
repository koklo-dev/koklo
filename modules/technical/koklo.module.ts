import { DELIVERABLE_LOOKS, defineApp, defineModule, deliverableRoutes } from "@koklo/kit";
import { technicalRuns } from "./src/db/tables.ts";
import { technicalDeliverable } from "./src/deliverable.ts";
import { contract } from "./src/operations/contract.ts";
import { operationsFor } from "./src/operations/operations-for.ts";
import { privacy } from "./src/privacy.ts";
import { technicalSeed } from "./src/seed.ts";

export { technicalRuns } from "./src/db/tables.ts";
export {
  CHOICE_KIND,
  ENVIRONMENT_KIND,
  GROUP_KIND,
  OPERATION_KIND,
  REQUIREMENT_KIND,
  SUMMARY_KIND,
  TECHNICAL_SECTIONS,
  technicalDeliverable,
} from "./src/deliverable.ts";
export {
  SALON_API_GROUPS,
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_OPERATIONS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
  SALON_SUMMARY,
} from "./src/demo/salon.ts";
export { type Contract, type ContractTable, contractOf } from "./src/domain/contract.ts";
export { HTTP_METHODS, OPERATION_ACCESS } from "./src/domain/operations.ts";
export { CHOICE_STATUSES, SECRET_NAME } from "./src/domain/technical.ts";
export { technicalMessages } from "./src/messages.ts";
export type { TechnicalContract } from "./src/operations/contract.ts";
export type { TechnicalOperationsFor } from "./src/operations/operations-for.ts";

/** The app's id: the Framing folder's Technical tile opens it. */
export const TECHNICAL_APP = "technical";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/technical-screen.tsx");

/** The client's page of the technique in her `Votre projet`: its summary, then the document read only. */
const clientScreen = () => import("./src/ui/client/client-summary-screen.tsx");
/** Where the client's pages of a deliverable live in her `Votre projet` window (`DeliverableClientScreen`). */
const CLIENT_HOME = "/technical";

/**
 * The Technical module (sprint 13, KO-1308): how the site is built, what it must hold and where it runs, decided before
 * the first ticket and readable by the team and by the coding agent. A thin module on the Kit's deliverable engine
 * (KO-1302, KO-1303): its sections (Stack by role, Exigences by category, Environnements), Koklo's proposal in
 * proportion (`technical.propose`, reading the Functional spec, the data model and the organization's defaults), its
 * item kinds (`technical.choice`, `technical.operation`, `technical.requirement`, `technical.environment`, whose files
 * `core/spec-format` declares), the check that an environment names its secrets and never gives them, the API by zone
 * with each operation's contract generated from its sheet and Data (`technical.contract`, KO-1309), the operations a
 * screen's features call for the Design's brief (`technical.operationsFor`, KO-1311), and the client's
 * plain-language summary in her `Votre projet` (`technical.clientSummary`). Opened from the Framing folder's Technical
 * tile. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `framing`).
 */
export const technical = defineModule({
  id: "technical",
  name: "Technical",
  color: DELIVERABLE_LOOKS.technical.color,
  // The client reads the technique's plain-language summary in her `Votre projet`, never the working document.
  spaces: ["product", "client"],
  permissions: technicalDeliverable.permissions,
  requires: ["framing"],
  operations: [...technicalDeliverable.operations, contract, operationsFor],
  entities: technicalDeliverable.entities,
  tables: [technicalRuns],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  review: technicalDeliverable.review,
  versionChanges: technicalDeliverable.versionChanges,
  framing: technicalDeliverable.framing,
  privacy,
  seed: technicalSeed,
  apps: [
    defineApp({
      id: TECHNICAL_APP,
      title: "technical.app.title",
      subtitle: "technical.app.subtitle",
      icon: DELIVERABLE_LOOKS.technical.icon,
      color: DELIVERABLE_LOOKS.technical.color,
      permission: "technical.read",
      routes: deliverableRoutes(screen),
      // The sections, and the open section's groups, come from the screen (the deliverable's window).
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // No tile: it opens from the Framing folder's Technical tile, from Koklo's links and from the dock once minimized.
      desktop: { page: "hidden" },
      // `Comment l’agence le construit › La technique` in the client's `Votre projet` (board FinMarieTechnique), once a
      // version holding the technique frozen was handed to her (`technical.clientSummary`). She validates nothing there.
      clientGroup: {
        joins: "idea",
        label: "technical.client.group",
        stage: "validation",
        permission: "technical.clientRead",
        routes: [
          { path: CLIENT_HOME, load: clientScreen },
          { path: `${CLIENT_HOME}/document`, load: clientScreen },
          { path: `${CLIENT_HOME}/document/$section/$item`, load: clientScreen },
        ],
        sidebar: [],
        section: () => import("./src/ui/client/client-summary-sidebar.tsx"),
      },
    }),
  ],
});
