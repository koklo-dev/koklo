import { DELIVERABLE_LOOKS, defineApp, defineModule } from "@koklo/kit";

export {
  type Blocker,
  beforeSubmission,
  blockersOf,
  dayIn,
  firstNameOf,
  remindRefusal,
  type StepState,
  stepsOf,
  VERSION_STATES,
  VERSION_STEPS,
  type VersionState,
  type VersionStep,
  withClient,
} from "./src/domain/page.ts";
export { message as versionsMessage, versionsMessages } from "./src/messages.ts";
export {
  getSpec,
  remindSpec,
  submitSpec,
  type VersionPage,
  type VersionSent,
} from "./src/operations/specs.ts";

/** The window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/versions-screen.tsx");

/**
 * The Versions module (KO-506): the page of the version a project works on, its steps and content, and handing it to
 * the client to validate. Versions are core tables (ADR 0003), so the API implements the operations (`getSpec`,
 * `submitSpec`, `remindSpec`), with `versions.list` and `versions.create` that the platform served before this module.
 * Sprint 6 adds the list of versions, parallel versions, signing and the Changes tab. A preview module, off unless
 * `KOKLO_PREVIEW_MODULES` lists it.
 */
export const versions = defineModule({
  id: "versions",
  name: "Versions",
  color: DELIVERABLE_LOOKS.versions.color,
  spaces: ["product"],
  // Read: the agency's roles. Manage (create a version, submit it, remind the client): Owner and Admin (ADR 0003).
  permissions: ["versions.read", "versions.manage"],
  // What is frozen for the version, and what is set aside, comes from the framing.
  requires: ["framing"],
  operations: [],
  apps: [
    defineApp({
      id: "versions",
      title: "versions.app.title",
      subtitle: "versions.app.subtitle",
      icon: DELIVERABLE_LOOKS.versions.icon,
      color: DELIVERABLE_LOOKS.versions.color,
      permission: "versions.read",
      routes: [{ path: "/", load: screen }],
      // The versions, with their states, are given by the screen.
      sidebar: [],
      dynamicSidebar: true,
      desktop: { page: "journey", order: 4 },
    }),
  ],
});
