import type { Project } from "@koklo/contract";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import type { ProjectServices } from "./services.ts";

const desktop = { projectId: "p1", canManage: true };
vi.mock("../os/desktop-context.tsx", () => ({ useDesktop: () => desktop }));
// The sync line reads `sync.status` through the real client otherwise: answer it here.
vi.mock("../lib/api.ts", () => ({
  orpc: {
    projects: {
      list: {
        key: () => ["projects", "list"],
        queryOptions: () => ({ queryKey: ["projects", "list"] }),
      },
    },
    sync: {
      status: {
        queryOptions: () => ({
          queryKey: ["sync"],
          queryFn: async () => ({
            status: "idle",
            pending: 0,
            conflicts: 0,
            committedSha: "abcdef0123",
            lastError: null,
            retryAt: null,
            repo: { owner: "atelier", name: "portail", branch: "main" },
          }),
        }),
      },
    },
  },
}));

const { ProjectServicesProvider } = await import("./services.ts");
const { default: ProjectInfoWindow } = await import("./project-info-window.tsx");

const PROJECT: Project = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Portail de réservation",
  repoOwner: "atelier",
  repoName: "portail",
  branch: "main",
  description: "Réserver une salle en deux clics",
  contentLocale: "fr",
  color: "#5b3fd9",
  version: "0.1.0",
  stage: "framing",
};

function api(overrides: Partial<ProjectServices> = {}): ProjectServices {
  return {
    github: async () => ({ mode: "local", configured: true, installations: [] }),
    repos: async () => [],
    create: async () => PROJECT,
    status: async () => {
      throw new Error("not used");
    },
    retry: async () => undefined,
    people: async () => ({ agency: [], clients: [] }),
    inviteClient: async () => {
      throw new Error("not used");
    },
    resendInvitation: async () => undefined,
    cancelClientInvitation: async () => undefined,
    removeClient: async () => undefined,
    project: async () => PROJECT,
    update: vi.fn(async (input) => ({
      ...PROJECT,
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.description === undefined ? {} : { description: input.description }),
    })),
    ...overrides,
  };
}

function overview(services: ProjectServices) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <LocaleProvider locale="fr">
      <QueryClientProvider client={client}>
        <ProjectServicesProvider value={services}>
          <ProjectInfoWindow
            appKey="project-info"
            path="/"
            params={{}}
            navigate={() => undefined}
          />
        </ProjectServicesProvider>
      </QueryClientProvider>
    </LocaleProvider>,
  );
}

afterEach(() => {
  cleanup();
  desktop.canManage = true;
});

describe("Project info, Aperçu (KO-107)", () => {
  it("shows the name, the sentence, the repository and where the sync stands", async () => {
    overview(api());
    expect(await screen.findByText("Portail de réservation")).toBeTruthy();
    expect(screen.getByText("Réserver une salle en deux clics")).toBeTruthy();
    expect(screen.getByText("atelier/portail, branche main")).toBeTruthy();
    expect(await screen.findByText(/À jour/)).toBeTruthy();
  });

  it("offers the edit to who manages the project only", async () => {
    desktop.canManage = false;
    overview(api());
    await screen.findByText("Portail de réservation");
    expect(screen.queryByRole("button", { name: "Modifier" })).toBeNull();
  });

  it("edits the name and the sentence, says it was saved and gives the keyboard back to the button", async () => {
    const services = api();
    overview(services);
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    const name = screen.getByRole("textbox", { name: "Nom du projet" }) as HTMLInputElement;
    expect(document.activeElement).toBe(name);
    fireEvent.change(name, { target: { value: "  Portail  " } });
    fireEvent.change(screen.getByRole("textbox", { name: "L’idée en une phrase" }), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(services.update).toHaveBeenCalledWith({
        projectId: PROJECT.id,
        name: "  Portail  ",
        description: null,
      }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("Modifications enregistrées");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Modifier" })),
    );
  });

  it("sends only what changed, and nothing when nothing did", async () => {
    const services = api();
    overview(services);
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nom du projet" }), {
      target: { value: "Portail" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(services.update).toHaveBeenCalledWith({ projectId: PROJECT.id, name: "Portail" }),
    );
    cleanup();
    const untouched = api();
    overview(untouched);
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Modifier" })).toBeTruthy());
    expect(untouched.update).not.toHaveBeenCalled();
  });

  it("names a missing name under the field and does not send", async () => {
    const services = api();
    overview(services);
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    const name = screen.getByRole("textbox", { name: "Nom du projet" });
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Donnez un nom");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name);
    expect(services.update).not.toHaveBeenCalled();
  });

  it("says what the server refused under its field, and keeps the general message for the rest", async () => {
    const refused = new ORPCError("BAD_REQUEST", {
      data: { key: "kit.error.invalidInput", params: { fields: "description" } },
    });
    const update = vi.fn().mockRejectedValueOnce(refused).mockRejectedValueOnce(new Error("down"));
    overview(api({ update }));
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    const idea = screen.getByRole("textbox", { name: "L’idée en une phrase" });
    fireEvent.change(idea, { target: { value: "Une autre phrase" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(document.activeElement).toBe(idea));
    expect((await screen.findByRole("alert")).textContent).toContain("500 caractères");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("n’ont pas pu être enregistrées"),
    );
  });

  it("closes the form without changing anything", async () => {
    const services = api();
    overview(services);
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Portail de réservation")).toBeTruthy();
    expect(services.update).not.toHaveBeenCalled();
  });
});
