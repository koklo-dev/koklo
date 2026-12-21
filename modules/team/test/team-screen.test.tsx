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
    expect(screen.queryByRole("button", { name: /Actions pour/ })).toBeNull();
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
