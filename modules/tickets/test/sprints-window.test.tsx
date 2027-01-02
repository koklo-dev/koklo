// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRead } from "../src/operations/overview.ts";
import type { SearchRead, SprintsRead } from "../src/operations/sprints.ts";
import TicketsScreen from "../src/ui/app/tickets-screen.tsx";

let current: ModuleHost;
const shell = { openApp: vi.fn(), hasApp: () => true };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

/** Board FinTickets: TK-110 to review, TK-111 blocked, TK-112 drifting by 6 px; sprint 1 done, sprint 2 going. */
const SPRINTS: SprintsRead = {
  version: { number: "0.1.0", state: "construction" },
  signedAt: "2027-02-09T10:00:00.000Z",
  tickets: { total: 14, done: 9 },
  sprints: [
    {
      number: 1,
      startsOn: "2027-02-10",
      endsOn: "2027-02-17",
      total: 7,
      done: 7,
      state: "done",
    },
    {
      number: 2,
      startsOn: "2027-02-18",
      endsOn: "2027-02-24",
      total: 7,
      done: 2,
      state: "in_progress",
    },
  ],
  waiting: [
    {
      key: "TK-110",
      title: "Payer l’acompte",
      assignee: { id: "moussa", name: "Moussa Koné" },
      reason: { kind: "review" },
    },
    {
      key: "TK-111",
      title: "Rembourser et libérer le créneau",
      assignee: { id: "moussa", name: "Moussa Koné" },
      reason: { kind: "blocked", reason: "attend la clé Stripe de test" },
    },
    {
      key: "TK-112",
      title: "Choisir son créneau",
      assignee: null,
      reason: { kind: "drift", pixels: 6 },
    },
  ],
};

const FOUND: SearchRead = {
  items: [],
  tickets: [110, 111, 112, 113, 114].map((number) => ({
    key: `TK-${number}`,
    title: `Ticket ${number}`,
    sprint: 2,
    state: number === 110 ? "in_review" : "in_progress",
    blocked: number === 111,
  })),
  total: 5,
};

function open(answers: {
  sprints?: () => Promise<SprintsRead>;
  search?: (input: unknown) => Promise<SearchRead>;
}) {
  const read = vi.fn((operation: string, input: unknown) => {
    if (operation === "tickets.overview") return Promise.resolve(OVERVIEW);
    if (operation === "tickets.sprints") return (answers.sprints ?? (async () => SPRINTS))();
    if (operation === "tickets.search") return (answers.search ?? (async () => FOUND))(input);
    return Promise.reject(new Error(operation));
  });
  const navigate = vi.fn();
  current = {
    projectId: "p1",
    version: "0.1.0",
    call: vi.fn(() => Promise.reject(new Error("The window reads through host.read."))),
    read,
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
    onChanged: () => () => undefined,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TicketsScreen appKey="tickets" path="/sprints" params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { read, navigate, view, user: userEvent.setup() };
}

const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent);

