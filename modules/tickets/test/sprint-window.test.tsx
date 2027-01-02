// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SprintRead } from "../src/operations/board.ts";
import type { OverviewRead } from "../src/operations/overview.ts";
import { VIEW_KEY } from "../src/ui/app/sprint.tsx";
import TicketsScreen from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => true, layer: null };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OVERVIEW: OverviewRead = {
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

const moussa = { id: "moussa", name: "Moussa Kane" };
const karim = { id: "karim", name: "Karim Haidara" };

/** Sprint 2 of boards FinTicketsSprint and FinTicketsListe. */
function sprintOf(canManage = true): SprintRead {
  const ticket = (
    number: number,
    title: string,
    state: SprintRead["tickets"][number]["state"],
    position: number,
    extra: Partial<SprintRead["tickets"][number]> = {},
  ) => ({
    key: `TK-${number}`,
    number,
    title,
    state,
    position,
    blockedReason: null,
    assignee: moussa,
    screen: { id: "S-06", title: "Paiement de l’acompte" },
    features: 3,
    agent: false,
    drift: null,
    pullRequest: null,
    defect: null,
    ...extra,
  });
  return {
    version: { number: "0.1.0", state: "construction" },
    sprint: {
      number: 2,
      startsOn: "2027-02-18",
      endsOn: "2027-02-24",
      total: 7,
      done: 2,
      state: "in_progress",
    },
    sprints: [1, 2],
    tickets: [
      ticket(111, "Rembourser et libérer le créneau", "to_do", 0, {
        blockedReason: "attend la clé Stripe de test",
        features: 2,
      }),
      ticket(113, "Plusieurs prestations, pour une proche", "to_do", 1, {
        assignee: karim,
        features: 2,
        screen: { id: "S-03", title: "Détail d’une prestation" },
      }),
      ticket(114, "Imprimer la semaine", "to_do", 2, { features: 1, screen: null }),
      ticket(112, "Choisir son créneau", "in_progress", 0, {
        assignee: karim,
        agent: true,
        drift: 6,
        screen: { id: "S-04", title: null },
      }),
      ticket(110, "Payer l’acompte", "in_review", 0, { agent: true, pullRequest: { number: 42 } }),
      ticket(108, "Annuler ou déplacer depuis l’e-mail", "done", 0, { assignee: karim }),
      ticket(109, "Rappels par SMS et par e-mail", "done", 1, { assignee: null }),
    ],
    people: [moussa, karim],
    canManage,
  };
}

function open(
  options: {
    path?: string;
    sprint?: () => Promise<SprintRead>;
    call?: (operation: string, input: unknown) => Promise<unknown>;
  } = {},
) {
  const read = vi.fn((operation: string) => {
    if (operation === "tickets.overview") return Promise.resolve(OVERVIEW);
    if (operation === "tickets.sprint") return (options.sprint ?? (async () => sprintOf()))();
    return Promise.reject(new Error(operation));
  });
  const call = vi.fn(options.call ?? (async () => ({})));
  const changed = vi.fn();
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call,
    read,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
    changed,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TicketsScreen
        appKey="tickets"
        path={options.path ?? "/sprint/2"}
        params={{}}
        navigate={navigate}
      />
    </FormatProvider>,
  );
  return { view, read, call, changed, navigate, user: userEvent.setup() };
}

const column = (name: RegExp) => screen.getByRole("region", { name });
const keysIn = (region: HTMLElement) =>
  within(region)
    .queryAllByRole("listitem")
    .map((item) => item.getAttribute("data-ticket"))
    .filter(Boolean);

/** The sprint is read: its columns or its list stand under its heading. */
const ready = () => screen.findByText(/^Du 18 au 24 févr\./);

async function a11y(container: HTMLElement) {
  const { violations } = await axe.run(container, { rules: { region: { enabled: false } } });
  expect(violations.map((violation) => violation.id)).toEqual([]);
}

