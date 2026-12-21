import type { Project, ProjectCreationStatus, ProjectPeople } from "@koklo/contract";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import type { ProjectServices } from "./services.ts";

/** The new project window (KO-106): the form, the steps the worker takes, the retry button and the open button. */

vi.mock("../lib/api.ts", () => ({
  client: {},
  orpc: { projects: { list: { key: () => ["projects", "list"] } } },
}));
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useShell: () => ({ layer: null }),
}));
vi.mock("../os/desktop-context.tsx", () => ({
  useDesktop: () => ({ projectId: "p1", canManage: true }),
}));

const { NewProjectDialog } = await import("./new-project-dialog.tsx");
const { ProjectServicesProvider } = await import("./services.ts");
const { default: ProjectInfoWindow } = await import("./project-info-window.tsx");

const PROJECT: Project = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Portail",
  repoOwner: "atelier",
  repoName: "portail",
  branch: "main",
  description: null,
  contentLocale: "fr",
  color: "#5b3fd9",
  version: "0.1.0",
  stage: "idea",
};

const status = (state: ProjectCreationStatus["state"], client: boolean): ProjectCreationStatus => ({
  projectId: PROJECT.id,
  name: "Portail",
  state,
  steps: [
    { id: "project", state: "done" },
    {
      id: "repository",
      state: state === "done" ? "done" : state === "failed" ? "failed" : "running",
    },
    { id: "spec", state: state === "done" ? "done" : "waiting" },
    { id: "client", state: state === "done" ? "done" : "waiting" },
  ],
  failure: state === "failed" ? { step: "repository", code: "unavailable" } : null,
  repo: { owner: "atelier", name: "portail", branch: "main" },
  mode: "create",
  idea: true,
  stalled: false,
  client: client ? { name: "Marie Lefèvre", email: "marie@example.com", invited: true } : null,
});

function services(overrides: Partial<ProjectServices> = {}): ProjectServices {
  return {
    github: async () => ({
      mode: "github",
      configured: true,
      installations: [{ installationId: 1, accountLogin: "atelier" }],
    }),
    repos: async () => [],
    create: vi.fn(async () => PROJECT),
    status: async () => status("running", false),
    retry: vi.fn(async () => undefined),
    people: async () => ({ agency: [], clients: [] }),
    inviteClient: vi.fn(async () => {
      throw new Error("not used");
    }),
    resendInvitation: vi.fn(async () => undefined),
    cancelClientInvitation: vi.fn(async () => undefined),
    removeClient: vi.fn(async () => undefined),
    project: async () => PROJECT,
    update: vi.fn(async () => PROJECT),
    ...overrides,
  };
}

function open(
  target: string | undefined,
  api: ProjectServices,
  handlers: {
    onTarget?: (next: string | undefined) => void;
    onOpen?: (project: unknown) => void;
  } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (current: string | undefined) => (
    <LocaleProvider locale="fr">
      <QueryClientProvider client={client}>
        <ProjectServicesProvider value={api}>
          <NewProjectDialog
            target={current}
            organization={{ name: "Atelier", slug: "atelier" }}
            onTarget={handlers.onTarget ?? (() => undefined)}
            onOpen={handlers.onOpen ?? (() => undefined)}
          />
        </ProjectServicesProvider>
      </QueryClientProvider>
    </LocaleProvider>
  );
  const view = render(tree(target));
  return { retarget: (next: string | undefined) => view.rerender(tree(next)) };
}

/** The error the API answers when it refuses an input: the paths of the fields, never their values. */
const refusedFields = (fields: string) =>
  new ORPCError("BAD_REQUEST", {
    data: { key: "kit.error.invalidInput", params: { fields } },
  });

afterEach(cleanup);

