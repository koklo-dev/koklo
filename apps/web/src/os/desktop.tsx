import type { Me } from "@koklo/contract";
import type { AnyModule } from "@koklo/kit";
import { type Crumb, Shell, useShell, type WindowsParams } from "@koklo/shell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useConnection } from "../lib/connection.ts";
import { useProjectEvents } from "../lib/events.ts";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";
import { DesktopContext, type DesktopContextValue } from "./desktop-context.tsx";
import { SyncIndicator } from "./sync-indicator.tsx";
import {
  appearanceKey,
  parseAppearance,
  useAccount,
  useModuleSearch,
  useNotifications,
  usePersonSetting,
} from "./top-bar-services.ts";
import { accountModules, projectModules, settingsModule } from "./web-modules.ts";
import NewProjectWindow from "./windows/new-project-window.tsx";
import { useWorkspaceModules } from "./workspace-modules.ts";

type Project = { id: string; name: string };

function useSwitchOrganization() {
  const navigate = useNavigate({ from: "/" });
  const queryClient = useQueryClient();
  return async (organizationId: string) => {
    await authClient.organization.setActive({ organizationId });
    await navigate({ search: {} });
    await queryClient.invalidateQueries();
  };
}

function useBreadcrumb(me: Me, projects: Project[] | undefined, projectId: string | undefined) {
  const m = useMessages();
  const navigate = useNavigate({ from: "/" });
  const switchOrganization = useSwitchOrganization();
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const project = projects?.find((item) => item.id === projectId);
  const crumbs: Crumb[] = [];
  if (organization) {
    crumbs.push({
      id: "organization",
      label: organization.name,
      ariaLabel: m["web.desktop.organization"](),
      options:
        me.organizations.length > 1
          ? me.organizations.map((org) => ({
              id: org.id,
              label: org.name,
              selected: org.id === organization.id,
              onSelect: () => void switchOrganization(org.id),
            }))
          : undefined,
    });
  }
  if (project && projects) {
    crumbs.push({
      id: "project",
      label: project.name,
      ariaLabel: m["web.desktop.project"](),
      options:
        projects.length > 1
          ? projects.map((item) => ({
              id: item.id,
              label: item.name,
              selected: item.id === project.id,
              onSelect: () => void navigate({ search: { p: item.id } }),
            }))
          : undefined,
    });
  }
  return crumbs;
}

/** The sync state, at the start of the top bar's end island; the bell and the avatar follow (KO-011). */
function TopBarSync({ projectId }: { projectId: string }) {
  const { openApp } = useShell();
  return <SyncIndicator projectId={projectId} onOpenConflicts={() => openApp("sync")} />;
}

/** No project yet: the first screen creates one, as before the desktop existed. */
function FirstProject({ onSettings }: { onSettings(): void }) {
  const m = useMessages();
  return (
    <main className="setup">
      <section className="card signin stack">
        <h1>{m["web.desktop.firstProject"]()}</h1>
        <NewProjectWindow />
        <button type="button" className="link" onClick={onSettings}>
          {m["web.desktop.openSettings"]()}
        </button>
      </section>
    </main>
  );
}

/**
 * The apps on the desktop: project apps only once a project is open, with the repository's modules in development
 * (KO-015); New project only for owners and admins.
 */
function useDesktopModules(
  projectId: string | undefined,
  canManage: boolean,
  workspace: readonly AnyModule[],
) {
  const can = useCallback(
    (permission: string) => permission !== "projects.create" || canManage,
    [canManage],
  );
  const modules = useMemo(
    () => (projectId ? [...projectModules, ...workspace, ...accountModules] : accountModules),
    [projectId, workspace],
  );
  return { modules, can };
}

export function Desktop({ me }: { me: Me }) {
  const locale = useLocale();
  const workspace = useWorkspaceModules();
  const translate = useTranslate(workspace.catalogs);
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });
  const { data: projects } = useQuery(orpc.projects.list.queryOptions());
  const projectId = search.p ?? projects?.[0]?.id;
  const notifications = useNotifications();
  useProjectEvents(projectId, notifications.arrive);
  const connection = useConnection();
  const switchOrganization = useSwitchOrganization();
  const account = useAccount(me, {
    switchOrganization: (id) => void switchOrganization(id),
    agentsApp: settingsModule.id,
  });
  const [appearance, setAppearance] = usePersonSetting(appearanceKey(me.user.id), parseAppearance);
  const moduleSearch = useModuleSearch(projectId);
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  const { modules, can } = useDesktopModules(projectId, canManage, workspace.modules);
  const breadcrumb = useBreadcrumb(me, projects, projectId);
  const setWindows = (next: WindowsParams) =>
    navigate({ search: (prev) => ({ ...prev, w: next.w, f: next.f }) });
  const context: DesktopContextValue = {
    projectId,
    me,
    canManage,
    openProject: (id) => navigate({ search: { p: id, w: "features" } }),
  };
  useEffect(() => {
    if (projects && projects.length > 0 && !search.p && projectId)
      navigate({ search: (prev) => ({ ...prev, p: projectId }), replace: true });
  }, [projects, search.p, projectId, navigate]);

  const openWindows = search.w?.split(",") ?? [];
  const accountWindowOpen = accountModules.some((module) => openWindows.includes(module.id));
  if (projects?.length === 0 && !accountWindowOpen) {
    return (
      <DesktopContext.Provider value={context}>
        <FirstProject
          onSettings={() => setWindows({ w: settingsModule.id, f: settingsModule.id })}
        />
      </DesktopContext.Provider>
    );
  }

  return (
    <DesktopContext.Provider value={context}>
      <Shell
        locale={locale}
        modules={modules}
        translate={translate}
        can={can}
        windows={{ w: search.w, f: search.f }}
        onWindowsChange={setWindows}
        personId={me.user.id}
        settingsApp={settingsModule.id}
        breadcrumb={breadcrumb}
        topBarEnd={projectId ? <TopBarSync projectId={projectId} /> : undefined}
        notifications={notifications}
        account={account}
        search={moduleSearch}
        searchScope={projects?.find((project) => project.id === projectId)?.name}
        theme={appearance}
        onThemeChange={setAppearance}
        connection={connection}
      />
    </DesktopContext.Provider>
  );
}
