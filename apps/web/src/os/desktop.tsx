import type { Me, Project } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import type { AnyModule } from "@koklo/kit";
import {
  type Crumb,
  type CrumbVersions,
  desktopCatalog,
  type ModuleHost,
  Shell,
  type ShellAppInfo,
  type ShellProjects,
  useShell,
  type WindowsParams,
} from "@koklo/shell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { KokloChat } from "../koklo/koklo-chat.tsx";
import { callOperation, client, orpc } from "../lib/api.ts";
import { useConnection } from "../lib/connection.ts";
import { dependentsOf, useProjectEvents } from "../lib/events.ts";
import { useLocale, useMessages, useTranslate } from "../lib/i18n.tsx";
import { useProposalErrorText, useProposalLabels } from "../lib/proposal-labels.ts";
import { markModuleReadsStale, sharedRead } from "../lib/shared-reads.ts";
import { NewProjectDialog } from "../projects/new-project-dialog.tsx";
import { useAcceptanceTiles } from "./acceptance-tile.ts";
import { ClientDesktop } from "./client-desktop.tsx";
import { DesktopContext, type DesktopContextValue } from "./desktop-context.tsx";
import { FRAMING, useFramingTile } from "./framing-tile.ts";
import { useIdeaBar } from "./idea-bar.ts";
import { OrgDataProvider } from "./org/org-data.tsx";
import { useOrganizationData } from "./org/org-data-source.ts";
import {
  noEventsYet,
  type OrgState,
  organizationAppsWith,
  organizationModule,
} from "./org/org-modules.ts";
import { appStatusOf, projectBadge, projectBadgeTone, projectLine } from "./project-stage.ts";
import { useDropStrayPage } from "./stray-page.ts";
import { useProjectSync } from "./sync-services.ts";
import {
  appearanceKey,
  parseAppearance,
  useAccount,
  useModuleSearch,
  useNotifications,
  usePersonSetting,
  useSwitchOrganization,
} from "./top-bar-services.ts";
import {
  useDeskVersions,
  useFollowedBadge,
  VERSIONS,
  versionMenuOf,
  versionsTileOf,
} from "./version-menu.ts";
import {
  accountModules,
  newProjectModule,
  organizationAccountModules,
  organizationNewProjectModule,
  projectInfoModule,
  projectModulesFor,
  settingsModule,
  syncModule,
} from "./web-modules.ts";
import { isOrganizationModule, useWorkspaceModules } from "./workspace-modules.ts";

/** What the desktop reads of a project, from `projects.list`. */
type DeskProject = Pick<Project, "id" | "name" | "color" | "version" | "stage">;

