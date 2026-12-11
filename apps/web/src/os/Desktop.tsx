import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useEffect } from "react";
import { ConflictsApp } from "../apps/ConflictsApp.tsx";
import { FeaturesApp } from "../apps/FeaturesApp.tsx";
import { devUser, orpc } from "../lib/api.ts";
import { useProjectEvents } from "../lib/events.ts";
import { SyncIndicator } from "./SyncIndicator.tsx";
import { Window } from "./Window.tsx";

/** Apps du bureau. Chaque app est un composant ; les autres livrables s'ajouteront ici, un par un. */
const APPS = {
  fonctionnel: {
    title: "Fonctionnel",
    glyph: "F",
    render: (projectId: string) => <FeaturesApp projectId={projectId} />,
  },
  synchro: {
    title: "Synchronisation",
    glyph: "S",
    render: (projectId: string) => <ConflictsApp projectId={projectId} />,
  },
} as const;
type AppId = keyof typeof APPS;
const isApp = (id: string): id is AppId => id in APPS;

export function Desktop() {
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

  useEffect(() => {
    if (projects && projects.length > 0 && !search.p && projectId)
      navigate({ search: (prev) => ({ ...prev, p: projectId }), replace: true });
  }, [projects, search.p, projectId, navigate]);

  if (projects && projects.length === 0) return <ProjectSetup />;

  return (
    <div className="desktop">
      <header className="menubar">
        <strong className="brand">Koklo</strong>
        {projects && projects.length > 1 ? (
          <select
            value={projectId}
            onChange={(event) => navigate({ search: { p: event.target.value } })}
            aria-label="Projet"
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
        <span className="spacer" />
        {projectId && (
          <SyncIndicator projectId={projectId} onOpenConflicts={() => launch("synchro")} />
        )}
        <span className="muted">{devUser()}</span>
      </header>

      <nav className="dock" aria-label="Apps">
        {(Object.keys(APPS) as AppId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={`app-icon${open.includes(id) ? " is-open" : ""}`}
            onClick={() => launch(id)}
          >
            <span className="app-glyph" aria-hidden="true">
              {APPS[id].glyph}
            </span>
            <span>{APPS[id].title}</span>
          </button>
        ))}
      </nav>

      {projectId &&
        open.map((id, index) => (
          <Window
            key={id}
            id={id}
            index={index}
            title={APPS[id].title}
            focused={id === focused}
            z={id === focused ? 100 : 10 + index}
            onFocus={() => id !== focused && setWindows(open, id)}
            onClose={() => close(id)}
          >
            {APPS[id].render(projectId)}
          </Window>
        ))}
    </div>
  );
}

function ProjectSetup() {
  const queryClient = useQueryClient();
  const create = useMutation(
    orpc.projects.create.mutationOptions({ onSuccess: () => void queryClient.invalidateQueries() }),
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      name: String(form.get("name")),
      repoOwner: String(form.get("owner")),
      repoName: String(form.get("repo")),
      branch: "main",
      specPath: "spec",
    });
  };
  return (
    <main className="setup">
      <form className="card stack" onSubmit={submit}>
        <h1>Premier projet</h1>
        <p className="muted">Koklo enregistre la spec en base et la synchronise avec ce dépôt.</p>
        <label className="field">
          <span>Nom du projet</span>
          <input name="name" required defaultValue="Démo" />
        </label>
        <div className="row">
          <label className="field">
            <span>Propriétaire du dépôt</span>
            <input name="owner" required defaultValue="acme" />
          </label>
          <label className="field">
            <span>Dépôt</span>
            <input name="repo" required defaultValue="demo" />
          </label>
        </div>
        <button type="submit" className="button" disabled={create.isPending}>
          Créer le projet
        </button>
      </form>
    </main>
  );
}
