import { DELIVERABLE_LOOKS, defineApp, defineModule } from "@koklo/kit";
import { designChangeRequests, designLogos } from "./src/db/tables.ts";
import { CLIENT_HOME, CLIENT_SCREENS } from "./src/domain/address.ts";
import { DESIGN_KINDS } from "./src/domain/spec.ts";
import { getBrief } from "./src/operations/brief.ts";
import { clientSystem, requestSystemChange, validateSystem } from "./src/operations/client.ts";
import { clientScreens as readClientScreens } from "./src/operations/client-screens.ts";
import { setLogo } from "./src/operations/logo.ts";
import { dismissSystem, proposeSystem } from "./src/operations/propose.ts";
import {
  getSupports,
  getSystem,
  listJourneys,
  listScreens,
  overview,
} from "./src/operations/read.ts";
import { acceptSystem, sendSystem } from "./src/operations/review.ts";
import {
  addScreen,
  dismissScreen,
  getScreenList,
  proposeScreens,
  restoreScreen,
  validateScreenList,
} from "./src/operations/screens.ts";
import { setSupports } from "./src/operations/supports.ts";
import { updateSystem } from "./src/operations/update.ts";
import {
  diffVersions,
  markScreenChangeRequested,
  markScreenDrawn,
  markScreenSent,
  markScreenValidated,
  updateScreen,
} from "./src/operations/versions.ts";
import { privacy } from "./src/privacy.ts";
import { designSeed } from "./src/seed.ts";

export {
  finCharteSystem,
  finDesign,
  finDesignCharteEntities,
  finDesignEntities,
  finDesignFicheEntities,
  finDesignFrozenEntities,
  finDesignListeEntities,
  finDesignPropositionEntities,
  finProposedSystem,
  finScreenList,
} from "./src/demo/fin-design.ts";
export { FREE_FONTS } from "./src/domain/fonts.ts";
export {
  DESIGN_KINDS,
  howSteps,
  JOURNEY_KIND,
  journeyLines,
  SCREEN_KIND,
  SCREEN_LIST_KIND,
  SUPPORTS_KIND,
  SYSTEM_KIND,
  screenCounts,
} from "./src/domain/spec.ts";
export { designMessages } from "./src/messages.ts";
export type { Brief } from "./src/operations/brief.ts";
export type { DesignOverview, SystemRead } from "./src/operations/read.ts";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/design-screen.tsx");

/** The client's page "La charte" in her "Votre projet" (KO-703). */
const clientScreen = () => import("./src/ui/client/client-system-screen.tsx");

/** Her screens by journey, and one she opens, in the same section (KO-710). */
const clientScreens = () => import("./src/ui/client/client-screens-screen.tsx");

/**
 * The Design module (sprint 7, KO-701): what the client's product will look like, before a single screen is drawn. Its
 * overview says where the design system, the supports and the screens stand; the design system, the supports and the
 * list of screens are spec elements (`design/…`, format 4) whose codecs are registered in `core/sync`. Koklo proposes
 * them (KO-702 `design.proposeSystem` and KO-707 `design.proposeScreens`, `asksKoklo` operations served on the three doors), the team reviews them
 * and sends them to the client, who validates them in her "Votre projet" (KO-703 `design.clientSystem`; her screens by journey, KO-710
 * `design.clientScreens`). It is opened from the
 * Framing folder's Design tile. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it.
 */
