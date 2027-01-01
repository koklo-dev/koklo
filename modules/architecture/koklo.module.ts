import { DELIVERABLE_LOOKS, defineApp, defineModule, deliverableRoutes } from "@koklo/kit";
import { architectureRuns } from "./src/db/tables.ts";
import { architectureDeliverable } from "./src/deliverable.ts";
import { readSchema } from "./src/operations/schema.ts";
import { privacy } from "./src/privacy.ts";
import { architectureSeed } from "./src/seed.ts";

export { architectureRuns } from "./src/db/tables.ts";
export {
  ADR_KIND,
  ARCHITECTURE_SECTIONS,
  architectureDeliverable,
  COMPONENT_KIND,
  FLOW_KIND,
  GROUP_KIND,
  SUMMARY_KIND,
} from "./src/deliverable.ts";
export {
  SALON_COMPONENTS,
  SALON_DECISIONS,
  SALON_FLOWS,
  SALON_LAYERS,
  SALON_SUMMARY,
} from "./src/demo/salon.ts";
export { ADR_STATUSES, LAYERS } from "./src/domain/architecture.ts";
export { architectureMessages } from "./src/messages.ts";
export type { ArchitectureSchema } from "./src/operations/schema.ts";

/** The app's id: the Framing folder's Architecture tile opens it. */
export const ARCHITECTURE_APP = "architecture";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/architecture-screen.tsx");

/** The client's page of the architecture in her `Votre projet`: its summary, then the document read only. */
const clientScreen = () => import("./src/ui/client/client-summary-screen.tsx");
/** Where the client's pages of a deliverable live in her `Votre projet` window (`DeliverableClientScreen`). */
const CLIENT_HOME = "/architecture";

/**
 * The Architecture module (sprint 13, KO-1310): how the site is cut into parts, how they talk and why, the last piece
 * the coding agent needs. A thin module on the Kit's deliverable engine (KO-1302, KO-1303): its sections (Schéma, the
 * components by layer, the decisions, the flows), Koklo's proposal in proportion (`architecture.propose`, reading the
 * stack and the API of Technical and the data model), its item kinds (`architecture.component`, `architecture.adr`,
 * `architecture.flow`, whose files `core/spec-format` declares), the schema and its checks (`architecture.schema`: a
 * component with no layer, a link or a flow's step to a component that does not exist) and the client's plain-language
 * summary in her `Votre projet` (`architecture.clientSummary`). Opened from the Framing folder's Architecture tile. A
 * preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `framing`).
 */
export const architecture = defineModule({
  id: "architecture",
  name: "Architecture",
  color: DELIVERABLE_LOOKS.architecture.color,
  // The client reads the architecture's plain-language summary in her `Votre projet`, never the working document.
  spaces: ["product", "client"],
  permissions: architectureDeliverable.permissions,
  requires: ["framing"],
  operations: [...architectureDeliverable.operations, readSchema],
  entities: architectureDeliverable.entities,
  tables: [architectureRuns],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  review: architectureDeliverable.review,
  versionChanges: architectureDeliverable.versionChanges,
  framing: architectureDeliverable.framing,
  privacy,
  seed: architectureSeed,
  apps: [
    defineApp({
      id: ARCHITECTURE_APP,
      title: "architecture.app.title",
      subtitle: "architecture.app.subtitle",
      icon: DELIVERABLE_LOOKS.architecture.icon,
      color: DELIVERABLE_LOOKS.architecture.color,
      permission: "architecture.read",
      routes: deliverableRoutes(screen),
      // The sections, and the open section's groups, come from the screen (the deliverable's window).
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // No tile: it opens from the Framing folder's Architecture tile, from Koklo's links and from the dock once
      // minimized.
      desktop: { page: "hidden" },
      // `Comment l’agence le construit › L’architecture` in the client's `Votre projet`, once a version holding the
      // architecture frozen was handed to her (`architecture.clientSummary`). She validates nothing there.
      clientGroup: {
        joins: "idea",
        label: "architecture.client.group",
        stage: "validation",
        permission: "architecture.clientRead",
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
