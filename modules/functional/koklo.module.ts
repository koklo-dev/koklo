import { defineApp, defineModule } from "@koklo/kit";
import { FEATURE_KIND, GROUP_KIND } from "./src/domain/spec.ts";
import {
  createFeature,
  deleteFeature,
  moveFeature,
  updateFeature,
} from "./src/operations/features.ts";
import { createGroup, deleteGroup, updateGroup } from "./src/operations/groups.ts";
import { getFeature, listSpec } from "./src/operations/read.ts";

export { FEATURE_KIND, GROUP_KIND } from "./src/domain/spec.ts";
export { functionalMessages } from "./src/messages.ts";

/** One screen for every route, so the window keeps what it holds (the version shown) from one page to the next. */
const screen = () => import("./src/ui/app/functional-screen.tsx");

/**
 * The Functional module (KO-403): what the site will do, as groups of features with their acceptance criteria, written
 * by hand. A preview module: off unless `KOKLO_PREVIEW_MODULES` lists it, and then it takes the place of the minimal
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
    createGroup,
    updateGroup,
    deleteGroup,
    createFeature,
    updateFeature,
    moveFeature,
    deleteFeature,
  ],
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
