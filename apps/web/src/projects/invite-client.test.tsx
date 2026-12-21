import type { Project, ProjectClient, ProjectCreationStatus } from "@koklo/contract";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import type { ProjectServices } from "./services.ts";

/**
 * Inviting a client from Project info, People (KO-304, boards FinProjetInviterClient, FinProjetPersonnes,
 * FinProjetSombre): the window, what it refuses, the states of the client's line, and the creation's last step.
 */

vi.mock("../lib/api.ts", () => ({ client: {}, orpc: {} }));
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useShell: () => ({ layer: null }),
}));
vi.mock("../os/desktop-context.tsx", () => ({
  useDesktop: () => ({ projectId: "p1", canManage: true }),
}));

const { ProjectServicesProvider } = await import("./services.ts");
const { default: ProjectInfoWindow } = await import("./project-info-window.tsx");
const { CreationSteps } = await import("./creation-steps.tsx");

const PROJECT: Project = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Portail de réservation",
  repoOwner: "atelier",
  repoName: "portail",
  branch: "main",
  description: null,
  contentLocale: "fr",
  color: "#5b3fd9",
  version: "0.1.0",
  stage: "framing",
};

const MARIE: ProjectClient = {
  name: "Marie Lefèvre",
  email: "marie@salon-lumiere.fr",
  state: "invited",
  at: null,
  company: "Salon Lumière",
  role: "client",
  invitationId: "inv-1",
};

function services(overrides: Partial<ProjectServices> = {}): ProjectServices {
  return {
    github: async () => ({ mode: "local", configured: true, installations: [] }),
    repos: async () => [],
    create: async () => PROJECT,
    status: async () => {
      throw new Error("not used");
    },
    retry: async () => undefined,
    people: async () => ({ agency: [], clients: [] }),
    inviteClient: vi.fn(async () => MARIE),
    resendInvitation: vi.fn(async () => undefined),
    cancelClientInvitation: vi.fn(async () => undefined),
    removeClient: vi.fn(async () => undefined),
    project: async () => PROJECT,
    update: async () => PROJECT,
    ...overrides,
  };
}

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

afterEach(cleanup);

const refused = (
  code: "CONFLICT" | "BAD_REQUEST" | "TOO_MANY_REQUESTS",
  key: string,
  params = {},
) => new ORPCError(code, { data: { key, params } });

async function openWindow() {
  const trigger = await screen.findByRole("button", { name: "Inviter un client" });
  // A person clicks with the keyboard or the pointer on it: the focus is on it when the window opens.
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole("dialog", { name: "Inviter un client" });
}

function fill(window: HTMLElement, name: string, email: string, company: string) {
  fireEvent.change(within(window).getByLabelText("Nom"), { target: { value: name } });
  fireEvent.change(within(window).getByLabelText("E-mail"), { target: { value: email } });
  fireEvent.change(within(window).getByLabelText("Entreprise"), { target: { value: company } });
}

