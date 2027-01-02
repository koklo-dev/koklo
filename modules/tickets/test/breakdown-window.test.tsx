// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BreakdownRead } from "../src/operations/breakdown.ts";
import type { OverviewRead } from "../src/operations/overview.ts";
import TicketsScreen from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => true };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => cleanup());

const OVERVIEW: OverviewRead = {
  version: { number: "0.1.0", state: "validated" },
  brokenDown: false,
  proposed: 14,
  tickets: { total: 0, done: 0 },
  sprints: [],
  agents: { working: 0 },
  canManage: true,
};

/** Board FinTicketsDecoupage: Koklo proposes 14 tickets in 2 sprints, 28 features, 14 screens. */
const PROPOSAL: NonNullable<BreakdownRead["proposal"]> = {
  id: "3f1c9b0e-6f0a-4c5e-9a57-0d5b8f7c2a11",
  namedBy: "koklo",
  createdAt: "2027-02-09T11:00:00.000Z",
  features: 28,
  screens: 14,
  sprints: 2,
  tickets: Array.from({ length: 14 }, (_, index) => ({
    key: `TK-${101 + index}`,
    title: index === 0 ? "Afficher les prestations" : `Ticket ${index + 1}`,
    screen:
      index === 13 ? null : { id: `S-${String(index + 1).padStart(2, "0")}`, title: "Prestations" },
    features: index === 0 ? ["F-001", "F-002", "F-003"] : ["F-004"],
    sprint: index < 7 ? 1 : 2,
  })),
};
const READ: BreakdownRead = {
  version: { number: "0.1.0", state: "validated" },
  signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" },
  brokenDown: false,
  proposal: PROPOSAL,
  canManage: true,
};

interface Setup {
  breakdown?: BreakdownRead[];
  call?: (operation: string) => Promise<unknown>;
}

function open({ breakdown = [READ], call }: Setup = {}) {
  let reads = 0;
  const read = vi.fn((operation: string) => {
    if (operation === "tickets.overview") return Promise.resolve(OVERVIEW);
    if (operation === "tickets.breakdown") {
      const answer = breakdown[Math.min(reads, breakdown.length - 1)];
      reads += 1;
      return answer ? Promise.resolve(answer) : Promise.reject(new Error("failed"));
    }
    return Promise.reject(new Error(operation));
  });
  const write = vi.fn(call ?? (() => Promise.resolve({})));
  const navigate = vi.fn();
  const changed = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    read,
    call: write,
    can: () => true,
    errorOf: (error: unknown) =>
      error && typeof error === "object" && "key" in error
        ? { key: String((error as { key: string }).key), params: {} }
        : undefined,
    proposalErrorText: (error: unknown) =>
      error && typeof error === "object" && "text" in error
        ? String((error as { text: string }).text)
        : undefined,
    onChanged: () => () => undefined,
    changed,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TicketsScreen appKey="tickets" path="/breakdown" params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, write, navigate, changed, view, user: userEvent.setup() };
}

