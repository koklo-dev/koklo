import { type OperationContext, runOperation } from "@koklo/kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ticketsPullRequests,
  ticketsScreenChecks,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import {
  normalized,
  reasonOf,
  searchTickets,
  sprintState,
  waitingTickets,
} from "../src/domain/sprints.ts";
import { readSprints, searchTicketsOperation } from "../src/operations/sprints.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const SIGNED = [
  { number: "0.1.0", state: "construction" },
  { number: "0.2.0", state: "framing" },
];

/** Board FinTickets: 14 tickets in 2 sprints, sprint 1 done, 2 of sprint 2; TK-111 blocked. */
const TITLES = [
  "Afficher les prestations",
  "Connexion de l’équipe par lien",
  "Gérer les accès des employées",
  "Réserver sans compte",
  "Confirmer par e-mail",
  "Agenda du jour",
  "Bloquer des créneaux",
  "Annuler ou déplacer depuis l’e-mail",
  "Rappels par SMS et par e-mail",
  "Payer l’acompte",
  "Rembourser et libérer le créneau",
  "Choisir son créneau",
  "Choisir une employée",
  "Réglages du salon",
];
const TICKETS = TITLES.map((title, index) => ({
  number: 101 + index,
  title,
  sprint: index < 7 ? 1 : 2,
  state: index < 9 ? "done" : index === 9 ? "in_review" : "in_progress",
  assigneeId: index === 11 ? "khadija" : "moussa",
  blockedReason: index === 10 ? "attend la clé Stripe de test" : null,
}));
const SPRINTS = [
  { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24" },
  { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17" },
];

function contextOf(
  options: {
    versions?: unknown[];
    signature?: unknown;
    getFails?: boolean;
    tickets?: unknown[];
    pulls?: unknown[];
  } = {},
) {
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") return { versions: options.versions ?? SIGNED };
    if (operation === "versions.get") {
      if (options.getFails) throw new Error("down");
      return {
        signature:
          options.signature === undefined
            ? { at: "2027-02-09T10:00:00.000Z", by: "Marie Lefèvre" }
            : options.signature,
      };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown) => {
    if (table === ticketsTickets) return options.tickets ?? TICKETS;
    if (table === ticketsSprints) return SPRINTS;
    if (table === ticketsPullRequests) return options.pulls ?? [];
    // No built screen was pushed (KO-908).
    if (table === ticketsScreenChecks) return [];
    throw new Error("Unexpected table");
  });
  const names = vi.fn(
    async (ids: readonly string[]) =>
      new Map(ids.filter((id) => id === "moussa").map((id) => [id, "Moussa Koné"])),
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    timeZone: "Europe/Paris",
    actor: { kind: "person", userId: "awa" },
    can: async () => true,
    call,
    db: { select },
    people: { names },
  } as unknown as OperationContext;
  return { ctx, call, select, names };
}

afterEach(() => vi.useRealTimers());

describe("the Sprints page's rules (KO-903)", () => {
  it("says a sprint is done once all its tickets are, upcoming before its first day, else in progress", () => {
    expect(sprintState({ startsOn: "2027-02-10", total: 7, done: 7 }, "2027-02-19")).toBe("done");
    expect(sprintState({ startsOn: "2027-02-18", total: 7, done: 2 }, "2027-02-19")).toBe(
      "in_progress",
    );
    expect(sprintState({ startsOn: "2027-02-25", total: 7, done: 0 }, "2027-02-19")).toBe(
      "upcoming",
    );
    expect(sprintState({ startsOn: "2027-02-18", total: 0, done: 0 }, "2027-02-18")).toBe(
      "in_progress",
    );
  });

  it("lists a pull request to review, then a blocked ticket, then a screen drift, whatever their numbers", () => {
    const base = { title: "T", state: "in_progress", assigneeId: null, blockedReason: null };
    const waiting = waitingTickets([
      { ...base, number: 112, drift: 6.4 },
      { ...base, number: 111, blockedReason: " attend la clé Stripe de test " },
      { ...base, number: 110, review: true, drift: 9 },
      { ...base, number: 113 },
      { ...base, number: 109, state: "done", blockedReason: "oublié" },
      { ...base, number: 108, review: true },
    ]);
    expect(waiting.map((ticket) => [ticket.key, ticket.reason])).toEqual([
      ["TK-108", { kind: "review" }],
      ["TK-110", { kind: "review" }],
      ["TK-111", { kind: "blocked", reason: "attend la clé Stripe de test" }],
      ["TK-112", { kind: "drift", pixels: 6 }],
    ]);
    expect(reasonOf({ ...base, number: 1, blockedReason: "   ", drift: 0 })).toBeNull();
  });

  it("finds tickets by number or title, accents and case aside", () => {
    expect(searchTickets(TICKETS, "TK-11").map((ticket) => ticket.number)).toEqual([
      110, 111, 112, 113, 114,
    ]);
    expect(searchTickets(TICKETS, "creneau").map((ticket) => ticket.number)).toEqual([
      107, 111, 112,
    ]);
    expect(searchTickets(TICKETS, "  ")).toEqual([]);
    expect(normalized("  Réglages   du SALON ")).toBe("reglages du salon");
  });
});

describe("tickets.sprints (KO-903)", () => {
  it("gives board FinTickets: the signature's day, the sprints with their state and TK-111 blocked", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-19T09:00:00.000Z"));
    const { ctx, call, names } = contextOf();
    const out = await runOperation(readSprints, { projectId: PROJECT }, ctx);
    expect(out).toEqual({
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
          key: "TK-111",
          title: "Rembourser et libérer le créneau",
          assignee: { id: "moussa", name: "Moussa Koné" },
          reason: { kind: "blocked", reason: "attend la clé Stripe de test" },
        },
      ],
    });
    expect(call).toHaveBeenCalledWith("versions.get", { projectId: PROJECT, version: "0.1.0" });
    expect(names).toHaveBeenCalledWith(["moussa"]);
  });

  it("reads a former member's ticket without her name, and nobody's without a person", async () => {
    const blocked = (assigneeId: string | null, number: number) => ({
      ...TICKETS[0],
      number,
      state: "to_do",
      assigneeId,
      blockedReason: "attend",
    });
    const { ctx } = contextOf({ tickets: [blocked("gone", 120), blocked(null, 121)] });
    const out = await runOperation(readSprints, { projectId: PROJECT }, ctx);
    expect(out.waiting.map((ticket) => ticket.assignee)).toEqual([
      { id: "gone", name: null },
      null,
    ]);
  });

  it("says nothing of the signature when Versions cannot say, and nothing at all before any signature", async () => {
    const failing = contextOf({ getFails: true, tickets: [] });
    const out = await runOperation(readSprints, { projectId: PROJECT }, failing.ctx);
    expect(out.signedAt).toBeNull();
    expect(out.waiting).toEqual([]);
    expect(failing.names).not.toHaveBeenCalled();
    const unsigned = contextOf({ versions: [{ number: "0.1.0", state: "framing" }] });
    expect(await runOperation(readSprints, { projectId: PROJECT }, unsigned.ctx)).toEqual({
      version: null,
      signedAt: null,
      tickets: { total: 0, done: 0 },
      sprints: [],
      waiting: [],
    });
    expect(unsigned.select).not.toHaveBeenCalled();
  });
});

