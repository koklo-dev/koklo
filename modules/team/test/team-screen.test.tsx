// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { team } from "../koklo.module.ts";
import TeamScreen from "../src/ui/app/team-screen.tsx";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ layer: null }),
}));

afterEach(cleanup);

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const member = (id: string, name: string, role: string, you = false) => ({
  id,
  name,
  email: `${id}@example.com`,
  role,
  lastSeenAt: you ? null : "2026-02-02T08:00:00.000Z",
  you,
});

const data = (canManage: boolean, members = [member("awa", "Awa Diallo", "owner", true)]) => ({
  members,
  invitations: [],
  canManage,
  organizationName: "Atelier Lumière",
});

function host(answers: Record<string, unknown>, extra: Partial<ModuleHost> = {}) {
  const call = vi.fn(async (operation: string) => {
    const answer = answers[operation];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  current = {
    projectId: undefined,
    call: call as ModuleHost["call"],
    can: () => true,
    errorOf: () => undefined,
    proposalLabels: {} as ModuleHost["proposalLabels"],
    proposalErrorText: () => "Le dernier propriétaire doit rester.",
    ...extra,
  };
  return call;
}

const open = (path: string, navigate: (path: string) => void = () => undefined) =>
  render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TeamScreen appKey="team" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );

describe("Team window", () => {
  it("shows the call to invite when the person is alone", async () => {
    host({ "team.members": data(true) });
    open("/");
    expect(await screen.findByText("Vous êtes seule pour l’instant")).toBeTruthy();
  });

  it("lets Léa read the members without any control to change them", async () => {
    host({
      "team.members": data(false, [
        member("awa", "Awa Diallo", "owner"),
        member("lea", "Léa Martin", "designer", true),
      ]),
    });
    open("/");
    expect(await screen.findByText("Awa Diallo")).toBeTruthy();
    // Nothing to change on anyone; her own row only offers to leave (below).
    expect(
      screen
        .getAllByRole("button", { name: /Actions pour/ })
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Actions pour Léa Martin"]);
    expect(screen.queryByRole("button", { name: "Inviter" })).toBeNull();
  });

  it("changes a role and removes a member after a confirmation", async () => {
    const call = host({
      "team.members": data(true, [
        member("awa", "Awa Diallo", "owner", true),
        member("lea", "Léa Martin", "designer"),
      ]),
      "team.changeRole": {},
      "team.removeMember": {},
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Actions pour Léa Martin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Passer en Développeur" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.changeRole", { userId: "lea", role: "dev" }),
    );
    await user.click(screen.getByRole("button", { name: "Actions pour Léa Martin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Retirer de l’équipe" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(call).not.toHaveBeenCalledWith("team.removeMember", expect.anything());
    await user.click(within(dialog).getByRole("button", { name: "Retirer Léa Martin" }));
    await waitFor(() => expect(call).toHaveBeenCalledWith("team.removeMember", { userId: "lea" }));
  });
});

describe("Team window, leaving and removing", () => {
  it("sends the person out of the window when she removes herself, instead of reloading the list", async () => {
    const leftOrganization = vi.fn();
    const call = host(
      {
        "team.members": data(true, [
          member("awa", "Awa Diallo", "owner"),
          member("lea", "Léa Martin", "designer", true),
        ]),
        "team.removeMember": {},
      },
      { leftOrganization },
    );
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Actions pour Léa Martin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitter l’équipe" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitter" }),
    );
    await waitFor(() => expect(leftOrganization).toHaveBeenCalledOnce());
    expect(call.mock.calls.filter(([operation]) => operation === "team.members")).toHaveLength(1);
  });

  it("lets a person who cannot manage leave, with nothing else in her menu", async () => {
    host({
      "team.members": data(false, [
        member("awa", "Awa Diallo", "owner"),
        member("lea", "Léa Martin", "designer", true),
      ]),
    });
    const user = userEvent.setup();
    open("/");
    expect(screen.queryByRole("button", { name: "Actions pour Awa Diallo" })).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Actions pour Léa Martin" }));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: "Quitter l’équipe" })).toBeTruthy();
  });

  it("moves focus to the page title after removing someone, and waits for a change under way", async () => {
    let finish: () => void = () => undefined;
    const call = host({
      "team.members": data(true, [
        member("awa", "Awa Diallo", "owner", true),
        member("lea", "Léa Martin", "designer"),
      ]),
    });
    call.mockImplementation(async (operation: string) => {
      if (operation === "team.members") return data(true);
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return {};
    });
    // The first read still lists Léa.
    call.mockImplementationOnce(async () =>
      data(true, [
        member("awa", "Awa Diallo", "owner", true),
        member("lea", "Léa Martin", "designer"),
      ]),
    );
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Actions pour Léa Martin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Retirer de l’équipe" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Retirer Léa Martin",
      }),
    );
    const trigger = await screen.findByRole("button", { name: "Actions pour Awa Diallo" });
    await waitFor(() => expect((trigger as HTMLButtonElement).disabled).toBe(true));
    finish();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })),
    );
    expect(
      (screen.getByRole("button", { name: "Actions pour Awa Diallo" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe("Team window, refusals", () => {
  it("says why when the server refuses, for the only Owner leaving", async () => {
    host({
      "team.members": data(true),
      "team.removeMember": new Error("refused"),
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Actions pour Awa Diallo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitter l’équipe" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitter" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("doit rester");
  });

  it("forgets a failure when the sidebar moves to another page", async () => {
    host({
      "team.members": data(true),
      "team.roles": { roles: [] },
      "team.removeMember": new Error("refused"),
    });
    const user = userEvent.setup();
    const view = open("/");
    await user.click(await screen.findByRole("button", { name: "Actions pour Awa Diallo" }));
    await user.click(await screen.findByRole("menuitem", { name: "Quitter l’équipe" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitter" }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    view.rerender(
      <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
        <TeamScreen appKey="team" path="/roles" params={{}} navigate={() => undefined} />
      </FormatProvider>,
    );
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("offers to try again when the team does not load", async () => {
    host({ "team.members": new Error("down") });
    open("/");
    expect(await screen.findByText("L’équipe ne s’est pas chargée.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });
});

describe("Team window, invitations and roles", () => {
  it("shows the invitations, empty or followed", async () => {
    host({ "team.members": data(true) });
    const { unmount } = open("/invitations");
    expect(await screen.findByText("Aucune invitation pour l’instant")).toBeTruthy();
    unmount();
    host({
      "team.members": {
        ...data(true),
        invitations: [
          {
            id: "1",
            email: "karim@example.com",
            role: "dev",
            status: "pending",
            expiresAt: "2026-02-09T10:00:00.000Z",
            invitedBy: "Awa Diallo",
          },
          {
            id: "3",
            email: "moussa@example.com",
            role: "dev",
            status: "accepted",
            expiresAt: "2026-02-09T10:00:00.000Z",
            invitedBy: null,
            acceptedAt: "2026-02-02T09:00:00.000Z",
          },
          {
            id: "2",
            email: "old@example.com",
            role: null,
            status: "expired",
            expiresAt: "2026-01-09T10:00:00.000Z",
            invitedBy: "Awa Diallo",
          },
        ],
      },
    });
    open("/invitations");
    expect(await screen.findByText("karim@example.com")).toBeTruthy();
    expect(screen.getByText("Valable jusqu’au 9 février")).toBeTruthy();
    expect(screen.getByText("Expirée")).toBeTruthy();
    // An invitation whose sender has left stays, with a sentence of its own; an accepted one tells the day.
    expect(screen.getByText("moussa@example.com")).toBeTruthy();
    expect(screen.getByText("Invitée par une personne qui n’est plus dans l’équipe")).toBeTruthy();
    expect(screen.getByText("Le 2 février")).toBeTruthy();
  });

  it("names what loads on the Roles page", () => {
    host({ "team.roles": new Promise(() => undefined) as never });
    open("/roles");
    expect(screen.getByText("Chargement des rôles")).toBeTruthy();
  });

  it("draws the roles table from what the platform says each role can do", async () => {
    host({
      "team.roles": {
        roles: [
          { id: "owner", appliesTo: "organization", can: ["manageOrganization"] },
          { id: "business", appliesTo: "project", can: [] },
        ],
      },
    });
    open("/roles");
    expect(await screen.findByText("Propriétaire : oui", { exact: false })).toBeTruthy();
    expect(screen.getAllByText("Suivi : non", { exact: false }).length).toBeGreaterThan(0);
  });

  it("is a window of the manifest's three routes", () => {
    expect(team.apps[0]?.routes.map((route) => route.path)).toEqual([
      "/",
      "/invitations",
      "/roles",
    ]);
  });
});

const pendingInvitation = {
  id: "i1",
  email: "karim@example.com",
  role: "dev",
  status: "pending",
  expiresAt: "2026-02-09T10:00:00.000Z",
  invitedBy: "Awa Diallo",
};

describe("Team window, inviting (KO-302)", () => {
  it("invites the addresses typed or pasted, each with the role picked, and goes to the follow-up", async () => {
    const call = host({ "team.members": data(true), "team.invite": { invitations: [] } });
    const navigate = vi.fn();
    const user = userEvent.setup();
    open("/", navigate);
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog", { name: /Inviter dans Atelier Lumière/ });
    const field = within(dialog).getByLabelText("Adresses e-mail");
    expect(document.activeElement).toBe(field);
    // Several addresses pasted at once, then one typed and confirmed by Enter.
    await user.click(field);
    await user.paste("lea@example.com, Karim <karim@example.com>");
    await user.type(field, "nadia@example.com{Enter}");
    expect(within(dialog).getByRole("button", { name: "Retirer lea@example.com" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Envoyer 3 invitations" })).toBeTruthy();
    expect(within(dialog).getByText("Valable 7 jours")).toBeTruthy();
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Rôle de lea@example.com : Développeur" }),
      "Designer",
    );
    await user.click(within(dialog).getByRole("button", { name: "Envoyer 3 invitations" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.invite", {
        invitations: [
          { email: "lea@example.com", role: "designer" },
          { email: "karim@example.com", role: "dev" },
          { email: "nadia@example.com", role: "dev" },
        ],
      }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/invitations"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await screen.findByRole("status")).textContent).toBe("3 invitations envoyées.");
  });

  it("takes an address left in the field, and offers no Owner role to an Admin", async () => {
    const call = host({
      "team.members": data(true, [
        member("awa", "Awa Diallo", "admin", true),
        member("moussa", "Moussa Keita", "dev"),
      ]),
      "team.invite": { invitations: [] },
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Adresses e-mail");
    await user.type(field, "nadia@example.com{Enter}");
    expect(
      within(
        within(dialog).getByRole("combobox", { name: "Rôle de nadia@example.com : Développeur" }),
      )
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Admin", "Développeur", "Designer"]);
    // A second address still in the field when Envoyer is pressed goes with the first.
    await user.type(field, "sami@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer 2 invitations" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.invite", {
        invitations: [
          { email: "nadia@example.com", role: "dev" },
          { email: "sami@example.com", role: "dev" },
        ],
      }),
    );
  });

  it("refuses what is not an address, a person already in or invited, and a repeat, without leaving the form", async () => {
    const call = host({
      "team.members": {
        ...data(true, [
          member("awa", "Awa Diallo", "owner", true),
          member("lea", "Léa Martin", "designer"),
        ]),
        invitations: [pendingInvitation],
      },
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Adresses e-mail");
    for (const [typed, said] of [
      ["karim", "« karim » n’est pas une adresse e-mail."],
      ["LEA@example.com", "lea@example.com fait déjà partie de l’équipe."],
      ["karim@example.com", "karim@example.com a déjà une invitation en attente."],
    ] as const) {
      await user.clear(field);
      await user.type(field, `${typed}{Enter}`);
      expect((await within(dialog).findByRole("alert")).textContent).toBe(said);
      // What could not be added stays in the field, to be corrected.
      expect((field as HTMLInputElement).value).toBe(typed.toLowerCase());
    }
    await user.clear(field);
    await user.type(field, "nadia@example.com{Enter}nadia@example.com{Enter}");
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "nadia@example.com est déjà dans la liste.",
    );
    expect(call).not.toHaveBeenCalledWith("team.invite", expect.anything());
  });

  it("says what the server refused, keeps the people typed, and sends once at a time", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const call = host({ "team.members": data(true) });
    call.mockImplementation(async (operation: string) => {
      if (operation === "team.members") return data(true);
      if (operation === "team.invite") {
        return new Promise((resolve, reject) => {
          finish = (value) => (value instanceof Error ? reject(value) : resolve(value));
        });
      }
      return undefined;
    });
    current = {
      ...current,
      proposalErrorText: () => "karim@example.com a déjà une invitation en attente.",
    };
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Adresses e-mail"), "karim@example.com{Enter}");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer 1 invitation" }));
    // Under way: the buttons wait, and a second click sends nothing.
    const sending = await within(dialog).findByRole("button", { name: "Envoi en cours" });
    // Waiting is `aria-disabled` with its reason, never `disabled`: the button keeps its place for a screen reader.
    expect(sending.getAttribute("aria-disabled")).toBe("true");
    expect(sending.hasAttribute("disabled")).toBe(false);
    expect(
      document.getElementById(sending.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Une action est en cours.");
    await user.click(sending);
    expect(call.mock.calls.filter(([operation]) => operation === "team.invite")).toHaveLength(1);
    finish(new Error("refused"));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("déjà une invitation");
    expect(within(dialog).getByRole("button", { name: "Retirer karim@example.com" })).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("keeps Envoyer reachable and says why when there is no address", async () => {
    host({ "team.members": data(true) });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", { name: "Envoyer" });
    expect(send.getAttribute("aria-disabled")).toBe("true");
    expect(send.hasAttribute("disabled")).toBe(false);
    expect(document.getElementById(send.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Ajoutez au moins une adresse.",
    );
  });

  it("offers neither Inviter nor Koklo to someone who cannot manage the team", async () => {
    host({ "team.members": data(false, [member("lea", "Léa Martin", "designer", true)]) });
    open("/");
    await screen.findByText("Léa Martin");
    expect(screen.queryByRole("button", { name: "Inviter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Préparer avec Koklo" })).toBeNull();
  });
});

describe("Team window, Koklo prepares the invitations (KO-302)", () => {
  const prepared = (rows: { email: string; role: string }[]) => ({
    status: "proposal",
    message: null,
    depth: "essential",
    items: rows.map((row, index) => ({
      id: String(index + 1),
      title: row.email,
      body: row.role,
      why: "",
      accept: { operation: "team.invite", input: { invitations: [row] } },
    })),
    questions: ["Quelle est l’adresse de Nadia ?"],
    leftOut: [
      { title: "karim@example.com", reason: "Cette personne fait déjà partie de l’équipe." },
    ],
    notices: [],
  });

  it("sends nothing before Envoyer, then sends the cards as they are", async () => {
    const call = host({
      "team.members": data(true),
      "team.proposeInvitations": prepared([
        { email: "lea@example.com", role: "designer" },
        { email: "moussa@example.com", role: "dev" },
      ]),
      "team.invite": { invitations: [] },
    });
    const navigate = vi.fn();
    const user = userEvent.setup();
    open("/", navigate);
    await user.click(await screen.findByRole("button", { name: "Préparer avec Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    await user.type(
      within(panel).getByLabelText("Écrire à Koklo"),
      "Invite Léa comme designer et Moussa comme développeur{Enter}",
    );
    expect(await within(panel).findByText("Préparé par Koklo · rien n’est parti")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("team.proposeInvitations", {
      request: "Invite Léa comme designer et Moussa comme développeur",
    });
    expect(
      within(panel).getByText("J’ai préparé 2 invitations. Elles partent quand vous les envoyez."),
    ).toBeTruthy();
    expect(within(panel).getByText("Quelle est l’adresse de Nadia ?")).toBeTruthy();
    expect(within(panel).getByText(/karim@example.com · Cette personne/)).toBeTruthy();
    // The proposal changed nothing: no invitation has gone out.
    expect(call).not.toHaveBeenCalledWith("team.invite", expect.anything());
    await user.click(within(panel).getByRole("button", { name: "Envoyer les 2 invitations" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.invite", {
        invitations: [
          { email: "lea@example.com", role: "designer" },
          { email: "moussa@example.com", role: "dev" },
        ],
      }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/invitations"));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("opens the form with what Koklo prepared, to change it", async () => {
    const call = host({
      "team.members": data(true),
      "team.proposeInvitations": prepared([{ email: "lea@example.com", role: "designer" }]),
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Préparer avec Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    await user.type(within(panel).getByLabelText("Écrire à Koklo"), "Invite Léa{Enter}");
    await user.click(await within(panel).findByRole("button", { name: "Modifier" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Retirer lea@example.com" })).toBeTruthy();
    expect(
      within(dialog).getByRole("combobox", { name: "Rôle de lea@example.com : Designer" }),
    ).toBeTruthy();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(call).not.toHaveBeenCalledWith("team.invite", expect.anything());
  });

  it("says so when Koklo found nobody, and when it could not answer, with a way to try again", async () => {
    const call = host({
      "team.members": data(true),
      "team.proposeInvitations": { ...prepared([]), questions: [], leftOut: [] },
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Préparer avec Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    await user.type(within(panel).getByLabelText("Écrire à Koklo"), "Invite quelqu’un{Enter}");
    expect(await within(panel).findByText(/Je n’ai trouvé personne à inviter/)).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: /Envoyer l/ })).toBeNull();
    call.mockImplementation(async (operation: string) => {
      if (operation === "team.members") return data(true);
      throw new Error("down");
    });
    await user.type(within(panel).getByLabelText("Écrire à Koklo"), "Invite Léa{Enter}");
    expect((await within(panel).findByRole("alert")).textContent).toContain(
      "Le dernier propriétaire doit rester.",
    );
    expect(within(panel).getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });
});

/** The window with a path of its own, so a test can move the sidebar. */
let go: (path: string) => void = () => undefined;
function Moving() {
  const [path, setPath] = useState("/");
  go = setPath;
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TeamScreen appKey="team" path={path} params={{}} navigate={setPath} />
    </FormatProvider>
  );
}

describe("Team window, details of the form and the panel (KO-302)", () => {
  it("counts on the button only the addresses that would be sent, and checks them as the server does", async () => {
    host({
      "team.members": {
        ...data(true, [member("awa", "Awa Diallo", "owner", true), member("lea", "Léa", "dev")]),
        invitations: [pendingInvitation],
      },
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Adresses e-mail");
    // A member, an address already invited and one the platform would refuse are not counted.
    for (const typed of ["lea@example.com", "karim@example.com", "lea..martin@example.com"]) {
      await user.clear(field);
      await user.type(field, typed);
      expect(within(dialog).getByRole("button", { name: "Envoyer" })).toBeTruthy();
    }
    await user.clear(field);
    await user.type(field, "nadia@example.com");
    expect(within(dialog).getByRole("button", { name: "Envoyer 1 invitation" })).toBeTruthy();
    await user.type(field, "{Enter}nadia@example.com");
    expect(within(dialog).getByRole("button", { name: "Envoyer 1 invitation" })).toBeTruthy();
  });

  it("shows the projects the invitation gives: all of them, the other choice unavailable and saying why", async () => {
    host({ "team.members": data(true) });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    const group = within(dialog).getByRole("group", { name: "Projets visibles" });
    const all = within(group).getByRole("radio", { name: "Tous les projets de l’organisation" });
    const some = within(group).getByRole("radio", { name: "Seulement certains projets" });
    expect(all.getAttribute("aria-checked")).toBe("true");
    expect(some.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(some.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toMatch(/Pas encore disponible/);
    await user.click(some);
    expect(all.getAttribute("aria-checked")).toBe("true");
    expect(some.getAttribute("aria-checked")).toBe("false");
  });

  it("moves focus to the title of the invitations page after a send, and back to Koklo's button when its panel closes", async () => {
    host({
      "team.members": data(true),
      "team.invite": { invitations: [] },
    });
    const user = userEvent.setup();
    render(<Moving />);
    const ask = await screen.findByRole("button", { name: "Préparer avec Koklo" });
    await user.click(ask);
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    // The brand's letter comes from the catalog.
    expect(within(panel).getByText("k")).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Fermer Koklo" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(ask));
    // A panel left open does not follow the person to another page.
    await user.click(ask);
    await screen.findByRole("complementary", { name: "Koklo" });
    act(() => go("/invitations"));
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    act(() => go("/"));
    await user.click(await screen.findByRole("button", { name: "Inviter" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Adresses e-mail"), "nadia@example.com{Enter}");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer 1 invitation" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })),
    );
  });

  it("says the pronoun of one invitation in the singular", async () => {
    host({
      "team.members": data(true),
      "team.proposeInvitations": {
        status: "proposal",
        message: null,
        depth: "essential",
        items: [
          {
            id: "1",
            accept: {
              operation: "team.invite",
              input: { invitations: [{ email: "lea@example.com", role: "designer" }] },
            },
          },
        ],
        questions: [],
        leftOut: [],
        notices: [],
      },
    });
    const user = userEvent.setup();
    open("/");
    await user.click(await screen.findByRole("button", { name: "Préparer avec Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    await user.type(within(panel).getByLabelText("Écrire à Koklo"), "Invite Léa{Enter}");
    expect(
      await within(panel).findByText("J’ai préparé 1 invitation. Elle part quand vous l’envoyez."),
    ).toBeTruthy();
  });
});

describe("Team window, resending and canceling (KO-302)", () => {
  it("resends an invitation and says until when it is valid", async () => {
    const call = host({
      "team.members": { ...data(true), invitations: [pendingInvitation] },
      "team.resendInvitation": { ...pendingInvitation, expiresAt: "2026-02-12T08:00:00.000Z" },
    });
    const user = userEvent.setup();
    open("/invitations");
    await user.click(
      await screen.findByRole("button", { name: "Renvoyer l’invitation à karim@example.com" }),
    );
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.resendInvitation", { invitationId: "i1" }),
    );
    expect((await screen.findByRole("status")).textContent).toBe(
      "Invitation renvoyée à karim@example.com, valable jusqu’au 12 février.",
    );
  });

  it("cancels only after a confirmation, and leaves accepted invitations alone", async () => {
    const call = host({
      "team.members": {
        ...data(true),
        invitations: [
          pendingInvitation,
          {
            ...pendingInvitation,
            id: "i2",
            email: "moussa@example.com",
            status: "accepted",
            acceptedAt: "2026-02-02T09:00:00.000Z",
          },
        ],
      },
      "team.cancelInvitation": { invitationId: "i1" },
    });
    const user = userEvent.setup();
    open("/invitations");
    expect(await screen.findAllByRole("button", { name: /Annuler l’invitation à/ })).toHaveLength(
      1,
    );
    await user.click(
      screen.getByRole("button", { name: "Annuler l’invitation à karim@example.com" }),
    );
    expect(call).not.toHaveBeenCalledWith("team.cancelInvitation", expect.anything());
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText("Annuler l’invitation à karim@example.com ?")).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Annuler l’invitation" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("team.cancelInvitation", { invitationId: "i1" }),
    );
    expect((await screen.findByRole("status")).textContent).toBe(
      "Invitation à karim@example.com annulée.",
    );
  });

  it("keeps the Owner's invitations to the Owners, and says why instead of switching the buttons off", async () => {
    const call = host({
      "team.members": {
        ...data(true, [
          member("sami", "Sami", "admin", true),
          member("awa", "Awa Diallo", "owner"),
        ]),
        invitations: [{ ...pendingInvitation, role: "owner" }],
      },
    });
    const user = userEvent.setup();
    open("/invitations");
    const resend = await screen.findByRole("button", {
      name: "Renvoyer l’invitation à karim@example.com",
    });
    expect(resend.getAttribute("aria-disabled")).toBe("true");
    expect(resend.hasAttribute("disabled")).toBe(false);
    expect(
      document.getElementById(resend.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Seul un Owner renvoie ou annule l’invitation d’un Owner.");
    await user.click(resend);
    await user.click(
      screen.getByRole("button", { name: "Annuler l’invitation à karim@example.com" }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(call).not.toHaveBeenCalledWith("team.resendInvitation", expect.anything());
  });

  it("shows no resend or cancel to someone who cannot manage the team (the invitations are hidden from them)", async () => {
    host({ "team.members": data(false, [member("lea", "Léa Martin", "designer", true)]) });
    open("/invitations");
    await screen.findByText("Aucune invitation pour l’instant");
    expect(screen.queryByRole("button", { name: /Renvoyer/ })).toBeNull();
  });
});
