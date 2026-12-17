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

export const newProjectModule = newProjectOn({ page: "more", order: 80 });
export const settingsModule = settingsOn({ page: "more", order: 90 });
/**
 * The same two apps on the organization's desktop (KO-105): Settings ends the dock; New project has no tile, the
 * "Nouveau projet" tile and "Créer" open it.
 */
export const organizationSettingsModule = settingsOn({ page: "organization", order: 90 });
export const organizationNewProjectModule = newProjectOn({ page: "hidden" });

/** Apps that need an open project; without one, only Settings and New project make sense. */
export const projectModules: readonly AnyModule[] = [featuresModule, syncModule];
export const accountModules: readonly AnyModule[] = [newProjectModule, settingsModule];
export const organizationAccountModules: readonly AnyModule[] = [
  organizationNewProjectModule,
  organizationSettingsModule,
];