describe("the form", () => {
  it("opens with the keyboard on the name, and names what is missing instead of sending", async () => {
    const api = services();
    open("new", api);
    const dialog = await screen.findByRole("dialog", { name: "Nouveau projet" });
    const name = within(dialog).getByLabelText("Nom du projet");
    await waitFor(() => expect(document.activeElement).toBe(name));
    fireEvent.click(within(dialog).getByRole("button", { name: "Créer le projet" }));
    expect(await within(dialog).findByText("Donnez un nom au projet.")).toBeTruthy();
    expect(document.activeElement).toBe(name);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("asks for the client's address when only her name is given", async () => {
    const api = services();
    open("new", api);
    const dialog = await screen.findByRole("dialog", { name: "Nouveau projet" });
    fireEvent.change(within(dialog).getByLabelText("Nom du projet"), {
      target: { value: "Portail" },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Le client/), { target: { value: "Marie" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Créer le projet" }));
    expect(
      await within(dialog).findByText("Cette adresse e-mail ne semble pas valable."),
    ).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByLabelText("E-mail du client"));
    expect(api.create).not.toHaveBeenCalled();
  });

  it("creates the project with the repository Koklo makes, then follows its creation", async () => {
    const api = services();
    const onTarget = vi.fn();
    open("new", api, { onTarget });
    const dialog = await screen.findByRole("dialog", { name: "Nouveau projet" });
    fireEvent.change(within(dialog).getByLabelText("Nom du projet"), {
      target: { value: "  Portail  " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Créer le projet" }));
    await waitFor(() => expect(onTarget).toHaveBeenCalledWith(PROJECT.id));
    expect(api.create).toHaveBeenCalledWith({
      name: "Portail",
      description: null,
      client: null,
      repository: { mode: "create", installationId: null },
    });
  });
});

describe("what the server refuses", () => {
  it("says it under the field it is about, with no generic message", async () => {
    const api = services({
      create: vi.fn(async () => {
        throw refusedFields("description,client.email");
      }),
    });
    open("new", api);
    const dialog = await screen.findByRole("dialog", { name: "Nouveau projet" });
    fireEvent.change(within(dialog).getByLabelText("Nom du projet"), {
      target: { value: "Portail" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Créer le projet" }));
    expect(await within(dialog).findByText(/Cette phrase n’a pas pu être gardée/)).toBeTruthy();
    expect(within(dialog).getByText("Cette adresse e-mail ne semble pas valable.")).toBeTruthy();
    expect(within(dialog).queryByText(/Rien n’est perdu/)).toBeNull();
    // The keyboard goes to the first field the server refused: the sentence comes before the client.
    expect(document.activeElement).toBe(within(dialog).getByLabelText(/^L’idée en une phrase/));
  });

  it("keeps the general message for a failure that is no field's", async () => {
    open(
      "new",
      services({
        create: vi.fn(async () => {
          throw new Error("network");
        }),
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Nouveau projet" });
    fireEvent.change(within(dialog).getByLabelText("Nom du projet"), {
      target: { value: "Portail" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Créer le projet" }));
    expect(await within(dialog).findByText(/Rien n’est perdu/)).toBeTruthy();
  });
});

describe("the steps", () => {
  it("lists them while the worker runs, with each state said in words", async () => {
    open(PROJECT.id, services());
    const list = await screen.findByRole("list", { name: "Étapes de la création" });
    expect(within(list).getByText(/Dépôt GitHub créé/).textContent).toContain("En cours");
    expect(within(list).getByText(/Projet créé/).textContent).toContain("Terminé");
    // No client was named: three steps, not four.
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("flags the failed step with a way to retry, and keeps what was done", async () => {
    const retry = vi.fn(async () => undefined);
    open(PROJECT.id, services({ status: async () => status("failed", false), retry }));
    const button = await screen.findByRole("button", { name: "Réessayer" });
    expect(screen.getByText("GitHub ne répond pas. Rien n’est perdu.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button));
    fireEvent.click(button);
    await waitFor(() => expect(retry).toHaveBeenCalledWith(PROJECT.id));
  });

  it('ends on "Ouvrir le projet", which gets the keyboard, and says whether a client was named', async () => {
    const onOpen = vi.fn();
    open(PROJECT.id, services({ status: async () => status("done", true) }), { onOpen });
    const button = await screen.findByRole("button", { name: /Ouvrir le projet/ });
    expect(screen.getByText("Portail est prêt")).toBeTruthy();
    expect(screen.getByText("Marie pourra écrire l’idée avec vous")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button));
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledWith({ id: PROJECT.id, client: true });
  });

  it("stops asking for the status once the window is closed", async () => {
    const asked = vi.fn(async () => status("running", false));
    const view = open(PROJECT.id, services({ status: asked }));
    await screen.findByRole("list", { name: "Étapes de la création" });
    view.retarget(undefined);
    const before = asked.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(asked.mock.calls.length).toBe(before);
  });

  it("offers the retry when the creation has not moved for a long time", async () => {
    const retry = vi.fn(async () => undefined);
    open(
      PROJECT.id,
      services({ status: async () => ({ ...status("running", false), stalled: true }), retry }),
    );
    expect(await screen.findByText("La création prend plus de temps que prévu.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(retry).toHaveBeenCalledWith(PROJECT.id));
  });

  it("does not name GitHub when the repositories live on the disk", async () => {
    open(
      PROJECT.id,
      services({
        status: async () => status("failed", false),
        github: async () => ({ mode: "local", configured: false, installations: [] }),
      }),
    );
    expect(await screen.findByText("Le disque ne répond pas. Rien n’est perdu.")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Étapes de la création" });
    expect(within(list).getByText(/^Dépôt créé/)).toBeTruthy();
    expect(list.textContent).not.toContain("GitHub");
  });

  it("closes with Escape and leaves the creation running", async () => {
    const onTarget = vi.fn();
    open(PROJECT.id, services(), { onTarget });
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onTarget).toHaveBeenCalledWith(undefined);
  });
});

describe("Project info, Repository, Overview and errors", () => {
  function pageAt(path: string, api: ProjectServices) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <LocaleProvider locale="fr">
        <QueryClientProvider client={client}>
          <ProjectServicesProvider value={api}>
            <ProjectInfoWindow
              appKey="project-info"
              path={path}
              params={{}}
              navigate={() => undefined}
            />
          </ProjectServicesProvider>
        </QueryClientProvider>
      </LocaleProvider>,
    );
  }
  const forbidden = () =>
    new ORPCError("FORBIDDEN", { data: { key: "kit.error.forbidden", params: {} } });

  it("reads the repository from the project, never from the creation status", async () => {
    const creationStatus = vi.fn(async () => status("done", false));
    pageAt("/repository", services({ status: creationStatus }));
    expect(await screen.findByText("atelier/portail, branche main")).toBeTruthy();
    expect(creationStatus).not.toHaveBeenCalled();
  });

  it("says a page is not for her role when the call is refused, and never stays a skeleton", async () => {
    for (const path of ["/people", "/repository", "/"]) {
      cleanup();
      pageAt(
        path,
        services({
          people: async () => {
            throw forbidden();
          },
          project: async () => {
            throw forbidden();
          },
        }),
      );
      const alert = await screen.findByRole("alert");
      expect(alert.textContent, path).toContain("réservée à l’équipe de l’agence");
      expect(screen.queryByRole("button", { name: "Réessayer" }), path).toBeNull();
    }
  });

  it("offers to try again when the repository cannot be loaded", async () => {
    let attempts = 0;
    pageAt(
      "/repository",
      services({
        project: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error("down");
          return PROJECT;
        },
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("atelier/portail, branche main")).toBeTruthy();
  });
});

describe("Project info, Personnes", () => {
  const people = (clients: ProjectPeople["clients"]): ProjectPeople => ({
    agency: [
      { id: "a", name: "Awa Diallo", role: "owner" },
      { id: "b", name: "Léa Martin", role: "designer" },
    ],
    clients,
  });

  function page(api: ProjectServices) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <LocaleProvider locale="fr">
        <QueryClientProvider client={client}>
          <ProjectServicesProvider value={api}>
            <ProjectInfoWindow
              appKey="project-info"
              path="/people"
              params={{}}
              navigate={() => undefined}
            />
          </ProjectServicesProvider>
        </QueryClientProvider>
      </LocaleProvider>,
    );
  }

  it("says there is no client yet and lists the agency with its roles", async () => {
    page(services({ people: async () => people([]) }));
    expect(await screen.findByText("Pas encore de client sur ce projet.")).toBeTruthy();
    expect(screen.getByText("Propriétaire")).toBeTruthy();
    expect(screen.getByText("Designer")).toBeTruthy();
    // The button opens the invitation window (its own tests are in invite-client.test.tsx).
    fireEvent.click(screen.getByRole("button", { name: "Inviter un client" }));
    expect(await screen.findByRole("dialog", { name: "Inviter un client" })).toBeTruthy();
  });

  it("shows a client who has joined, and a failure with a way to try again", async () => {
    page(
      services({
        people: async () =>
          people([
            {
              name: "Marie Lefèvre",
              email: "marie@example.com",
              state: "joined",
              at: "2026-02-02T11:20:00.000Z",
              company: "Salon Lumière",
              role: "client",
              invitationId: null,
            },
          ]),
      }),
    );
    expect(await screen.findByText("A rejoint le projet")).toBeTruthy();
    expect(screen.getByText("marie@example.com · Salon Lumière")).toBeTruthy();
    cleanup();
    page(
      services({
        people: async () => {
          throw new Error("down");
        },
      }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });
});