describe("tickets.search (KO-903)", () => {
  it("lists TK-110 to TK-114 for TK-11, and gives ⌘K at most its limit", async () => {
    const { ctx } = contextOf();
    const out = await runOperation(
      searchTicketsOperation,
      { projectId: PROJECT, query: "TK-11", limit: 2 },
      ctx,
    );
    expect(out.total).toBe(5);
    expect(out.tickets.map((ticket) => ticket.key)).toEqual([
      "TK-110",
      "TK-111",
      "TK-112",
      "TK-113",
      "TK-114",
    ]);
    expect(out.tickets[1]).toEqual({
      key: "TK-111",
      title: "Rembourser et libérer le créneau",
      sprint: 2,
      state: "in_progress",
      blocked: true,
    });
    expect(out.items).toEqual([
      {
        id: "TK-110",
        title: "Payer l’acompte",
        detail: { key: "tickets.search.where", params: { key: "TK-110", sprint: 2 } },
        app: "tickets",
        path: "/ticket/TK-110",
      },
      {
        id: "TK-111",
        title: "Rembourser et libérer le créneau",
        detail: { key: "tickets.search.where", params: { key: "TK-111", sprint: 2 } },
        app: "tickets",
        path: "/ticket/TK-111",
      },
    ]);
  });

  it("finds nothing on the organization's desktop or before any signature", async () => {
    const { ctx, select } = contextOf({ versions: [] });
    expect(await runOperation(searchTicketsOperation, { query: "TK" }, ctx)).toEqual({
      items: [],
      tickets: [],
      total: 0,
    });
    expect(
      await runOperation(searchTicketsOperation, { projectId: PROJECT, query: "TK" }, ctx),
    ).toEqual({ items: [], tickets: [], total: 0 });
    expect(select).not.toHaveBeenCalled();
  });
});