describe("the breakdown page (KO-902, board FinTicketsDecoupage)", () => {
  it("shows who signed, Koklo's card and the first 10 proposed tickets, then the next page", async () => {
    const { view, user } = open();
    expect(
      await screen.findByText("Signée par Marie le 9 févr. · 28 fonctionnalités, 14 écrans"),
    ).toBeTruthy();
    expect(screen.getByText("Koklo propose 14 tickets en 2 sprints d’une semaine")).toBeTruthy();
    expect(
      screen.getByText(
        "Chaque ticket est relié à ses fonctionnalités, à son écran validé et à ses scénarios de test.",
      ),
    ).toBeTruthy();
    const table = screen.getByRole("table", { name: "Tickets proposés pour v0.1.0" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(11);
    expect(within(rows[1] as HTMLElement).getByText("TK-101")).toBeTruthy();
    expect(rows[1]?.textContent).toBe(
      "TK-101Afficher les prestations · 3 fonctionnalitésS-01 · Prestationsv0.1.0Sprint 1",
    );
    expect(screen.getByText("1–10 sur 14")).toBeTruthy();
    const result = await axe.run(view.container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByText("11–14 sur 14")).toBeTruthy();
    expect(screen.getByText("Sans écran")).toBeTruthy();
  });

  it("creates the 14 tickets, tells the desktop and opens the sprints", async () => {
    const { user, write, navigate, changed } = open();
    await user.click(await screen.findByRole("button", { name: "Créer les 14 tickets" }));
    expect(write).toHaveBeenCalledWith("tickets.create", { projectId: "p1", versionId: "0.1.0" });
    expect(changed).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/sprints");
  });

  it("says why the tickets could not be created", async () => {
    const { user } = open({
      call: () =>
        Promise.reject({
          key: "tickets.error.alreadyBrokenDown",
          text: "Les tickets de v0.1.0 existent déjà.",
        }),
    });
    await user.click(await screen.findByRole("button", { name: "Créer les 14 tickets" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Les tickets de v0.1.0 existent déjà.",
    );
  });

  it("asks Koklo for a proposal when none waits, and says when Koklo could not name the tickets", async () => {
    const { write, changed } = open({
      breakdown: [{ ...READ, proposal: null }, READ],
      call: () => Promise.resolve({ naming: "failed" }),
    });
    expect(
      await screen.findByText(
        "Koklo n’a pas pu nommer les tickets : ils portent le titre de leur écran. Rien n’est perdu, la découpe est la même.",
      ),
    ).toBeTruthy();
    expect(write).toHaveBeenCalledWith("tickets.proposeBreakdown", {
      projectId: "p1",
      versionId: "0.1.0",
    });
    expect(changed).toHaveBeenCalled();
  });

  it("shows skeleton rows while Koklo proposes, then says when there is nothing to break down", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    open({
      breakdown: [{ ...READ, proposal: null }],
      call: () =>
        new Promise((_, reject) => {
          refuse = reject;
        }),
    });
    expect(await screen.findByText("Koklo découpe la version en tickets…")).toBeTruthy();
    refuse({ key: "tickets.error.nothingToBreakDown" });
    expect(await screen.findByText("Rien à découper pour l’instant")).toBeTruthy();
  });

  it("offers to try again when Koklo's proposal failed", async () => {
    let calls = 0;
    const { user, write } = open({
      breakdown: [{ ...READ, proposal: null }],
      call: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("down")) : new Promise(() => undefined);
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Koklo n’a pas pu proposer le découpage.",
    );
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("reads only for a Designer: no proposal asked, no creation", async () => {
    const { write } = open({ breakdown: [{ ...READ, proposal: null, canManage: false }] });
    expect(
      await screen.findByText(
        "Aucun découpage proposé pour l’instant. Seuls les développeurs, les administrateurs et le propriétaire créent les tickets.",
      ),
    ).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
    cleanup();
    open({
      breakdown: [{ ...READ, canManage: false, signature: { by: null, at: READ.signature!.at } }],
    });
    expect(
      await screen.findByText("Signée le 9 févr. · 28 fonctionnalités, 14 écrans"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Créer les 14 tickets" })).toBeNull();
  });

  it("opens the sprints once the tickets exist, and offers to read again when the breakdown fails", async () => {
    const { user, navigate } = open({ breakdown: [{ ...READ, brokenDown: true, proposal: null }] });
    await user.click(await screen.findByRole("button", { name: "Voir les sprints" }));
    expect(navigate).toHaveBeenCalledWith("/sprints");
    cleanup();
    const failing = open({ breakdown: [] });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Les tickets n’ont pas pu être lus.",
    );
    await failing.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(failing.read).toHaveBeenCalledWith("tickets.breakdown", {
      projectId: "p1",
      versionId: "0.1.0",
    });
  });
});