function useBreadcrumb(
  me: Me,
  projects: DeskProject[] | undefined,
  projectId: string | undefined,
  /** Opens Project info on its overview; none for the client side, who has no such app. */
  openInfo: (() => void) | undefined,
  /**
   * The badge's menu of versions (KO-603) and its words for the followed version: the badge's arrow then chooses the
   * version the desktop follows; the projects stay one step up, on the organization's desktop.
   */
  followed?: { readonly menu: CrumbVersions; readonly badge: string | undefined },
) {
  const m = useMessages();
  const navigate = useNavigate({ from: "/" });
  const switchOrganization = useSwitchOrganization();
  // From a project, the organization's step leads back to the organization's desktop (KO-105).
  const toOrganization = () => void navigate({ search: {} });
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const project = projects?.find((item) => item.id === projectId);
  const crumbs: Crumb[] = [];
  if (organization) {
    crumbs.push({
      id: "organization",
      label: organization.name,
      ariaLabel:
        me.organizations.length > 1
          ? m["web.desktop.organization"]({ name: organization.name })
          : m["web.desktop.organizationHome"]({ name: organization.name }),
      ...(project && me.organizations.length <= 1 ? { onSelect: toOrganization } : {}),
      options:
        me.organizations.length > 1
          ? me.organizations.map((org) => ({
              id: org.id,
              label: org.name,
              selected: org.id === organization.id,
              onSelect: () =>
                org.id === organization.id ? toOrganization() : void switchOrganization(org.id),
            }))
          : undefined,
    });
  }
  const badge = project ? (followed?.badge ?? projectBadge(m, project)) : null;
  if (project && projects) {
    crumbs.push({
      id: "project",
      label: project.name,
      ariaLabel: m[openInfo ? "web.desktop.projectInfo" : "web.desktop.project"]({
        name: project.name,
      }),
      ...(openInfo ? { onSelect: openInfo, strong: true } : {}),
      ...(badge ? { badge } : {}),
      ...(badge && projectBadgeTone(project) ? { badgeTone: projectBadgeTone(project) } : {}),
      ...(badge && followed ? { versions: followed.menu } : {}),
      options:
        projects.length > 1 || badge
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

/** Koklo talks about a project: on the organization's desktop there is none open. */
function NoProject() {
  const m = useMessages();
  return <p className="muted">{m["web.koklo.openProject"]()}</p>;
}

/** What only an Owner or an Admin may use: new projects, and what Koklo costs. */
const MANAGER_PERMISSIONS: ReadonlySet<string> = new Set([
  "projects.create",
  "organization.manage",
]);

/**
 * The apps on the desktop. A project open: its apps, with the repository's modules in development (KO-015). None
 * open: the organization's desktop (KO-105), made of its cards, Team, Agents and Activity (coming apps,
 * or the module that brings one) and Settings.
 * A client has her own desktop (KO-306), not this one.
 */
function useDesktopModules(options: {
  projectId: string | undefined;
  canManage: boolean;
  state: OrgState;
  workspace: readonly AnyModule[];
  /** A permission the server has not granted on this project (yet): what needs it is left out. */
  refused: string | undefined;
}) {
  const { projectId, canManage, state, workspace, refused } = options;
  const can = useCallback(
    (permission: string) =>
      permission !== refused && (!MANAGER_PERMISSIONS.has(permission) || canManage),
    [canManage, refused],
  );
  const modules = useMemo(() => {
    if (projectId)
      return [
        ...projectModulesFor(workspace),
        ...workspace.filter((module) => !isOrganizationModule(module)),
        ...accountModules,
      ];
    // The organization's own apps: the repository's modules that ask for it (Team), then the ones still to come.
    const own = workspace.filter(isOrganizationModule);
    const coming = organizationAppsWith(workspace).filter(
      (app) => !own.some((module) => module.id === app.id),
    );
    return [organizationModule(state, canManage), ...own, ...coming, ...organizationAccountModules];
  }, [projectId, state, canManage, workspace]);
  return { modules, can };
}

/**
 * What Project info's sidebar adds to its pages (board FinProjetPersonnes): the subtitle under its name and the number
 * of people on the project, which the agency's roles read (`projects.people`; the client side has no such app and asks
 * nothing).
 */
function useProjectInfoBar(
  projectId: string | undefined,
  agency: boolean,
): Record<string, ShellAppInfo> | undefined {
  const m = useMessages();
  const people = useQuery({
    queryKey: ["project-people", projectId],
    queryFn: () => client.projects.people({ projectId: projectId ?? "" }),
    enabled: projectId !== undefined && agency,
  });
  const count = people.data ? people.data.agency.length + people.data.clients.length : undefined;
  return useMemo(
    () =>
      projectId && agency
        ? {
            [projectInfoModule.id]: {
              subtitle: m["web.apps.projectInfo.subtitle"](),
              ...(count === undefined ? {} : { counts: { people: count } }),
            },
          }
        : undefined,
    [projectId, agency, count, m],
  );
}

/** The organization's projects as icons, and the tile that makes the next one (boards FinOrg, FinOrgPremierJour). */
function useProjectIcons(options: {
  projects: DeskProject[] | undefined;
  canManage: boolean;
  onOpen(id: string): void;
  onNew(): void;
}): ShellProjects | undefined {
  const m = useMessages();
  const { projects, canManage, onOpen, onNew } = options;
  if (!projects) return undefined;
  return {
    items: projects.map((project) => ({
      id: project.id,
      name: project.name,
      color: project.color,
      detail: projectLine(m, project),
    })),
    onOpen,
    ...(canManage ? { onNew } : {}),
  };
}

/** Opens an app's window on a page, once, as soon as the desktop that holds it is there. */
function Landing({ appKey, path, done }: { appKey: string; path: string; done(): void }) {
  const { openApp } = useShell();
  useEffect(() => {
    openApp(appKey, path);
    done();
  }, [openApp, appKey, path, done]);
  return null;
}

/**
 * The person's desktop: a client's own (KO-306), or the agency's. Which one is the server's call (`desktop.get`, from her
 * grants); the organization's role only tells who may be on the client side, and the client's desktop hands over to the
 * agency's when the server says she is not.
 */
export function Desktop({ me }: { me: Me }) {
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const client = organization?.role === "client" || organization?.role === "business";
  return client ? (
    <ClientDesktop me={me} team={<TeamDesktop me={me} />} />
  ) : (
    <TeamDesktop me={me} />
  );
}

/** The operation that changes the version the person's desktop follows (KO-603), and so the project's badge. */
const FOLLOW = "versions.follow";

function TeamDesktop({ me }: { me: Me }) {
  const locale = useLocale();
  const m = useMessages();
  const workspace = useWorkspaceModules();
  const translate = useTranslate(workspace.catalogs);
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });
  const { data: projects } = useQuery(orpc.projects.list.queryOptions());
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  const projectId = search.p;
  const notifications = useNotifications(workspace.catalogs);
  // What a module's windows and widgets show of the project is read again when one says it changed (KO-407), or
  // when someone else did.
  const [listeners] = useState(() => new Set<() => void>());
  const tellListeners = useCallback(() => {
    for (const listener of listeners) listener();
  }, [listeners]);
  // A module's own event (a drawing's step, KO-804) makes the windows read again too, through the shared reads
  // (KO-1280): only what the events made stale is fetched.
  const dependents = useMemo(() => dependentsOf(workspace.modules), [workspace.modules]);
  const projectChanged = useProjectEvents(
    projectId,
    notifications.arrive,
    tellListeners,
    dependents,
  );
  const connection = useConnection();
  const switchOrganization = useSwitchOrganization();
  const firstProject = projects?.[0];
  const orgData = useOrganizationData(me, {
    projectCount: projects?.length,
    canManage,
    inProject: projectId !== undefined,
    ...(firstProject
      ? {
          firstProject: {
            name: firstProject.name,
            open: () => void navigate({ search: { p: firstProject.id } }),
          },
        }
      : {}),
  });
  const account = useAccount(me, {
    switchOrganization: (id) => void switchOrganization(id),
    agentsApp: settingsModule.id,
    kind: "team",
    people: orgData.team?.count,
  });
  const [appearance, setAppearance] = usePersonSetting(appearanceKey(me.user.id), parseAppearance);
  const moduleSearch = useModuleSearch(projectId, workspace.catalogs);
  const sync = useProjectSync(projectId, syncModule.id);
  const state: OrgState =
    projects === undefined
      ? "loading"
      : projects.length === 0 && canManage
        ? "first"
        : orgData.welcome
          ? "welcome"
          : "busy";
  const project = projects?.find((item) => item.id === projectId);
  // The version the person's desktop follows (KO-603): `projects.list` tells the agency's roles that one.
  const followedVersion = project?.version ?? undefined;
  // The Framing tile stays on the current version (board FinParBureauV2); the card, "À décider" and Versions follow.
  const framing = useFramingTile(projectId, workspace.modules, translate);
  const deskVersions = useDeskVersions(projectId, workspace.modules);
  // At stage acceptance, the Recette and Tickets tiles say where the campaign stands (KO-1012).
  const acceptanceTiles = useAcceptanceTiles(
    projectId,
    followedVersion,
    project?.stage ?? undefined,
    workspace.modules,
    translate,
  );
  const { modules, can } = useDesktopModules({
    projectId,
    canManage,
    state,
    workspace: workspace.modules,
    refused: framing.hidden ? "framing.read" : undefined,
  });
  // After the open button, or a click on the project's name: Project info on the page asked, once the project's apps
  // are there.
  const [landing, setLanding] = useState<{ project: string; path: string } | undefined>(undefined);
  const openInfo = projectId ? () => setLanding({ project: projectId, path: "/" }) : undefined;
  const queryClient = useQueryClient();
  // After a version is followed, opened or moves: the badge, its menu, the tiles and the module widgets read again.
  // Every shared read, the Framing tile's and the badge's menu among them, once each whoever asks, with the events the
  // change sends (KO-1280).
  const refresh = useCallback(() => projectChanged(), [projectChanged]);
  const openVersions = (page: string) => {
    const keys = (search.w ?? "").split(",").filter((key) => key && key !== VERSIONS);
    void setWindows({ w: [...keys, VERSIONS].join(","), f: VERSIONS, at: page });
  };
  const versionLine = useCallback(
    (version: string, state: string) => m["web.project.line"]({ version, stage: state }),
    [m],
  );
  const followedBadge = useFollowedBadge(translate, deskVersions, versionLine);
  const breadcrumb = useBreadcrumb(
    me,
    projects,
    projectId,
    openInfo,
    deskVersions && projectId
      ? {
          menu: versionMenuOf(translate, deskVersions, {
            follow: (version) =>
              void callOperation(FOLLOW, { projectId, version }).then(
                () => projectChanged({ badge: true }),
                () => projectChanged({ badge: true }),
              ),
            open: openVersions,
          }),
          badge: followedBadge,
        }
      : undefined,
  );
  const catalog = useMemo(() => desktopCatalog(modules, { can }), [modules, can]);
  const appStatus = useMemo(() => {
    if (!projectId) return undefined;
    const status = appStatusOf(
      project,
      catalog.apps.map((entry) => entry.key),
    );
    if (framing.line) status[FRAMING] = { ...status[FRAMING], line: framing.line };
    const versionsTile = deskVersions ? versionsTileOf(translate, deskVersions) : undefined;
    if (versionsTile) status[VERSIONS] = { ...status[VERSIONS], ...versionsTile };
    for (const [key, line] of Object.entries(acceptanceTiles)) {
      status[key] = { ...status[key], ...line };
    }
    return status;
  }, [projectId, project, catalog, framing.line, deskVersions, translate, acceptanceTiles]);
  const projectBar = useProjectInfoBar(projectId, true);
  const ideaBar = useIdeaBar(projectId, modules, true);
  // The Team's sidebar counts the agency's people (board FinEquipeMembres); the organization's desktop has no project.
  const teamCount = projectId ? undefined : orgData.team?.count;
  const teamBar = useMemo(
    () => (teamCount === undefined ? undefined : { team: { counts: { members: teamCount } } }),
    [teamCount],
  );
  const appInfo = useMemo(
    () =>
      projectBar || ideaBar || teamBar ? { ...projectBar, ...ideaBar, ...teamBar } : undefined,
    [projectBar, ideaBar, teamBar],
  );
  // The new project app is a dialog over the desktop, not a window: whatever opens it lands on the dialog (KO-106).
  const setWindows = (next: WindowsParams, options?: { readonly replace?: boolean }) => {
    const keys = (next.w ?? "").split(",").filter(Boolean);
    const asksDialog = keys.includes(newProjectModule.id);
    const rest = keys.filter((key) => key !== newProjectModule.id);
    const focused = next.f === newProjectModule.id ? rest.at(-1) : next.f;
    return navigate({
      replace: options?.replace === true,
      search: (prev) => ({
        ...prev,
        w: rest.length > 0 ? rest.join(",") : undefined,
        f: rest.length > 0 ? focused : undefined,
        at: next.at,
        ...(asksDialog ? { np: "new" } : {}),
      }),
    });
  };
  const dropPage = useCallback(
    () => void navigate({ search: (prev) => ({ ...prev, at: undefined }), replace: true }),
    [navigate],
  );
  useDropStrayPage(search, modules, workspace.settled, dropPage);
  // What module windows ask of the app: the open project and the operations of their module (KO-202).
  const proposalLabels = useProposalLabels();
  const proposalErrorText = useProposalErrorText();
  // The conversation a window asks Koklo's panel to show (KO-405); the count asks again for the same one.
  const [shown, setShown] = useState<{ id: string; times: number }>();
  const showConversation = useCallback(
    (id: string) => setShown((last) => ({ id, times: (last?.times ?? 0) + 1 })),
    [],
  );
  const host = useMemo<ModuleHost>(
    () => ({
      projectId,
      ...(followedVersion ? { version: followedVersion } : {}),
      call: <Output,>(operationId: string, input: unknown) =>
        // What the window reads next of the same module is fresh, not the answer kept from before (KO-1280).
        callOperation<Output>(operationId, input).finally(() => {
          void markModuleReadsStale(queryClient, operationId);
          // The version followed is the project's badge, which `projects.list` gives.
          if (operationId === FOLLOW)
            void queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
        }),
      read: <Output,>(operationId: string, input: unknown) =>
        sharedRead<Output>(queryClient, operationId, input),
      can,
      errorOf: operationErrorOf,
      proposalLabels,
      proposalErrorText,
      showConversation,
      // The version's state may have moved (submitted to the client, KO-506), or another is followed (KO-603): the
      // badge, its menu and the tiles read again.
      changed: refresh,
      onChanged: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      // The person is no longer in the organization: who is signed in is read again, and the gate takes it from there.
      leftOrganization: () => void queryClient.invalidateQueries(),
    }),
    [
      projectId,
      followedVersion,
      can,
      proposalLabels,
      proposalErrorText,
      queryClient,
      showConversation,
      listeners,
      refresh,
    ],
  );
  const context: DesktopContextValue = {
    projectId,
    me,
    canManage,
    openProject: (id) => navigate({ search: { p: id, w: "features" } }),
  };
  const openCreated = (created: { id: string; client: boolean }) => {
    setLanding(created.client ? undefined : { project: created.id, path: "/people" });
    return navigate({ search: { p: created.id } });
  };
  const projectIcons = useProjectIcons({
    projects,
    canManage,
    onOpen: (id) => void navigate({ search: { p: id } }),
    onNew: () =>
      setWindows({ w: organizationNewProjectModule.id, f: organizationNewProjectModule.id }),
  });

  return (
    <DesktopContext.Provider value={context}>
      <OrgDataProvider value={orgData}>
        <Shell
          locale={locale}
          modules={modules}
          host={host}
          translate={translate}
          can={can}
          {...(projectId ? {} : { happened: noEventsYet })}
          windows={{ w: search.w, f: search.f, at: search.at }}
          onWindowsChange={setWindows}
          personId={me.user.id}
          settingsApp={settingsModule.id}
          breadcrumb={breadcrumb}
          sync={sync}
          notifications={notifications}
          account={account}
          search={moduleSearch}
          {...(appStatus ? { appStatus } : {})}
          {...(appInfo ? { appInfo } : {})}
          searchScope={
            projects?.find((project) => project.id === projectId)?.name ?? organization?.name
          }
          theme={appearance}
          onThemeChange={setAppearance}
          connection={connection}
          {...(projectId || !projectIcons ? {} : { projects: projectIcons })}
          koklo={
            organization?.hasAiKey === false ? (
              <NeedsKey
                canManage={canManage}
                onAdd={() => setWindows({ w: settingsModule.id, f: settingsModule.id })}
              />
            ) : (
              (panel) =>
                panel.projectId ? (
                  <KokloChat
                    panel={panel}
                    show={shown}
                    onChanged={host.changed}
                    projectId={panel.projectId}
                    version={
                      projects?.find((item) => item.id === panel.projectId)?.version ?? undefined
                    }
                  />
                ) : (
                  <NoProject />
                )
            )
          }
        >
          {landing && projectId === landing.project ? (
            <Landing
              appKey={projectInfoModule.id}
              path={landing.path}
              done={() => setLanding(undefined)}
            />
          ) : null}
          {canManage && organization ? (
            <NewProjectDialog
              target={search.np}
              organization={{ name: organization.name, slug: organization.slug }}
              onTarget={(np) => navigate({ search: (prev) => ({ ...prev, np }) })}
              onOpen={(created) => void openCreated(created)}
            />
          ) : null}
        </Shell>
      </OrgDataProvider>
    </DesktopContext.Provider>
  );
}
