import { defineApp, defineModule, defineWidget } from "@koklo/kit";
import {
  DELIVERABLE_LOOKS,
  FOLDER_COLORS,
  FRAMING_DELIVERABLES,
} from "./src/domain/deliverables.ts";

export {
  deliverableKinds,
  FRAMING_DELIVERABLES,
  type FramingDeliverable,
  framingOf,
} from "./src/domain/deliverables.ts";
export { framingMessages } from "./src/messages.ts";
export { type FramingOverview, overviewSpec } from "./src/operations/overview.ts";
export {
  dismissSpec,
  type FramingChange,
  freezeSpec,
  reopenSpec,
  restoreSpec,
} from "./src/operations/states.ts";

/**
 * The Framing module (KO-402): the folder of a version's deliverables on the project desktop. A preview module, off
 * unless `KOKLO_PREVIEW_MODULES` lists it. `framing.overview` reads core tables, so the API implements it
 * (`overviewSpec`). The deliverables whose app is not built yet have a window here that says what they will hold.
 */
export const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  // Read: the agency's roles. Manage (freeze, set aside: KO-407): Owner, Admin and Developer.
  permissions: ["framing.read", "framing.manage"],
  operations: [],
  widgets: [
    defineWidget({
      id: "decide",
      title: "framing.decide.title",
      icon: "inbox",
      sizes: ["medium"],
      permissions: ["framing.read"],
      emptyState: { message: "framing.decide.empty" },
      desktop: { page: "journey", order: 2 },
      load: () => import("./src/ui/widget/decide-widget.tsx"),
    }),
  ],
  apps: [
    defineApp({
      id: "framing",
      title: "framing.app.title",
      icon: "folder",
      permission: "framing.read",
      // A folder app: its one screen opens over the desktop, not in a window.
      folder: FOLDER_COLORS,
      routes: [{ path: "/", load: () => import("./src/ui/app/folder-screen.tsx") }],
      sidebar: [],
      desktop: { page: "journey", order: 2 },
    }),
    ...FRAMING_DELIVERABLES.map((id) =>
      defineApp({
        id,
        title: `framing.deliverable.${id}`,
        icon: DELIVERABLE_LOOKS[id].icon,
        color: DELIVERABLE_LOOKS[id].color,
        subtitle: `framing.title.${id}`,
        permission: "framing.read",
        routes: [{ path: "/", load: () => import("./src/ui/app/deliverable-screen.tsx") }],
        sidebar: [{ id: "overview", label: "framing.sidebar.overview", icon: "home", route: "/" }],
        desktop: { page: "hidden" },
      }),
    ),
  ],
});