describe("the Sprints page (KO-903, board FinTickets)", () => {
  it("shows the counts with the signature's day, what waits in its order, and the sprints", async () => {
    const { read, view } = open({});
    expect(
      await screen.findByText(
        "14 tickets en 2 sprints · 9 terminés · tirés de la version signée le 9 févr.",
      ),
    ).toBeTruthy();
    expect(read).toHaveBeenCalledWith("tickets.sprints", { projectId: "p1", versionId: "0.1.0" });
    const waiting = screen.getByRole("region", { name: "À regarder maintenant" });
    expect(texts(within(waiting).getAllByRole("listitem"))).toEqual([
      "TK-110MKPayer l’acompte · avec Moussa Konérate_reviewPull request à relirechevron_right",
      "TK-111MKRembourser et libérer le créneau · avec Moussa KonéblockBloqué : attend la clé Stripe de testchevron_right",
      "TK-112Choisir son créneaudifferenceÉcart de 6 px avec l’écran validéchevron_right",
    ]);
    const table = screen.getByRole("table", { name: "Sprints de v0.1.0" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(texts(rows)).toEqual([
      "Sprint 1Du 10 au 17 févr.7 sur 7 terminésTerminéchevron_right",
      "Sprint 2Du 18 au 24 févr.2 sur 7 terminésEn courschevron_right",
    ]);
    expect(
      within(table)
        .getAllByRole("progressbar")
        .map((bar) => bar.getAttribute("aria-valuenow")),
    ).toEqual(["7", "2"]);
    expect(screen.getByText("1–2 sur 2")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Pages des sprints" })).toBeNull();
    await axeClean(view.container);
  });

  it("hides what waits when nothing does, says a sprint to come, and pages past 10 sprints", async () => {
    const sprints = Array.from({ length: 12 }, (_, index) => ({
      number: index + 1,
      startsOn: index === 11 ? "2027-03-03" : "2027-02-24",
      endsOn: index === 11 ? "2027-04-02" : "2027-02-28",
      total: 7,
      done: 0,
      state: index === 11 ? ("upcoming" as const) : ("in_progress" as const),
    }));
    const { user } = open({
      sprints: async () => ({ ...SPRINTS, signedAt: null, waiting: [], sprints }),
    });
    expect(await screen.findByText("14 tickets en 12 sprints · 9 terminés")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "À regarder maintenant" })).toBeNull();
    expect(screen.getByText("1–10 sur 12")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(texts(rows)).toEqual([
      "Sprint 11Du 24 au 28 févr.0 sur 7 terminéEn courschevron_right",
      "Sprint 12Du 3 mars au 2 avr.0 sur 7 terminéÀ venirchevron_right",
    ]);
  });

  it("lists TK-110 to TK-114 when TK-11 is typed, and comes back when the search is cleared", async () => {
    const search = vi.fn(async () => FOUND);
    const { user, navigate } = open({ search });
    const field = await screen.findByRole("searchbox", { name: "Rechercher un ticket" });
    await user.keyboard("/");
    expect(document.activeElement).toBe(field);
    await user.type(field, "TK-11");
    const results = await screen.findByRole("region", { name: "5 tickets pour « TK-11 »" });
    expect(texts(within(results).getAllByRole("listitem"))).toEqual([
      "TK-110Ticket 110Sprint 2 · À relire",
      "TK-111Ticket 111Sprint 2 · En coursBloqué",
      "TK-112Ticket 112Sprint 2 · En cours",
      "TK-113Ticket 113Sprint 2 · En cours",
      "TK-114Ticket 114Sprint 2 · En cours",
    ]);
    expect(search).toHaveBeenLastCalledWith({
      projectId: "p1",
      versionId: "0.1.0",
      query: "TK-11",
    });
    expect(screen.queryByRole("region", { name: "À regarder maintenant" })).toBeNull();
    await user.click(within(results).getByRole("button", { name: "Ticket 112" }));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-112");
    await user.click(within(results).getByText("TK-113"));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-113");
    await user.click(field);
    await user.keyboard("{Escape}");
    const waiting = await screen.findByRole("region", { name: "À regarder maintenant" });
    // A waiting row opens its ticket (KO-905), from its title or anywhere on the row.
    await user.click(within(waiting).getByRole("button", { name: /^Payer l’acompte/ }));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-110");
    await user.click(within(waiting).getByText("Écart de 6 px avec l’écran validé"));
    expect(navigate).toHaveBeenLastCalledWith("/ticket/TK-112");
  });

  it("says when nothing is found, past the first 50, and when the search failed", async () => {
    let answer: () => Promise<SearchRead> = async () => ({ items: [], tickets: [], total: 0 });
    const { user } = open({ search: () => answer() });
    const field = await screen.findByRole("searchbox", { name: "Rechercher un ticket" });
    await user.type(field, "zz");
    expect(await screen.findByText("Aucun ticket pour « zz »")).toBeTruthy();
    answer = async () => ({ ...FOUND, total: 60 });
    await user.type(field, "z");
    expect(
      await screen.findByText("Les 5 premiers sont listés : précisez la recherche."),
    ).toBeTruthy();
    answer = () => Promise.reject(new Error("down"));
    await user.type(field, "z");
    expect(
      await screen.findByText("La recherche n’a pas abouti. Réessayez dans un instant."),
    ).toBeTruthy();
  });

  it("shows the reading, a failure with Réessayer, and no sprint with the way to the breakdown", async () => {
    let answer: () => Promise<SprintsRead> = () => new Promise(() => undefined);
    open({ sprints: () => answer() });
    expect(await screen.findByText("Lecture des tickets…")).toBeTruthy();
    cleanup();
    answer = () => Promise.reject(new Error("down"));
    const failed = open({ sprints: () => answer() });
    expect(await screen.findByRole("alert")).toBeTruthy();
    answer = async () => SPRINTS;
    await failed.user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("region", { name: "À regarder maintenant" })).toBeTruthy();
    cleanup();
    const empty = open({ sprints: async () => ({ ...SPRINTS, sprints: [], waiting: [] }) });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Aucun sprint pour l’instant" }),
    ).toBeTruthy();
    await empty.user.click(screen.getByRole("button", { name: "Voir le découpage" }));
    expect(empty.navigate).toHaveBeenCalledWith("/breakdown");
  });

  it("waits for the person to stop typing before searching", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const search = vi.fn(async () => FOUND);
    open({ search });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const field = screen.getByRole("searchbox", { name: "Rechercher un ticket" });
    for (const value of ["T", "TK", "TK-"]) {
      fireEvent.change(field, { target: { value } });
    }
    expect(search).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(search).toHaveBeenCalledTimes(1);
  });
});

async function axeClean(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}
