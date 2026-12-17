import type { Me } from "@koklo/contract";
import type { AnyModule } from "@koklo/kit";
import { type Crumb, Shell, type WindowsParams } from "@koklo/shell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { client, orpc } from "../lib/api.ts";
import { useConnection } from "../lib/connection.ts";
import { useProjectEvents } from "../lib/events.ts";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";
import { DesktopContext, type DesktopContextValue } from "./desktop-context.tsx";
import { useProjectSync } from "./sync-services.ts";
import {
  appearanceKey,
  parseAppearance,
  useAccount,
  useModuleSearch,
  useNotifications,
  usePersonSetting,
} from "./top-bar-services.ts";
import { accountModules, projectModules, settingsModule, syncModule } from "./web-modules.ts";
import NewProjectWindow from "./windows/new-project-window.tsx";
import { useWorkspaceModules } from "./workspace-modules.ts";

type Project = { id: string; name: string };

function useSwitchOrganization() {
  const navigate = useNavigate({ from: "/" });
  const queryClient = useQueryClient();
  return async (organizationId: string) => {
    await client.team.setActiveOrganization({ organizationId });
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

/**
 * What Koklo's panel says while the organization has no AI key (KO-104): it needs one. An owner or an admin can add it
 * from here; anyone else is told whom to ask. The conversation itself arrives with the agent (KO-206).
 */
function NeedsKey({ canManage, onAdd }: { canManage: boolean; onAdd(): void }) {
  const m = useMessages();
  return (
    <div className="stack" role="status">
      <p>{m["web.koklo.needsKey"]()}</p>
      {canManage ? (
        <button type="button" className="button" onClick={onAdd}>
          {m["web.koklo.addKey"]()}
        </button>
      ) : (
        <p className="muted">{m["web.koklo.askAdmin"]()}</p>
      )}
    </div>
  );
}

/** No project yet: the first screen creates one, as before the desktop existed. */
function FirstProject({ onSettings }: { onSettings(): void }) {
  const m = useMessages();
  return (
    <main className="setup" tabIndex={-1}>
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
  const sync = useProjectSync(projectId, syncModule.id);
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
        sync={sync}
        notifications={notifications}
        account={account}
        search={moduleSearch}
        searchScope={projects?.find((project) => project.id === projectId)?.name}
        theme={appearance}
        onThemeChange={setAppearance}
        connection={connection}
        koklo={
          organization?.hasAiKey === false ? (
            <NeedsKey
              canManage={canManage}
              onAdd={() => setWindows({ w: settingsModule.id, f: settingsModule.id })}
            />
          ) : undefined
        }
      />
    </DesktopContext.Provider>
  );
}
