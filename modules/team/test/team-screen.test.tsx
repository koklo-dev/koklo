// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { team } from "../koklo.module.ts";
import TeamScreen from "../src/ui/app/team-screen.tsx";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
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

const open = (path: string) =>
  render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TeamScreen appKey="team" path={path} params={{}} navigate={() => undefined} />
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

  it("marks the invitation buttons unavailable and describes why, instead of disabling them", async () => {
    host({ "team.members": data(true) });
    open("/");
    const invite = await screen.findByRole("button", { name: "Inviter" });
    expect(invite.getAttribute("aria-disabled")).toBe("true");
    expect(invite.hasAttribute("disabled")).toBe(false);
    expect(invite.hasAttribute("title")).toBe(false);
    const note = document.getElementById(invite.getAttribute("aria-describedby") ?? "");
    expect(note?.textContent).toBe("Les invitations arrivent bientôt.");
    const koklo = screen.getByRole("button", { name: "Préparer avec Koklo" });
    expect(koklo.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(koklo.getAttribute("aria-describedby") ?? "")).toBeTruthy();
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
