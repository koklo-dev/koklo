// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import AcceptanceScreen, { pageOf } from "../src/ui/app/acceptance-screen.tsx";

let current: ModuleHost;
const apps = new Set(["versions", "tickets"]);
const shell = { openApp: vi.fn(), hasApp: (key: string) => apps.has(key) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  apps.clear();
  apps.add("versions");
  apps.add("tickets");
});

/** v0.1.0 built (its 14 tickets done), no campaign yet: `Campagne proposée`. */
const BUILT: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  tickets: { total: 14, done: 14 },
  built: true,
  proposal: null,
  campaign: null,
  groups: [],
  totals: { passed: 0, failed: 0, toPlay: 0, total: 0 },
  trials: { toDo: 0, played: 0, total: 0 },
  decide: [],
  allPlayed: false,
  client: null,
  run: null,
  returns: { open: 0, blocking: 0 },
  report: "not_ready",
  canManage: true,
};

/** Board FinRecette: campaign R-1 open, its six groups, 2 returns open. */
const OPEN: OverviewRead = {
  ...BUILT,
  version: { number: "0.1.0", state: "acceptance" },
  campaign: {
    key: "R-1",
    number: 1,
    state: "open",
    startsOn: "2027-02-25",
    endsOn: "2027-03-03",
    environment: { name: "l’environnement de recette", url: "https://recette.portail.fr" },
    repository: "atelier-lumiere/portail",
    commit: "a3f9c21d0e4b",
  },
  groups: [
    {
      id: "prestations",
      title: "Prestations",
      passed: 9,
      failed: 0,
      total: 9,
      playedBy: ["ci", "client"],
    },
    {
      id: "reservation",
      title: "Réservation d’un créneau",
      passed: 39,
      failed: 0,
      total: 40,
      playedBy: ["ci", "client"],
    },
  ],
  run: null,
  returns: { open: 2, blocking: 1 },
};

function open(read: () => Promise<OverviewRead>, path = "/") {
  const call = vi.fn((operation: string) =>
    operation === "acceptance.overview" ? read() : Promise.reject(new Error()),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call: vi.fn(() => Promise.reject(new Error("The window reads through host.read."))),
    read: call,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <AcceptanceScreen appKey="acceptance" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Acceptance window (KO-1001)", () => {
  it("opens on Campagne proposée once the version is built and no campaign exists", async () => {
    const { call, navigate, view, user } = open(async () => BUILT);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Recette de v0.1.0" }),
    ).toBeTruthy();
    expect(call).toHaveBeenCalledWith("acceptance.overview", {
      projectId: "p1",
      versionId: "0.1.0",
    });
    const sidebar = screen.getByRole("list", { name: "Campagne proposée" });
    const entries = within(sidebar).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual(["auto_awesomeCampagne proposée"]);
    expect(entries[0]?.getAttribute("aria-current")).toBe("page");
    await user.click(entries[0] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/proposal");
    await a11y(view.container);
  });

  it("says the acceptance starts once the version is built, and opens the Tickets", async () => {
    const { user, view } = open(async () => ({
      ...BUILT,
      built: false,
      tickets: { total: 14, done: 11 },
    }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "La recette commence quand la version est construite.",
      }),
    ).toBeTruthy();
    expect(screen.getByText("11 tickets de v0.1.0 terminés sur 14.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Campagne proposée" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir les tickets" }));
    expect(shell.openApp).toHaveBeenCalledWith("tickets");
    await a11y(view.container);
    cleanup();
    apps.clear();
    open(async () => ({ ...BUILT, built: false, tickets: { total: 0, done: 0 } }));
    expect(await screen.findByText("Les tickets de v0.1.0 ne sont pas encore créés.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ouvrir les tickets" })).toBeNull();
  });

  it("says no version is signed and opens Versions, where the app is on", async () => {
    const none = { ...BUILT, version: null, built: false };
    const { user } = open(async () => none);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Aucune version signée pour l’instant.",
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ouvrir Versions" }));
    expect(shell.openApp).toHaveBeenCalledWith("versions");
    cleanup();
    apps.clear();
    open(async () => none);
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ouvrir Versions" })).toBeNull();
  });

  it("opens on the campaign with its groups and what is left to finish in the sidebar (FinRecette)", async () => {
    const { navigate, view, user } = open(async () => ({ ...OPEN, canManage: false }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Recette de v0.1.0" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Campagne R-1 sur l’environnement de recette · commit a3f9c21 · du 25 févr. au 3 mars",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Vous suivez la recette en lecture seule.")).toBeTruthy();
    const campaign = screen.getByRole("list", { name: "Campagne R-1" });
    const overview = within(campaign).getByRole("button", { name: /Vue d’ensemble/ });
    expect(overview.getAttribute("aria-current")).toBe("page");
    const groups = within(screen.getByRole("list", { name: "Vue d’ensemble" })).getAllByRole(
      "button",
    );
    expect(groups.map((group) => group.textContent)).toEqual([
      "Prestations9 sur 9",
      "Réservation d’un créneau39 sur 40",
    ]);
    const finish = within(screen.getByRole("list", { name: "Pour finir" })).getAllByRole("button");
    expect(finish.map((entry) => entry.textContent)).toEqual([
      "feedbackRetours2 ouverts",
      "descriptionNotes de version",
      "signatureProcès-verbalpas prêt",
    ]);
    // The returns, the notes and the report open their pages (KO-1007, KO-1008, KO-1009).
    expect(finish[0]?.getAttribute("aria-disabled")).toBeNull();
    expect(finish[1]?.getAttribute("aria-disabled")).toBeNull();
    expect(finish[2]?.getAttribute("aria-disabled")).toBeNull();
    await user.click(finish[0] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/returns");
    await user.click(finish[1] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/notes");
    await user.click(finish[2] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/report");
    await user.click(overview);
    expect(navigate).toHaveBeenCalledWith("/campaign");
    await a11y(view.container);
  });

  it("shows the reading, a failure with Réessayer, and a refusal", async () => {
    let answer: () => Promise<OverviewRead> = () => new Promise(() => undefined);
    open(() => answer());
    expect(screen.getByText("Lecture de la recette…")).toBeTruthy();
    cleanup();
    answer = () => Promise.reject(new Error("down"));
    const failed = open(() => answer());
    expect(await screen.findByRole("alert")).toBeTruthy();
    answer = async () => BUILT;
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Recette de v0.1.0" }),
    ).toBeTruthy();
    cleanup();
    open(() => Promise.reject({ key: "kit.error.forbidden" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Vous n’avez pas accès à la recette de ce projet.",
      }),
    ).toBeTruthy();
  });

  it("picks the page from the address, else from the campaign", () => {
    expect(pageOf("/proposal", BUILT)).toBe("proposal");
    expect(pageOf("/campaign", BUILT)).toBe("proposal");
    expect(pageOf("/proposal", OPEN)).toBe("campaign");
    expect(pageOf("/campaign?x=1", OPEN)).toBe("campaign");
    expect(pageOf("/campaign", { ...BUILT, built: false })).toBe("notBuilt");
    expect(pageOf("/", { ...BUILT, version: null })).toBe("noVersion");
  });
});
