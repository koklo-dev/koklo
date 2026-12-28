import { type AnyModule, type DesktopPage, defineApp, defineModule } from "@koklo/kit";

/**
 * The web app's own screens, declared as modules so the desktop shows them like any other app. They move into real
 * modules (`modules/functional`, `modules/settings`…) as their tickets land; the desktop does not change then.
 */
function screenModule(options: {
  id: string;
  name: string;
  title: string;
  icon: string;
  color: string;
  permission: string;
  load: () => Promise<unknown>;
  desktop: { page: DesktopPage; order?: number };
}): AnyModule {
  const { id, name, title, icon, color, permission, load, desktop } = options;
  return defineModule({
    id,
    name,
    color,
    spaces: ["product"],
    permissions: [permission],
    operations: [],
    apps: [
      defineApp({
        id,
        title,
        icon,
        permission,
        routes: [{ path: "/", load }],
        sidebar: [],
        desktop,
      }),
    ],
  });
}

export const featuresModule = screenModule({
  id: "features",
  name: "Features",
  title: "web.apps.features.title",
  icon: "checklist",
  color: "#1e40af",
  permission: "features.read",
  load: () => import("./windows/features-window.tsx"),
  desktop: { page: "journey", order: 20 },
});

export const syncModule = screenModule({
  id: "sync",
  name: "Sync",
  title: "web.apps.sync.title",
  icon: "sync",
  color: "#0d9488",
  permission: "sync.read",
  load: () => import("./windows/sync-window.tsx"),
  desktop: { page: "more", order: 10 },
});

/**
 * What only the agency's roles hold in Project info: its pages read the project's people and its repository, which the
 * client side (whose `*.read` does not match it) does not see.
 */
export const PROJECT_INFO_PERMISSION = "project-info.team";

/**
 * Project info (boards FinProjetSansClient, FinProjetSombre): no tile on the desktop; the project's name in the top bar,
 * the invite button and the creation window's open button lead to it. Its pages are the left bar's. It is the agency's:
 * a Client has no such app.
 */
export const projectInfoModule: AnyModule = (() => {
  const load = () => import("../projects/project-info-window.tsx");
  return defineModule({
    id: "project-info",
    name: "Project info",
    color: "#5b6472",
    spaces: ["product"],
    permissions: [PROJECT_INFO_PERMISSION],
    operations: [],
    apps: [
      defineApp({
        id: "project-info",
        title: "web.apps.projectInfo.title",
        icon: "info",
        permission: PROJECT_INFO_PERMISSION,
        routes: [
          { path: "/", load },
          { path: "/people", load },
          { path: "/repository", load },
        ],
        sidebar: [
          { id: "overview", label: "web.apps.projectInfo.overview", icon: "info", route: "/" },
          { id: "people", label: "web.apps.projectInfo.people", icon: "group", route: "/people" },
          {
            id: "repository",
            label: "web.apps.projectInfo.repository",
            icon: "code",
            route: "/repository",
          },
        ],
        desktop: { page: "hidden" },
      }),
    ],
  });
})();

const newProjectOn = (desktop: { page: DesktopPage; order?: number }) =>
  screenModule({
    id: "projects",
    name: "Projects",
    title: "web.apps.newProject.title",
    icon: "add",
    color: "#2563eb",
    permission: "projects.create",
    load: () => import("./windows/new-project-window.tsx"),
    desktop,
  });

const settingsOn = (desktop: { page: DesktopPage; order?: number }) =>
  screenModule({
    id: "settings",
    name: "Settings",
    title: "web.apps.settings.title",
    icon: "tune",
    color: "#5b6472",
    permission: "settings.read",
    load: () => import("./windows/settings-window.tsx"),
    desktop,
  });

/** My account on the client's desktop (KO-306): opened from the quick actions and ⌘, it has no tile and no dock button. */
export const clientSettingsModule = settingsOn({ page: "hidden" });

export const newProjectModule = newProjectOn({ page: "more", order: 80 });
export const settingsModule = settingsOn({ page: "more", order: 90 });
/**
 * The same two apps on the organization's desktop (KO-105): Settings ends the dock; New project has no tile, the
 * "Nouveau projet" tile and "Créer" open it.
 */
export const organizationSettingsModule = settingsOn({ page: "organization", order: 90 });
export const organizationNewProjectModule = newProjectOn({ page: "hidden" });

/** Apps that need an open project; without one, only Settings and New project make sense. */
export const projectModules: readonly AnyModule[] = [featuresModule, syncModule, projectInfoModule];
/** The v0.1.0 Features screen gives way to the Functional module once `functional` is previewed (KO-403). */
export function projectModulesFor(workspace: readonly AnyModule[]): readonly AnyModule[] {
  return workspace.some((module) => module.id === "functional")
    ? projectModules.filter((module) => module !== featuresModule)
    : projectModules;
}
export const accountModules: readonly AnyModule[] = [newProjectModule, settingsModule];
export const organizationAccountModules: readonly AnyModule[] = [
  organizationNewProjectModule,
  organizationSettingsModule,
];
