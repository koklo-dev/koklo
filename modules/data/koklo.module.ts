import { DELIVERABLE_LOOKS, defineApp, defineModule, deliverableRoutes } from "@koklo/kit";
import { dataRuns } from "./src/db/tables.ts";
import { dataDeliverable } from "./src/deliverable.ts";
import { readDiagram } from "./src/operations/diagram.ts";
import { fieldsFor } from "./src/operations/fields-for.ts";
import { privacy } from "./src/privacy.ts";
import { dataSeed } from "./src/seed.ts";

export { dataRuns } from "./src/db/tables.ts";
export {
  DATA_SECTIONS,
  dataDeliverable,
  GROUP_KIND,
  SAMPLE_KIND,
  SUMMARY_KIND,
  TABLE_KIND,
} from "./src/deliverable.ts";
export { SALON_DOMAINS, SALON_SAMPLES, SALON_SUMMARY, SALON_TABLES } from "./src/demo/salon.ts";
export {
  DATA_CARDINALITIES,
  DATA_FIELD_TYPES,
  linksOf,
  referenceIssues,
} from "./src/domain/tables.ts";
export { dataMessages } from "./src/messages.ts";
export type { DataDiagram } from "./src/operations/diagram.ts";
export type { DataFieldsFor } from "./src/operations/fields-for.ts";

/** The app's id: the Framing folder's Data tile opens it. */
export const DATA_APP = "data";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/data-screen.tsx");

/** The client's page of the Data in her `Votre projet` (KO-1307): its summary, then the document read only. */
const clientScreen = () => import("./src/ui/client/client-summary-screen.tsx");
/** Where the client's pages of a deliverable live in her `Votre projet` window (`DeliverableClientScreen`). */
const CLIENT_HOME = "/data";

/**
 * The Data module (sprint 13, KO-1304): what the site records, in domains, with the relations, readable by the team
 * and by the coding agent. A thin module on the Kit's deliverable engine (KO-1302, KO-1303): its sections (Diagramme,
 * Tables by domain, Jeux d'exemple), Koklo's proposal in proportion (`data.propose`, KO-1305), its item kinds (`data.table`, `data.sample`, whose files `core/spec-format`
 * declares), the check that a reference names a table that exists, and two reads of its own, `data.diagram` and
 * `data.fieldsFor`, and the client's plain-language summary in her `Votre projet` (KO-1307, `data.clientSummary`). Opened
 * from the Framing folder's Data tile. A preview module, off unless `KOKLO_PREVIEW_MODULES`
 * lists it (with `framing`).
 */
export const data = defineModule({
  id: "data",
  name: "Data",
  color: DELIVERABLE_LOOKS.data.color,
  // The client reads the Data's plain-language summary in her `Votre projet` (KO-1307), never the working document.
  spaces: ["product", "client"],
  permissions: dataDeliverable.permissions,
  requires: ["framing"],
  operations: [...dataDeliverable.operations, readDiagram, fieldsFor],
  entities: dataDeliverable.entities,
  tables: [dataRuns],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  review: dataDeliverable.review,
  versionChanges: dataDeliverable.versionChanges,
  framing: dataDeliverable.framing,
  privacy,
  seed: dataSeed,
  apps: [
    defineApp({
      id: DATA_APP,
      title: "data.app.title",
      subtitle: "data.app.subtitle",
      icon: DELIVERABLE_LOOKS.data.icon,
      color: DELIVERABLE_LOOKS.data.color,
      permission: "data.read",
      routes: deliverableRoutes(screen),
      // The sections, and the open section's domains, come from the screen (the deliverable's window).
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // No tile: it opens from the Framing folder's Data tile, from Koklo's links and from the dock once minimized.
      desktop: { page: "hidden" },
      // `Comment l’agence le construit › Vos données` in the client's `Votre projet` (KO-1307, board FinMarieDonnees),
      // once a version was handed to her: the section draws the entry only while a version handed to her holds the Data
      // frozen (`data.clientSummary`). She validates nothing there: no attention, no `validation` participation.
      clientGroup: {
        joins: "idea",
        label: "data.client.group",
        stage: "validation",
        permission: "data.clientRead",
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