export const design = defineModule({
  id: "design",
  name: "Design",
  color: DELIVERABLE_LOOKS.design.color,
  // The client side reads and validates "La charte" in her "Votre projet" (KO-703).
  spaces: ["product", "client"],
  permissions: ["design.read", "design.write", "design.validate"],
  // The client's own decision: no role of the agency holds it, `*` included (KO-703, like functional.validate).
  clientOnly: ["design.validate"],
  // Opened from the Framing folder, where the Design is one of the version's deliverables.
  requires: ["framing"],
  operations: [
    overview,
    getSystem,
    getSupports,
    listScreens,
    listJourneys,
    setLogo,
    proposeSystem,
    dismissSystem,
    acceptSystem,
    sendSystem,
    clientSystem,
    validateSystem,
    requestSystemChange,
    updateSystem,
    setSupports,
    // The list of screens (KO-707): Koklo proposes it, the team trims and validates it.
    getScreenList,
    proposeScreens,
    addScreen,
    dismissScreen,
    restoreScreen,
    validateScreenList,
    // The screens by version (KO-708): a change planned for a later version, and the Design's part of its changes.
    updateScreen,
    markScreenDrawn,
    markScreenSent,
    // Her answer on a screen she was sent (KO-808): the Mockups app's "Valider l'écran" and "Demander un changement".
    markScreenValidated,
    markScreenChangeRequested,
    diffVersions,
    // A screen's sheet (KO-709): what the coding agent receives, also `koklo design pull S-04`.
    getBrief,
    // Her screens by journey in her "Votre projet" (KO-710), once the team validated the list.
    readClientScreens,
  ],
  // The Changes tab of Versions lists the screens added, changed and removed (KO-708, the Kit contract of KO-607).
  versionChanges: {
    deliverable: "design",
    diff: "design.diff",
  },
  // The client's logo (sprint 7 decision): one small picture per project.
  tables: [designLogos, designChangeRequests],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  // The codecs are registered in `core/sync` (`designSystemCodec`, `designScreenCodec`…).
  entities: DESIGN_KINDS.map((kind) => ({ kind })),
  seed: designSeed,
  apps: [
    defineApp({
      id: "design",
      title: "design.app.title",
      subtitle: "design.app.subtitle",
      icon: DELIVERABLE_LOOKS.design.icon,
      color: DELIVERABLE_LOOKS.design.color,
      permission: "design.read",
      routes: [
        { path: "/", load: screen },
        { path: "/system", load: screen },
        // "Modifier la charte", the inspector's page (KO-705).
        { path: "/system/edit", load: screen },
        { path: "/supports", load: screen },
        { path: "/screens", load: screen },
        { path: "/journey/$journey", load: screen },
        // A screen's sheet (KO-709): what the coding agent receives.
        { path: "/screen/$screen", load: screen },
      ],
      // Aperçu, Charte and Supports are fixed; Écrans, with its count, and one line per journey come from the screen.
      sidebar: [
        { id: "overview", label: "design.sidebar.overview", icon: "home", route: "/" },
        // Still the current entry while the charte is edited (`/system/edit`, KO-705).
        {
          id: "system",
          label: "design.sidebar.system",
          icon: "palette",
          route: "/system",
          within: true,
        },
        { id: "supports", label: "design.sidebar.supports", icon: "devices", route: "/supports" },
      ],
      dynamicSidebar: true,
      // The page is in the address, so a reload stays on it.
      pathInUrl: true,
      desktop: { page: "hidden" },
      // "À quoi il ressemble" in the client's "Votre projet" (KO-703, the sprint's decision): "La charte" once the team
      // sent her the design system, with "Valider" and "Demander un changement"; `Les écrans` once the team validated
      // their list (KO-710, board FinMarieEcrans). Before, the section draws nothing.
      clientGroup: {
        joins: "idea",
        label: "design.client.group",
        stage: "framing",
        routes: [
          { path: CLIENT_HOME, load: clientScreen },
          { path: CLIENT_SCREENS, load: clientScreens },
          { path: `${CLIENT_SCREENS}/$screen`, load: clientScreens },
        ],
        sidebar: [],
        section: () => import("./src/ui/client/client-system-sidebar.tsx"),
        // The desktop's "waiting for your opinion" card: the charte to validate (`design.clientSystem`), and the screens
        // sent to her to validate (`design.clientScreens`, KO-808).
        attention: [
          {
            operation: "design.clientSystem",
            permission: "design.validate",
            load: () => import("./src/ui/client/attention.ts"),
          },
          {
            operation: "design.clientScreens",
            permission: "design.validate",
            load: () => import("./src/ui/client/attention-screens.ts"),
          },
        ],
      },
    }),
  ],
});
