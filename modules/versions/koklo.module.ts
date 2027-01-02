import { DELIVERABLE_LOOKS, defineApp, defineModule, defineWidget } from "@koklo/kit";

export {
  type Blocker,
  beforeSubmission,
  blockersOf,
  dayIn,
  firstNameOf,
  numberRefusal,
  remindRefusal,
  type StepState,
  stepsOf,
  VERSION_STATES,
  VERSION_STEPS,
  type VersionState,
  type VersionStep,
  versionNumberOf,
  withClient,
} from "./src/domain/page.ts";
export { message as versionsMessage, versionsMessages } from "./src/messages.ts";
export {
  approveSpec,
  DiffChange,
  deleteSpec,
  diffSpec,
  ElementOrigin,
  elementsSpec,
  followSpec,
  getSpec,
  markAcceptanceSpec,
  markAcceptedSpec,
  markBuildingSpec,
  remindSpec,
  submitSpec,
  updateSpec,
  type VersionApproved,
  type VersionBuilding,
  type VersionChanged,
  type VersionDeleted,
  type VersionDiffRead,
  VersionElement,
  type VersionElements,
  type VersionFollowed,
  type VersionPage,
  type VersionSent,
} from "./src/operations/specs.ts";

/** The window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/versions-screen.tsx");

/**
 * The Versions module (KO-506, KO-601, KO-602, KO-603): the project's versions side by side (`Toutes les versions`,
 * "Nouvelle version"), the page of any version with the elements planned for it, "Plus tard" with those of no version,
 * the current version's steps and content, handing it to the client to validate, and the project card of the desktop,
 * which follows the version each person picks (the badge's menu is the shell's, fed by the host). Versions are core
 * tables (ADR 0003), so the API implements the operations (`getSpec`, `elementsSpec`, `updateSpec`, `deleteSpec`,
 * `submitSpec`, `remindSpec`, `followSpec`, `approveSpec`), with `versions.list` and `versions.create` that the platform served before
 * this module. The client signs a version with `versions.approve` (KO-605); the rest of sprint 6 adds tags and the Changes tab. A preview module, off unless
 * `KOKLO_PREVIEW_MODULES` lists it.
 */
export const versions = defineModule({
  id: "versions",
  name: "Versions",
  color: DELIVERABLE_LOOKS.versions.color,
  spaces: ["product", "client"],
  // Read: the agency's roles. Manage (create a version, submit it, remind the client): Owner and Admin (ADR 0003).
  // Validate (sign a version, KO-605): the client only.
  // Build (mark a signed version as being built when its tickets are created, KO-902): the team that builds, not the
  // Designer (the product space's `DESIGNER_NOT_CODE`).
  permissions: ["versions.read", "versions.manage", "versions.validate", "versions.build"],
  // The client's own signature: no role of the agency holds it, `*` included (ADR 0002).
  clientOnly: ["versions.validate"],
  // What is frozen for the version, and what is set aside, comes from the framing.
  requires: ["framing"],
  operations: [],
  widgets: [
    // The project card (KO-603): the version the desktop follows, its steps and the open versions.
    defineWidget({
      id: "project",
      title: "versions.card.label",
      icon: "flag",
      sizes: ["large"],
      permissions: ["versions.read"],
      emptyState: { message: "versions.card.empty" },
      desktop: { page: "journey", order: 1 },
      load: () => import("./src/ui/widget/project-card.tsx"),
    }),
  ],
  apps: [
    defineApp({
      id: "versions",
      title: "versions.app.title",
      subtitle: "versions.app.subtitle",
      icon: DELIVERABLE_LOOKS.versions.icon,
      color: DELIVERABLE_LOOKS.versions.color,
      permission: "versions.read",
      // `/` is the current version's page, where the desktop, the notifications and "À décider" open the window; every
      // version has its page by number, and the elements without a version theirs ("Plus tard").
      routes: [
        { path: "/", load: screen },
        { path: "/all", load: screen },
        { path: "/version/$version", load: screen },
        // A version's Changes tab, and the before/after of one of its elements (KO-607).
        { path: "/version/$version/changes", load: screen },
        { path: "/version/$version/changes/$deliverable/$element", load: screen },
        { path: "/later", load: screen },
      ],
      start: "/",
      // `Toutes les versions` first; the versions, with their states, and "Plus tard" are given by the screen.
      sidebar: [{ id: "all", label: "versions.sidebar.all", icon: "stacks", route: "/all" }],
      dynamicSidebar: true,
      // The page is in the address, so a reload stays on it.
      pathInUrl: true,
      desktop: { page: "journey", order: 4 },
    }),
  ],
});