describe("the invitation window", () => {
  it("opens on the name, in the project, with the board's role choice and promise, and no word about spaces", async () => {
    page(services());
    const window = await openWindow();
    expect(within(window).getByText("Dans Portail de réservation")).toBeTruthy();
    expect(document.activeElement).toBe(within(window).getByLabelText("Nom"));
    const client = within(window).getByRole("radio", { name: /^Client/ });
    expect((client as HTMLInputElement).checked).toBe(true);
    expect(within(window).getByRole("radio", { name: /^Suivi/ })).toBeTruthy();
    expect(within(window).getByText(/Elle ne voit que ce projet/)).toBeTruthy();
    expect(within(window).getByText("Valable 7 jours")).toBeTruthy();
    expect(window.textContent?.toLowerCase()).not.toContain("espace");
  });

  it("names what is missing under the field and puts the keyboard there, instead of sending", async () => {
    const api = services();
    page(api);
    const window = await openWindow();
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    expect(api.inviteClient).not.toHaveBeenCalled();
    expect(within(window).getByText("Écrivez son nom.")).toBeTruthy();
    expect(within(window).getByText("Cette adresse e-mail ne semble pas valide.")).toBeTruthy();
    expect(within(window).getByText("Écrivez le nom de son entreprise.")).toBeTruthy();
    expect(document.activeElement).toBe(within(window).getByLabelText("Nom"));
    expect(within(window).getByLabelText("Nom").getAttribute("aria-invalid")).toBe("true");
  });

  it("sends the trimmed form with the role chosen, says what it is doing, then shows her line", async () => {
    let answer: (client: ProjectClient) => void = () => undefined;
    const inviteClient = vi.fn(
      () =>
        new Promise<ProjectClient>((resolve) => {
          answer = resolve;
        }),
    );
    let clients: ProjectClient[] = [];
    page(services({ inviteClient, people: async () => ({ agency: [], clients }) }));
    const window = await openWindow();
    fill(window, " Marie Lefèvre ", " marie@salon-lumiere.fr ", " Salon Lumière ");
    fireEvent.click(within(window).getByRole("radio", { name: /^Suivi/ }));
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    await waitFor(() =>
      expect(inviteClient).toHaveBeenCalledWith({
        projectId: "p1",
        name: "Marie Lefèvre",
        email: "marie@salon-lumiere.fr",
        company: "Salon Lumière",
        role: "business",
      }),
    );
    // While it goes: the button says so, and neither it nor Cancel does anything when pressed again (aria-disabled, not `disabled`).
    const sending = await within(window).findByRole("button", { name: "Envoi de l’invitation…" });
    expect(sending.getAttribute("aria-disabled")).toBe("true");
    expect(
      within(window).getByRole("button", { name: "Annuler" }).getAttribute("aria-disabled"),
    ).toBe("true");
    clients = [{ ...MARIE, role: "business" }];
    answer({ ...MARIE, role: "business" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("Code envoyé")).toBeTruthy();
    expect(screen.getByText("marie@salon-lumiere.fr · Salon Lumière")).toBeTruthy();
    // The role she was given, in the board's word for it.
    expect(screen.getByText(/· Suivi/)).toBeTruthy();
  });

  it("keeps the window open and says why when the address is refused", async () => {
    const inviteClient = vi.fn(async () => {
      throw refused("CONFLICT", "kit.error.clientAlreadyInvited", {
        email: "marie@salon-lumiere.fr",
      });
    });
    page(services({ inviteClient }));
    const window = await openWindow();
    fill(window, "Marie Lefèvre", "marie@salon-lumiere.fr", "Salon Lumière");
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    expect((await within(window).findByRole("alert")).textContent).toContain(
      "marie@salon-lumiere.fr a déjà une invitation en attente",
    );
    // Nothing was lost, and it can be tried again.
    expect((within(window).getByLabelText("Nom") as HTMLInputElement).value).toBe("Marie Lefèvre");
    expect(
      (within(window).getByRole("button", { name: "Envoyer l’invitation" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("places a field the server refused, and says a failure it cannot place", async () => {
    const inviteClient = vi
      .fn()
      .mockRejectedValueOnce(refused("BAD_REQUEST", "kit.error.invalidInput", { fields: "email" }))
      .mockRejectedValueOnce(new Error("network"));
    page(services({ inviteClient }));
    const window = await openWindow();
    fill(window, "Marie", "marie@salon-lumiere.fr", "Salon Lumière");
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    expect(
      await within(window).findByText("Cette adresse e-mail ne semble pas valide."),
    ).toBeTruthy();
    expect(document.activeElement).toBe(within(window).getByLabelText("E-mail"));
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    expect(
      (
        await within(window).findByText("L’invitation n’a pas pu être envoyée. Réessayez.")
      ).getAttribute("role"),
    ).toBe("alert");
  });

  it("starts empty again when it is opened another time, and gives the focus back to its button", async () => {
    page(services());
    const window = await openWindow();
    fill(window, "Marie", "m@x.fr", "Salon");
    fireEvent.click(within(window).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Inviter un client" }));
    const again = await openWindow();
    expect((within(again).getByLabelText("Nom") as HTMLInputElement).value).toBe("");
  });
});

describe("the client's line", () => {
  it("shows her code sent, with her company, and sends the code again on request", async () => {
    const resendInvitation = vi.fn(async () => undefined);
    page(
      services({
        resendInvitation,
        people: async () => ({ agency: [], clients: [MARIE] }),
      }),
    );
    expect(await screen.findByText("Code envoyé")).toBeTruthy();
    expect(screen.getByText("Pas encore utilisé, valable 7 jours")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer le code" }));
    await waitFor(() => expect(resendInvitation).toHaveBeenCalledWith("inv-1"));
  });

  it("says the code could not be sent again, in words, next to the button", async () => {
    page(
      services({
        resendInvitation: async () => {
          throw refused("CONFLICT", "kit.error.invitationResendCooldown", { minutes: 9 });
        },
        people: async () => ({ agency: [], clients: [MARIE] }),
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Renvoyer le code" }));
    expect((await screen.findByRole("alert")).textContent).toContain("9 minutes");
  });

  it("shows her arrival with her company's role, and nothing to resend", async () => {
    page(
      services({
        people: async () => ({
          agency: [],
          clients: [
            { ...MARIE, state: "joined", at: "2026-02-02T11:20:00.000Z", invitationId: null },
          ],
        }),
      }),
    );
    expect(await screen.findByText("A rejoint le projet")).toBeTruthy();
    expect(screen.getByText("marie@salon-lumiere.fr · Salon Lumière")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Renvoyer le code" })).toBeNull();
  });

  it("offers to invite a client named at creation who was not invited, with her name and address filled in", async () => {
    page(
      services({
        people: async () => ({
          agency: [],
          clients: [{ ...MARIE, state: "noted", company: null, role: null, invitationId: null }],
        }),
      }),
    );
    expect(await screen.findByText("À inviter")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Inviter" }));
    const window = await screen.findByRole("dialog", { name: "Inviter un client" });
    expect((within(window).getByLabelText("Nom") as HTMLInputElement).value).toBe("Marie Lefèvre");
    expect((within(window).getByLabelText("E-mail") as HTMLInputElement).value).toBe(
      "marie@salon-lumiere.fr",
    );
    expect((within(window).getByLabelText("Entreprise") as HTMLInputElement).value).toBe("");
  });
});

describe("the invitation window, pending and stale states (KO-304 review)", () => {
  it("forgets the last refusal when it is opened again, and keeps the buttons focusable while sending", async () => {
    let release: () => void = () => undefined;
    const inviteClient = vi
      .fn()
      .mockRejectedValueOnce(
        refused("CONFLICT", "kit.error.clientAlreadyInvited", { email: "m@x.fr" }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<ProjectClient>((resolve) => {
            release = () => resolve(MARIE);
          }),
      );
    page(services({ inviteClient }));
    const window = await openWindow();
    fill(window, "Marie", "m@x.fr", "Salon");
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    expect(await within(window).findByRole("alert")).toBeTruthy();
    fireEvent.click(within(window).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const again = await openWindow();
    expect(within(again).queryByRole("alert")).toBeNull();
    fill(again, "Marie", "m@x.fr", "Salon");
    const send = within(again).getByRole("button", { name: "Envoyer l’invitation" });
    fireEvent.click(send);
    const sending = await within(again).findByRole("button", { name: "Envoi de l’invitation…" });
    // Pending: not `disabled` (it keeps the keyboard), said by aria-disabled and described; a second click does nothing.
    expect((sending as HTMLButtonElement).disabled).toBe(false);
    expect(sending.getAttribute("aria-disabled")).toBe("true");
    const described = sending.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(described)?.textContent).toContain("patientez");
    fireEvent.click(sending);
    const cancel = within(again).getByRole("button", { name: "Annuler" });
    expect(cancel.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(cancel);
    expect(screen.queryByRole("dialog")).toBeTruthy();
    expect(inviteClient).toHaveBeenCalledTimes(2);
    release();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("moves the keyboard to the new line's button once a noted client is invited", async () => {
    let invited = false;
    const noted: ProjectClient = {
      ...MARIE,
      state: "noted",
      company: null,
      role: null,
      invitationId: null,
    };
    page(
      services({
        people: async () => ({ agency: [], clients: [invited ? MARIE : noted] }),
        inviteClient: vi.fn(async () => {
          invited = true;
          return MARIE;
        }),
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Inviter" }));
    const window = await screen.findByRole("dialog", { name: "Inviter un client" });
    fireEvent.change(within(window).getByLabelText("Entreprise"), {
      target: { value: "Salon Lumière" },
    });
    fireEvent.click(within(window).getByRole("button", { name: "Envoyer l’invitation" }));
    const resend = await screen.findByRole("button", { name: "Renvoyer le code" });
    await waitFor(() => expect(document.activeElement).toBe(resend));
  });
});

describe("canceling and removing a client (KO-304 review)", () => {
  it("asks first, cancels the waiting invitation, and puts the keyboard on the heading", async () => {
    let gone = false;
    const cancelClientInvitation = vi.fn(async () => {
      gone = true;
    });
    page(
      services({
        cancelClientInvitation,
        people: async () => ({ agency: [], clients: gone ? [] : [MARIE] }),
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Annuler l’invitation" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm.textContent).toContain("Annuler l’invitation de Marie Lefèvre ?");
    expect(cancelClientInvitation).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Annuler l’invitation" }));
    await waitFor(() => expect(cancelClientInvitation).toHaveBeenCalledWith("p1", "inv-1"));
    await waitFor(() => expect(screen.queryByText("Code envoyé")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })),
    );
  });

  it("keeps her line and says why when the invitation cannot be canceled", async () => {
    page(
      services({
        cancelClientInvitation: async () => {
          throw new Error("network");
        },
        people: async () => ({ agency: [], clients: [MARIE] }),
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Annuler l’invitation" }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Annuler l’invitation" }));
    expect(
      (await screen.findByText("L’invitation n’a pas pu être annulée. Réessayez.")).getAttribute(
        "role",
      ),
    ).toBe("alert");
    expect(screen.getByText("Code envoyé")).toBeTruthy();
  });

  it("removes a client who joined only after saying what she loses", async () => {
    let gone = false;
    const removeClient = vi.fn(async () => {
      gone = true;
    });
    const joined: ProjectClient = {
      ...MARIE,
      state: "joined",
      at: "2026-02-02T11:20:00.000Z",
      invitationId: null,
    };
    page(
      services({
        removeClient,
        people: async () => ({ agency: [], clients: gone ? [] : [joined] }),
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Retirer" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm.textContent).toContain("Retirer Marie Lefèvre du projet ?");
    expect(confirm.textContent).toContain("tous les projets partagés avec son entreprise");
    expect(removeClient).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(removeClient).toHaveBeenCalledWith("p1", "marie@salon-lumiere.fr"));
    await waitFor(() => expect(screen.queryByText("A rejoint le projet")).toBeNull());
  });
});

describe("the creation's last step", () => {
  const status = (invited: boolean): ProjectCreationStatus => ({
    projectId: PROJECT.id,
    name: "Portail",
    state: "running",
    steps: [
      { id: "project", state: "done" },
      { id: "repository", state: "running" },
      { id: "spec", state: "waiting" },
      { id: "client", state: "waiting" },
    ],
    failure: null,
    repo: { owner: "atelier", name: "portail", branch: "main" },
    mode: "create",
    idea: true,
    stalled: false,
    client: { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr", invited },
  });

  const steps = (value: ProjectCreationStatus) =>
    render(
      <LocaleProvider locale="fr">
        <CreationSteps
          status={value}
          organization="Atelier Lumière"
          retrying={false}
          onRetry={() => undefined}
          retryRef={{ current: null }}
        />
      </LocaleProvider>,
    );

  it("says the invitation was sent to her first name, with her address and the code", () => {
    steps(status(true));
    expect(screen.getByText("Invitation envoyée à Marie")).toBeTruthy();
    expect(screen.getByText("marie@salon-lumiere.fr · code à 6 chiffres")).toBeTruthy();
  });

  it("says she is only noted when her invitation could not be sent", () => {
    steps(status(false));
    expect(screen.getByText("Client noté")).toBeTruthy();
    expect(screen.queryByText(/Invitation envoyée/)).toBeNull();
  });
});
