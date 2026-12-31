import { DELIVERABLE_LOOKS, defineApp, defineModule } from "@koklo/kit";
import { designLogos } from "./src/db/tables.ts";
import { DESIGN_KINDS } from "./src/domain/spec.ts";
import { setLogo } from "./src/operations/logo.ts";
import { dismissSystem, proposeSystem } from "./src/operations/propose.ts";
import {
  getSupports,
  getSystem,
  listJourneys,
  listScreens,
  overview,
} from "./src/operations/read.ts";
import { designSeed } from "./src/seed.ts";

export {
  finDesign,
  finDesignEntities,
  finDesignPropositionEntities,
  finProposedSystem,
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
export type { DesignOverview, SystemRead } from "./src/operations/read.ts";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/design-screen.tsx");

/**
 * The Design module (sprint 7, KO-701): what the client's product will look like, before a single screen is drawn. Its
 * overview says where the design system, the supports and the screens stand; the design system, the supports and the
 * list of screens are spec elements (`design/…`, format 4) whose codecs are registered in `core/sync`. Koklo proposes
 * them (KO-702 `design.proposeSystem`, an `asksKoklo` operation served on the three doors; KO-707), the team reviews them and the client validates them (KO-703, KO-710). It is opened from the
 * Framing folder's Design tile. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it.
 */
export const design = defineModule({
  id: "design",
  name: "Design",
  color: DELIVERABLE_LOOKS.design.color,
  spaces: ["product"],
  permissions: ["design.read", "design.write"],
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
  ],
  // The client's logo (sprint 7 decision): one small picture per project.
  tables: [designLogos],
  migrations: new URL("./src/db/migrations/", import.meta.url),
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
        { path: "/supports", load: screen },
        { path: "/screens", load: screen },
        { path: "/journey/$journey", load: screen },
      ],
      // Aperçu, Charte and Supports are fixed; Écrans, with its count, and one line per journey come from the screen.
      sidebar: [
        { id: "overview", label: "design.sidebar.overview", icon: "home", route: "/" },
        { id: "system", label: "design.sidebar.system", icon: "palette", route: "/system" },
        { id: "supports", label: "design.sidebar.supports", icon: "devices", route: "/supports" },
      ],
      dynamicSidebar: true,
      // The page is in the address, so a reload stays on it.
      pathInUrl: true,
      desktop: { page: "hidden" },
    }),
  ],
});