async function menuOf(user: ReturnType<typeof userEvent.setup>, key: string) {
  await user.click(screen.getByRole("button", { name: `Actions sur ${key}` }));
  return screen.findByRole("menu");
}

describe("a sprint's board (KO-904, boards FinTicketsSprint and FinTicketsListe)", () => {
  it("shows sprint 2 in four columns of 3, 1, 1 and 2 tickets, TK-111 blocked and TK-112 drifting", async () => {
    const { view, navigate, user } = open();
    expect(await screen.findByRole("heading", { level: 1, name: "Sprint 2" })).toBeTruthy();
    expect((await ready()).textContent).toBe("Du 18 au 24 févr. · 2 sur 7 terminés");
    expect(keysIn(column(/^À faire : 3 tickets/))).toEqual(["111", "113", "114"]);
    expect(keysIn(column(/^En cours : 1 ticket/))).toEqual(["112"]);
    expect(keysIn(column(/^À relire : 1 ticket/))).toEqual(["110"]);
    expect(keysIn(column(/^Terminé : 2 tickets/))).toEqual(["108", "109"]);
    const blocked = within(column(/^À faire/)).getAllByRole("listitem")[0] as HTMLElement;
    expect(blocked.textContent).toContain("Bloqué : attend la clé Stripe de test");
    expect(blocked.textContent).toContain("2 fonctionnalités · S-06 Paiement de l’acompte");
    const drifting = within(column(/^En cours/)).getByRole("listitem");
    expect(drifting.textContent).toContain("Écart de 6 px avec l’écran validé");
    expect(drifting.textContent).toContain("Un agent y travaille");
    expect(drifting.textContent).toContain("3 fonctionnalités · S-04");
    expect(screen.getByText("1 fonctionnalité · Sans écran")).toBeTruthy();
    const line = within(screen.getByRole("list", { name: "Sprints" })).getAllByRole("button")[1];
    expect(line?.getAttribute("aria-current")).toBe("page");
    await user.click(screen.getByRole("button", { name: "Retour aux sprints" }));
    expect(navigate).toHaveBeenCalledWith("/sprints");
    await a11y(view.container);
  });

  it("moves TK-113 to En cours from its menu, at once and for every window", async () => {
    const { call, changed, user } = open();
    await ready();
    const menu = await menuOf(user, "TK-113");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Passer en cours",
      "Passer à relire",
      "Marquer terminé",
      "Changer de sprint",
      "Attribuer à…",
      "Signaler un blocage…",
    ]);
    await user.click(within(menu).getByRole("menuitem", { name: "Passer en cours" }));
    expect(call).toHaveBeenCalledWith("tickets.move", {
      projectId: "p1",
      ticket: "TK-113",
      state: "in_progress",
    });
    expect(keysIn(column(/^En cours : 2 tickets/))).toEqual(["112", "113"]);
    expect(keysIn(column(/^À faire : 2 tickets/))).toEqual(["111", "114"]);
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
  });

  it("drops a dragged card where it lands, and keeps a blocked ticket blocked", async () => {
    const { call } = open();
    await ready();
    const card = within(column(/^À faire/)).getAllByRole("listitem")[0] as HTMLElement;
    const target = within(column(/^En cours/)).getByRole("list");
    const dataTransfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(card, { dataTransfer });
    expect(dataTransfer.setData).toHaveBeenCalledWith("text/plain", "TK-111");
    fireEvent.dragOver(target, { dataTransfer, clientY: 0 });
    fireEvent.drop(target, { dataTransfer, clientY: 0 });
    expect(call).toHaveBeenCalledWith("tickets.move", {
      projectId: "p1",
      ticket: "TK-111",
      state: "in_progress",
      position: 1,
    });
    const moved = within(column(/^En cours : 2 tickets/)).getAllByRole("listitem")[1];
    expect(moved?.textContent).toContain("Bloqué : attend la clé Stripe de test");
  });

  it("asks before marking TK-110 done while its pull request #42 is open", async () => {
    const { call, user } = open();
    await ready();
    const menu = await menuOf(user, "TK-110");
    await user.click(within(menu).getByRole("menuitem", { name: "Marquer terminé" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("La pull request #42 n’est pas fusionnée.");
    expect(call).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Marquer terminé" }));
    expect(call).toHaveBeenCalledWith("tickets.move", {
      projectId: "p1",
      ticket: "TK-110",
      state: "done",
    });
  });

  it("flags TK-113 blocked with a reason of 120 characters at most, and clears TK-111's", async () => {
    const { call, user } = open();
    await ready();
    await user.click(
      within(await menuOf(user, "TK-113")).getByRole("menuitem", { name: "Signaler un blocage…" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Signaler un blocage sur TK-113" });
    const field = within(dialog).getByLabelText("Ce qui bloque");
    expect(field.getAttribute("maxlength")).toBe("120");
    await user.type(field, "attend les textes de Marie");
    await user.click(within(dialog).getByRole("button", { name: "Signaler" }));
    expect(call).toHaveBeenCalledWith("tickets.block", {
      projectId: "p1",
      ticket: "TK-113",
      reason: "attend les textes de Marie",
    });
    expect(await screen.findByText("Bloqué : attend les textes de Marie")).toBeTruthy();
    await user.click(
      within(await menuOf(user, "TK-111")).getByRole("menuitem", { name: "Lever le blocage" }),
    );
    expect(call).toHaveBeenCalledWith("tickets.unblock", { projectId: "p1", ticket: "TK-111" });
    expect(screen.queryByText("Bloqué : attend la clé Stripe de test")).toBeNull();
  });

  it("moves TK-114 to sprint 1 and gives TK-109 to Karim", async () => {
    const { call, user } = open();
    await ready();
    await user.click(
      within(await menuOf(user, "TK-114")).getByRole("menuitem", { name: "Changer de sprint" }),
    );
    const sprints = await screen.findByRole("dialog", { name: "Changer TK-114 de sprint" });
    expect(
      within(sprints).getByRole("button", { name: "Sprint 2" }).getAttribute("aria-pressed"),
    ).toBe("true");
    await user.click(within(sprints).getByRole("button", { name: "Sprint 1" }));
    expect(call).toHaveBeenCalledWith("tickets.move", {
      projectId: "p1",
      ticket: "TK-114",
      sprint: 1,
    });
    expect(keysIn(column(/^À faire/))).toEqual(["111", "113"]);
    await user.click(
      within(await menuOf(user, "TK-109")).getByRole("menuitem", { name: "Attribuer à…" }),
    );
    const people = await screen.findByRole("dialog", { name: "Attribuer TK-109 à…" });
    expect(
      within(people)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toContain("Personne");
    await user.click(within(people).getByRole("button", { name: "Karim Haidara" }));
    expect(call).toHaveBeenCalledWith("tickets.assign", {
      projectId: "p1",
      ticket: "TK-109",
      assigneeId: "karim",
    });
  });

  it("says when a change is refused and reads the sprint again", async () => {
    const { read, user } = open({
      call: async () => {
        throw new Error("refused");
      },
    });
    await ready();
    const before = read.mock.calls.filter(([operation]) => operation === "tickets.sprint").length;
    await user.click(
      within(await menuOf(user, "TK-113")).getByRole("menuitem", { name: "Passer à relire" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Le ticket n’a pas pu être changé. Réessayez dans un instant.",
    );
    const after = read.mock.calls.filter(([operation]) => operation === "tickets.sprint").length;
    expect(after).toBe(before + 1);
  });

  it("shows the list with its state chips, and keeps the choice for the next opening", async () => {
    const { user, navigate } = open();
    await ready();
    await user.click(screen.getByRole("radio", { name: "Liste" }));
    const table = screen.getByRole("table", { name: "Tickets du sprint 2" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual([
      "TK-108",
      "TK-109",
      "TK-110",
      "TK-111",
      "TK-112",
      "TK-113",
      "TK-114",
    ]);
    expect(rows[0]?.textContent).toContain("Karim");
    expect(rows[0]?.textContent).toContain("Terminé");
    expect(rows[2]?.textContent).toContain("À relire");
    expect(rows[3]?.textContent).toContain("Bloqué : attend la clé Stripe de test");
    expect(rows[4]?.textContent).toContain("En cours");
    expect(screen.getByText("1–7 sur 7")).toBeTruthy();
    expect(localStorage.getItem(VIEW_KEY)).toBe("list");
    // A row opens its ticket's page (KO-905).
    await user.click(within(rows[2] as HTMLElement).getAllByRole("button")[0] as HTMLElement);
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-110");
    cleanup();
    open();
    expect(await screen.findByRole("table", { name: "Tickets du sprint 2" })).toBeTruthy();
  });

  it("filters the sprint's tickets as the person types", async () => {
    const { user } = open();
    await ready();
    await user.type(screen.getByRole("searchbox", { name: "Rechercher un ticket" }), "creneau");
    expect(screen.getByText("2 tickets pour « creneau »")).toBeTruthy();
    expect(keysIn(column(/^À faire : 1 ticket/))).toEqual(["111"]);
    expect(keysIn(column(/^En cours : 1 ticket/))).toEqual(["112"]);
  });

  it("opens a ticket's page from its card, its title or anywhere on it but its menu (KO-905)", async () => {
    const { navigate, user } = open();
    await ready();
    await user.click(screen.getByRole("button", { name: /^Payer l’acompte/ }));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-110");
    await user.click(screen.getByText("Écart de 6 px avec l’écran validé"));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-112");
    navigate.mockClear();
    await menuOf(user, "TK-113");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("lets a Designer read the board without moving anything", async () => {
    const { navigate, user } = open({ sprint: async () => sprintOf(false) });
    await ready();
    await user.click(screen.getByText("Imprimer la semaine"));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-114");
    expect(screen.queryByRole("button", { name: /^Actions sur/ })).toBeNull();
    const card = within(column(/^À faire/)).getAllByRole("listitem")[0];
    expect(card?.getAttribute("draggable")).toBe("false");
    expect(
      screen.getByText(
        "Seuls les développeurs, les administrateurs et le propriétaire déplacent les tickets.",
      ),
    ).toBeTruthy();
  });

  it("shows one column at a time with a picker in a narrow window", async () => {
    let report: ((entries: { contentRect: { width: number } }[]) => void) | undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: typeof report) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const { user } = open();
    await ready();
    act(() => report?.([{ contentRect: { width: 400 } }]));
    const picker = screen.getByRole("radiogroup", { name: "Colonne affichée" });
    expect(screen.getAllByRole("region", { name: /tickets?$|aucun ticket$/ })).toHaveLength(1);
    await user.click(within(picker).getByRole("radio", { name: "En cours 1" }));
    expect(keysIn(column(/^En cours/))).toEqual(["112"]);
    expect(screen.queryByRole("region", { name: /^À faire/ })).toBeNull();
  });

  it("says when the sprint does not exist, while reading, and when it cannot be read", async () => {
    const missing = { ...sprintOf(), sprint: null, tickets: [] };
    const { user, navigate } = open({ path: "/sprint/9", sprint: async () => missing });
    expect(await screen.findByRole("heading", { name: "Ce sprint n’existe pas" })).toBeTruthy();
    expect(screen.getByText("v0.1.0 n’a pas de sprint 9.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour aux sprints" }));
    expect(navigate).toHaveBeenCalledWith("/sprints");
    cleanup();
    open({ sprint: () => new Promise(() => undefined) });
    expect(await screen.findByText("Lecture des tickets…")).toBeTruthy();
    cleanup();
    open({ sprint: async () => ({ ...sprintOf(), tickets: [] }) });
    expect(
      await screen.findByRole("heading", { name: "Aucun ticket dans ce sprint" }),
    ).toBeTruthy();
    cleanup();
    open({ sprint: () => Promise.reject(new Error("down")) });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Les tickets n’ont pas pu être lus.",
    );
  });
});
