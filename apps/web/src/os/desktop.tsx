import type { Me } from "@koklo/contract";
import { type Crumb, Shell, useShell, type WindowsParams } from "@koklo/shell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useProjectEvents } from "../lib/events.ts";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";
import { initialsOf } from "../lib/initials.ts";
import { DesktopContext, type DesktopContextValue } from "./desktop-context.tsx";
import { SyncIndicator } from "./sync-indicator.tsx";
import { accountModules, projectModules, settingsModule } from "./web-modules.ts";
import NewProjectWindow from "./windows/new-project-window.tsx";

type Project = { id: string; name: string };

function useBreadcrumb(me: Me, projects: Project[] | undefined, projectId: string | undefined) {
  const m = useMessages();
  const navigate = useNavigate({ from: "/" });
  const queryClient = useQueryClient();
  const switchOrganization = async (organizationId: string) => {
    await authClient.organization.setActive({ organizationId });
    await navigate({ search: {} });
    await queryClient.invalidateQueries();
  };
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

/** The end of the top bar until notifications and the avatar panel arrive (KO-011). */
function TopBarEnd({ me, projectId }: { me: Me; projectId: string | undefined }) {
  const { openApp } = useShell();
  const onOpen = openApp;
  return (
    <>
      {projectId ? (
        <SyncIndicator projectId={projectId} onOpenConflicts={() => onOpen("sync")} />
      ) : null}
      <button
        type="button"
        className="menubar-avatar"
        aria-label={me.user.name}
        title={me.user.name}
        onClick={() => onOpen("settings")}
      >
        {me.user.image ? <img src={me.user.image} alt="" /> : initialsOf(me.user.name)}
      </button>
    </>
  );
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

/** The apps on the desktop: project apps only once a project is open; New project only for owners and admins. */
function useDesktopModules(projectId: string | undefined, canManage: boolean) {
  const can = useCallback(
    (permission: string) => permission !== "projects.create" || canManage,
    [canManage],
  );
  const modules = useMemo(
    () => (projectId ? [...projectModules, ...accountModules] : accountModules),
    [projectId],
  );
  return { modules, can };
}

export function Desktop({ me }: { me: Me }) {
  const locale = useLocale();
  const translate = useTranslate();
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });
  const { data: projects } = useQuery(orpc.projects.list.queryOptions());
  const projectId = search.p ?? projects?.[0]?.id;
  useProjectEvents(projectId);
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  const { modules, can } = useDesktopModules(projectId, canManage);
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
        topBarEnd={<TopBarEnd me={me} projectId={projectId} />}
        theme="light"
      />
    </DesktopContext.Provider>
  );
}
