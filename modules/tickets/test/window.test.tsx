// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import TicketsScreen, { pageOf } from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const apps = new Set(["versions"]);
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
});

/** Board FinTicketsDecoupage: v0.1.0 signed, Koklo proposes 14 tickets. */
const PROPOSED: OverviewRead = {
  version: { number: "0.1.0", state: "validated" },
  brokenDown: false,
  proposed: 14,
  tickets: { total: 0, done: 0 },
  sprints: [],
  agents: { working: 0 },
  canManage: true,
};

/** Board FinTickets: 14 tickets in 2 sprints, 9 done, 2 agents at work. */
const BUILT: OverviewRead = {
  version: { number: "0.1.0", state: "construction" },
  brokenDown: true,
  proposed: null,
  tickets: { total: 14, done: 9 },
  sprints: [
    { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 },
    { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 },
  ],
  agents: { working: 2 },
  canManage: true,
};

/** `tickets.sprints` of board FinTickets, nothing waiting (KO-903 checks the page itself). */
const SPRINTS = {
  version: BUILT.version,
  signedAt: null,
  tickets: BUILT.tickets,
  sprints: BUILT.sprints.map((sprint) => ({ ...sprint, state: "in_progress" })),
  waiting: [],
};

function open(read: () => Promise<OverviewRead>, path = "/", shared = true) {
  const call = vi.fn((operation: string) =>
    operation === "tickets.overview"
      ? read()
      : operation === "tickets.sprints"
        ? Promise.resolve(SPRINTS)
        : Promise.reject(new Error()),
  );
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call: vi.fn(() => Promise.reject(new Error("The window reads through host.read."))),
    ...(shared ? { read: call } : { call }),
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
      <TicketsScreen appKey="tickets" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { call, navigate, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

describe("the Tickets window (KO-901)", () => {
  it("opens on the breakdown before the version has tickets, with only Découpage proposé (FinTicketsDecoupage)", async () => {
    const { call, navigate, view, user } = open(async () => PROPOSED);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Découper v0.1.0 en tickets" }),
    ).toBeTruthy();
    expect(call).toHaveBeenCalledWith("tickets.overview", { projectId: "p1", versionId: "0.1.0" });
    expect(screen.getByText("Découpage de v0.1.0")).toBeTruthy();
    const sidebar = screen.getByRole("list", { name: "v0.1.0" });
    const entries = within(sidebar).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual(["call_splitDécoupage proposé14"]);
    expect(entries[0]?.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("list", { name: "Équipe" })).toBeNull();
    await user.click(entries[0] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/breakdown");
    await a11y(view.container);
  });

  it("opens on the sprints once the version has tickets, with each sprint's count and the agents at work (FinTickets)", async () => {
    const { navigate, view, user } = open(async () => BUILT);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Tickets de v0.1.0" }),
    ).toBeTruthy();
    expect(await screen.findByText("14 tickets en 2 sprints · 9 terminés")).toBeTruthy();
    const version = screen.getByRole("list", { name: "v0.1.0" });
    const sprints = within(version).getByRole("button", { name: /^Sprints/ });
    expect(sprints.textContent).toBe("view_columnSprints2");
    expect(sprints.getAttribute("aria-current")).toBe("page");
    const lines = within(screen.getByRole("list", { name: "Sprints" })).getAllByRole("button");
    expect(lines.map((line) => line.textContent)).toEqual(["Sprint 17 sur 7", "Sprint 22 sur 7"]);
    // A sprint's line opens its board (KO-904).
    expect(lines[0]?.getAttribute("aria-disabled")).toBeNull();
    const agents = within(screen.getByRole("list", { name: "Équipe" })).getByRole("button");
    expect(agents.textContent).toBe("smart_toyAgents2 au travail");
    // The Agents app comes with KO-909: until it is on, the line opens nothing.
    expect(agents.getAttribute("aria-disabled")).toBe("true");
    await user.click(sprints);
    expect(navigate).toHaveBeenCalledWith("/sprints");
    await user.click(lines[1] as HTMLElement);
    expect(navigate).toHaveBeenCalledWith("/sprint/2");
    await a11y(view.container);
  });

  it("opens the Agents app from its line once it is on, and the breakdown at its address", async () => {
    apps.add("agents");
    const { user } = open(async () => BUILT, "/breakdown", false);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Découper v0.1.0 en tickets" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Agents/ }));
    expect(shell.openApp).toHaveBeenCalledWith("agents");
  });

  it("says no version is signed and opens Versions, where the app is on", async () => {
    const none = { ...PROPOSED, version: null, proposed: null };
    const { user, view } = open(async () => none);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Aucune version signée pour l’instant.",
      }),
    ).toBeTruthy();
    expect(screen.queryByRole("list", { name: "v0.1.0" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir Versions" }));
    expect(shell.openApp).toHaveBeenCalledWith("versions");
    await a11y(view.container);
    cleanup();
    apps.clear();
    open(async () => none);
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ouvrir Versions" })).toBeNull();
  });

  it("shows the reading, a failure with Réessayer, and a refusal", async () => {
    let answer: () => Promise<OverviewRead> = () => new Promise(() => undefined);
    const { call, user } = open(() => answer());
    expect(screen.getByText("Lecture des tickets…")).toBeTruthy();
    cleanup();
    answer = () => Promise.reject(new Error("down"));
    const failed = open(() => answer());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Les tickets n’ont pas pu être lus.")).toBeTruthy();
    answer = async () => BUILT;
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Tickets de v0.1.0" }),
    ).toBeTruthy();
    expect(failed.call.mock.calls.filter(([id]) => id === "tickets.overview")).toHaveLength(2);
    cleanup();
    open(() => Promise.reject({ key: "kit.error.forbidden" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Vous n’avez pas accès aux tickets de ce projet.",
      }),
    ).toBeTruthy();
    expect(call).toHaveBeenCalledTimes(1);
    expect(user).toBeTruthy();
  });

  it("picks the page from the address, else from whether the version has tickets", () => {
    expect(pageOf("/sprints", PROPOSED)).toBe("sprints");
    expect(pageOf("/breakdown?x=1", BUILT)).toBe("breakdown");
    expect(pageOf("/", BUILT)).toBe("sprints");
    expect(pageOf("/", PROPOSED)).toBe("breakdown");
  });
});
