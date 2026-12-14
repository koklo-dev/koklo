import type { Me } from "@koklo/contract";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { ConflictsApp } from "../apps/conflicts-app.tsx";
import { FeaturesApp } from "../apps/features-app.tsx";
import { ProjectSetupApp } from "../apps/project-setup-app.tsx";
import { SettingsApp } from "../apps/settings-app.tsx";
import { orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useProjectEvents } from "../lib/events.ts";
import { useMessages, type WebMessageKey } from "../lib/i18n.tsx";
import { SyncIndicator } from "./sync-indicator.tsx";
import { Window } from "./window.tsx";

type AppContext = {
  projectId: string | undefined;
  me: Me;
  canManage: boolean;
  openProject: (id: string) => void;
};

/** Apps du bureau. Chaque app est un composant ; les autres livrables s'ajouteront ici, un par un. */
const APPS: Record<
  string,
  {
    title: WebMessageKey;
    glyph: WebMessageKey;
    dock: boolean;
    needsProject: boolean;
    render: (ctx: AppContext) => ReactNode;
  }
> = {
  fonctionnel: {
    title: "web.apps.features.title",
    glyph: "web.apps.features.glyph",
    dock: true,
    needsProject: true,
    render: ({ projectId }) => <FeaturesApp projectId={projectId as string} />,
  },
  synchro: {
    title: "web.apps.sync.title",
    glyph: "web.apps.sync.glyph",
    dock: true,
    needsProject: true,
    render: ({ projectId }) => <ConflictsApp projectId={projectId as string} />,
  },
  settings: {
    title: "web.apps.settings.title",
    glyph: "web.apps.settings.glyph",
    dock: true,
    needsProject: false,
    render: ({ me }) => <SettingsApp me={me} />,
  },
  projet: {
    title: "web.apps.newProject.title",
    glyph: "web.apps.newProject.glyph",
    dock: false,
    needsProject: false,
    render: ({ canManage, openProject }) => (
      <ProjectSetupApp canManage={canManage} onCreated={openProject} />
    ),
  },
};
type AppId = string;
const isApp = (id: string): id is AppId => id in APPS;

export function Desktop({ me }: { me: Me }) {
  const m = useMessages();
  const appText = (id: AppId, part: "title" | "glyph") => {
    const key = APPS[id]?.[part];
    return key ? m[key]() : id;
  };
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });
  const { data: projects } = useQuery(orpc.projects.list.queryOptions());
  const projectId = search.p ?? projects?.[0]?.id;
  useProjectEvents(projectId);

  const open = (search.w ?? "").split(",").filter(isApp);
  const focused = search.f && isApp(search.f) ? search.f : open.at(-1);
  const setWindows = (next: AppId[], focus?: AppId) =>
    navigate({
      search: (prev) => ({ ...prev, w: next.length ? next.join(",") : undefined, f: focus }),
    });
  const launch = (id: AppId) => setWindows(open.includes(id) ? open : [...open, id], id);
  const close = (id: AppId) => setWindows(open.filter((item) => item !== id));
  const queryClient = useQueryClient();
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const canManage = organization?.role === "owner" || organization?.role === "admin";
  const context: AppContext = {
    projectId,
    me,
    canManage,
    openProject: (id) => navigate({ search: { p: id, w: "fonctionnel" } }),
  };
  const switchOrganization = async (organizationId: string) => {
    await authClient.organization.setActive({ organizationId });
    await navigate({ search: {} });
    await queryClient.invalidateQueries();
  };

  useEffect(() => {
    if (projects && projects.length > 0 && !search.p && projectId)
      navigate({ search: (prev) => ({ ...prev, p: projectId }), replace: true });
  }, [projects, search.p, projectId, navigate]);

  if (projects && projects.length === 0 && !open.includes("projet") && !open.includes("settings")) {
    return (
      <main className="setup">
        <section className="card signin stack">
          <h1>{m["web.desktop.firstProject"]()}</h1>
          {APPS.projet?.render(context)}
          <button type="button" className="link" onClick={() => launch("settings")}>
            {m["web.desktop.openSettings"]()}
          </button>
        </section>
      </main>
    );
  }

  return (
    <div className="desktop">
      <header className="menubar">
        <strong className="brand">{m["web.brand.name"]()}</strong>
        {me.organizations.length > 1 ? (
          <select
            value={me.activeOrganizationId ?? ""}
            onChange={(event) => void switchOrganization(event.target.value)}
            aria-label={m["web.desktop.organization"]()}
          >
            {me.organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="muted">{organization?.name}</span>
        )}
        {projects && projects.length > 1 ? (
          <select
            value={projectId}
            onChange={(event) => navigate({ search: { p: event.target.value } })}
            aria-label={m["web.desktop.project"]()}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{projects?.[0]?.name}</span>
        )}
        {canManage && (
          <button
            type="button"
            className="button-quiet menubar-button"
            onClick={() => launch("projet")}
            aria-label={appText("projet", "title")}
            title={appText("projet", "title")}
          >
            {appText("projet", "glyph")}
          </button>
        )}
        <span className="spacer" />
        {projectId && (
          <SyncIndicator projectId={projectId} onOpenConflicts={() => launch("synchro")} />
        )}
        <button
          type="button"
          className="button-quiet menubar-button"
          onClick={() => launch("settings")}
          title={appText("settings", "title")}
        >
          {me.user.name}
        </button>
      </header>

      <nav className="dock" aria-label={m["web.desktop.dock"]()}>
        {Object.keys(APPS)
          .filter((id) => APPS[id]?.dock && (projectId || !APPS[id]?.needsProject))
          .map((id) => (
            <button
              key={id}
              type="button"
              className={`app-icon${open.includes(id) ? " is-open" : ""}`}
              onClick={() => launch(id)}
            >
              <span className="app-glyph" aria-hidden="true">
                {appText(id, "glyph")}
              </span>
              <span>{appText(id, "title")}</span>
            </button>
          ))}
      </nav>

      {open
        .filter((id) => projectId || !APPS[id]?.needsProject)
        .map((id, index) => (
          <Window
            key={id}
            id={id}
            index={index}
            title={appText(id, "title")}
            focused={id === focused}
            z={id === focused ? 100 : 10 + index}
            onFocus={() => id !== focused && setWindows(open, id)}
            onClose={() => close(id)}
          >
            {APPS[id]?.render(context)}
          </Window>
        ))}
    </div>
  );
}
