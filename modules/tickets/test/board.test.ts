import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsBreakdowns,
  ticketsPullRequests,
  ticketsScreenChecks,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import { changedPlaces, columnOf, moveTicket, stateOf } from "../src/domain/board.ts";
import type { TicketState } from "../src/domain/tickets.ts";
import {
  assignTicket,
  blockTicket,
  moveTicketOperation,
  readSprint,
  unblockTicket,
} from "../src/operations/board.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** Sprint 2 of boards FinTicketsSprint and FinTicketsListe: 3, 1, 1 and 2 tickets; TK-111 blocked. */
function board() {
  const row = (
    number: number,
    state: TicketState,
    position: number,
    extra: Record<string, unknown> = {},
  ) => ({
    id: `id-${number}`,
    number,
    title: `Ticket ${number}`,
    version: "0.1.0",
    sprint: 2,
    state,
    position,
    screenId: "S-06",
    featureIds: ["F-016", "F-017"],
    blockedReason: null as string | null,
    assigneeId: "moussa" as string | null,
    doneAt: null,
    ...extra,
  });
  return [
    row(111, "to_do", 0, { blockedReason: "attend la clé Stripe de test" }),
    row(113, "to_do", 1, { assigneeId: "karim", screenId: "S-03", featureIds: ["F-010"] }),
    row(114, "to_do", 2, { screenId: null }),
    row(112, "in_progress", 0, { assigneeId: null }),
    row(110, "in_review", 0),
    row(108, "done", 0),
    row(109, "done", 1),
    row(101, "done", 0, { sprint: 1 }),
  ];
}

/** TK-110's pull request #42 is open (KO-907); TK-108's #40 was merged. */
const PULLS = [
  { ticketId: "id-110", number: 42, state: "open", openedAt: new Date("2027-02-19T10:42:00Z") },
  { ticketId: "id-108", number: 40, state: "merged", openedAt: new Date("2027-02-18T10:00:00Z") },
];

const SPRINTS = [
  { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17" },
  { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24" },
];

function contextOf(
  options: { tickets?: ReturnType<typeof board>; canManage?: boolean; teamFails?: boolean } = {},
) {
  const rows = options.tickets ?? board();
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") {
      return { versions: [{ number: "0.1.0", state: "construction" }] };
    }
    if (operation === "team.members") {
      if (options.teamFails) throw new Error("down");
      return {
        members: [
          { id: "moussa", name: "Moussa Kane", role: "developer" },
          { id: "karim", name: "Karim Haidara", role: "developer" },
        ],
      };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown, query?: { where?: Record<string, unknown> }) => {
    const where = query?.where ?? {};
    const matches = (row: Record<string, unknown>) =>
      Object.entries(where).every(([key, value]) => !(key in row) || row[key] === value);
    if (table === ticketsTickets) return rows.filter(matches);
    // Moussa's agent works on TK-112 (KO-906).
    if (table === ticketsSessions)
      return [{ ticketId: "id-112", state: "working" }].filter(matches);
    if (table === ticketsSprints) return SPRINTS.filter(matches);
    // TK-113's pull request #44 waits for a review (KO-907); #40 of TK-101 was merged.
    if (table === ticketsPullRequests) return PULLS;
    if (table === ticketsBreakdowns) {
      return [
        {
          appliedAt: new Date(),
          proposal: [
            { screen: "S-06", screenTitle: "Paiement de l’acompte" },
            { screen: "S-03", screenTitle: "Détail d’une prestation" },
          ],
        },
        { appliedAt: null, proposal: [{ screen: "S-03", screenTitle: "Ancien titre" }] },
      ];
    }
    // No built screen was pushed (KO-908).
    if (table === ticketsScreenChecks) return [];
    throw new Error("Unexpected table");
  });
  const update = vi.fn(
    async (_table: unknown, where: { id: string }, changes: Record<string, unknown>) => {
      const row = rows.find((candidate) => candidate.id === where.id);
      if (!row) return [];
      Object.assign(row, changes);
      return [row];
    },
  );
  const emit = vi.fn(async () => undefined);
  const names = vi.fn(
    async (ids: readonly string[]) =>
      new Map(
        ids
          .filter((id) => id === "moussa" || id === "karim")
          .map((id) => [id, id === "moussa" ? "Moussa Kane" : "Karim Haidara"]),
      ),
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    timeZone: "Europe/Paris",
    actor: { kind: "person", userId: "karim" },
    can: async () => options.canManage ?? true,
    call,
    emit,
    db: { select, update },
    people: { names },
  } as unknown as OperationContext;
  return { ctx, call, update, emit, rows };
}

describe("a sprint's board rules (KO-904)", () => {
  const placed = board().map(({ number, sprint, state, position }) => ({
    number,
    sprint,
    state,
    position,
  }));
  const keys = (tickets: typeof placed, state: TicketState, sprint = 2) =>
    columnOf(tickets, sprint, state).map((ticket) => ticket.number);

  it("orders a column by place, then by number", () => {
    const tied = [
      { number: 3, sprint: 1, state: "to_do" as const, position: 0 },
      { number: 2, sprint: 1, state: "to_do" as const, position: 0 },
      { number: 1, sprint: 1, state: "to_do" as const, position: 1 },
    ];
    expect(columnOf(tied, 1, "to_do").map((ticket) => ticket.number)).toEqual([2, 3, 1]);
  });

  it("puts a ticket at its place in another column and closes up the column it left", () => {
    const after = moveTicket(placed, 113, { state: "in_progress", position: 0 });
    expect(keys(after, "in_progress")).toEqual([113, 112]);
    expect(keys(after, "to_do")).toEqual([111, 114]);
    expect(columnOf(after, 2, "to_do").map((ticket) => ticket.position)).toEqual([0, 1]);
    expect(changedPlaces(placed, after).map((ticket) => ticket.number)).toEqual([113, 114, 112]);
  });

  it("moves a ticket inside its column, to the end without a place, and to another sprint", () => {
    expect(keys(moveTicket(placed, 114, { position: 0 }), "to_do")).toEqual([114, 111, 113]);
    expect(keys(moveTicket(placed, 111, { position: 99 }), "to_do")).toEqual([113, 114, 111]);
    expect(keys(moveTicket(placed, 111, { state: "done" }), "done")).toEqual([108, 109, 111]);
    const moved = moveTicket(placed, 109, { sprint: 1 });
    expect(keys(moved, "done", 1)).toEqual([101, 109]);
    expect(keys(moved, "done")).toEqual([108]);
    expect(moveTicket(placed, 999, { state: "done" })).toEqual(placed);
  });

  it("reads an unknown state as to do", () => {
    expect(stateOf("in_review")).toBe("in_review");
    expect(stateOf("archived")).toBe("to_do");
  });
});

describe("tickets.sprint (KO-904)", () => {
  it("gives sprint 2's columns, its counts, the screens' titles and the people to give a ticket to", async () => {
    const { ctx } = contextOf();
    const read = await runOperation(readSprint, { projectId: PROJECT, sprint: 2 }, ctx);
    expect(read.sprint).toMatchObject({ number: 2, total: 7, done: 2 });
    expect(read.sprints).toEqual([1, 2]);
    expect(read.tickets.map((ticket) => [ticket.key, ticket.state, ticket.position])).toEqual([
      ["TK-111", "to_do", 0],
      ["TK-113", "to_do", 1],
      ["TK-114", "to_do", 2],
      ["TK-112", "in_progress", 0],
      ["TK-110", "in_review", 0],
      ["TK-108", "done", 0],
      ["TK-109", "done", 1],
    ]);
    expect(read.tickets[0]).toEqual({
      key: "TK-111",
      number: 111,
      title: "Ticket 111",
      state: "to_do",
      position: 0,
      blockedReason: "attend la clé Stripe de test",
      assignee: { id: "moussa", name: "Moussa Kane" },
      screen: { id: "S-06", title: "Paiement de l’acompte" },
      features: 2,
      agent: false,
      drift: null,
      pullRequest: null,
      defect: null,
    });
    expect(read.tickets[1]?.screen).toEqual({ id: "S-03", title: "Détail d’une prestation" });
    // Its open pull request on TK-110's card; a merged one is no longer on TK-108's (KO-907).
    expect(read.tickets[4]?.pullRequest).toEqual({ number: 42 });
    expect(read.tickets[5]?.pullRequest).toBeNull();
    expect(read.tickets[2]?.screen).toBeNull();
    expect(read.tickets[3]?.assignee).toBeNull();
    expect(read.tickets.filter((ticket) => ticket.agent).map((ticket) => ticket.key)).toEqual([
      "TK-112",
    ]);
    expect(read.people.map((person) => person.name)).toEqual(["Moussa Kane", "Karim Haidara"]);
    expect(read.canManage).toBe(true);
  });

  it("lists nobody to give tickets to for a Designer, and none when the team cannot be read", async () => {
    const designer = await runOperation(
      readSprint,
      { projectId: PROJECT, sprint: 2 },
      contextOf({ canManage: false }).ctx,
    );
    expect(designer).toMatchObject({ canManage: false, people: [] });
    const down = await runOperation(
      readSprint,
      { projectId: PROJECT, sprint: 2 },
      contextOf({ teamFails: true }).ctx,
    );
    expect(down.people).toEqual([]);
  });

  it("says when the version has no such sprint, and before any signed version", async () => {
    const { ctx, call } = contextOf();
    const none = await runOperation(readSprint, { projectId: PROJECT, sprint: 7 }, ctx);
    expect(none).toMatchObject({ sprint: null, sprints: [1, 2], tickets: [] });
    call.mockImplementation(async () => ({ versions: [{ number: "0.1.0", state: "framing" }] }));
    const unsigned = await runOperation(readSprint, { projectId: PROJECT, sprint: 1 }, ctx);
    expect(unsigned).toMatchObject({ version: null, sprint: null, sprints: [] });
  });
});

describe("moving, giving and flagging a ticket (KO-904)", () => {
  it("moves TK-113 to in progress, tells the windows and logs who moved it where", async () => {
    const { ctx, emit, rows } = contextOf();
    const moved = await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "TK-113", state: "in_progress", position: 0 },
      ctx,
    );
    expect(moved).toMatchObject({
      key: "TK-113",
      state: "in_progress",
      position: 0,
      sprint: 2,
      from: { state: "to_do", sprint: 2 },
    });
    expect(rows.find((row) => row.number === 112)?.position).toBe(1);
    expect(rows.find((row) => row.number === 114)?.position).toBe(1);
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 1 });
    expect(moveTicketOperation.log?.({ input: {} as never, output: moved })).toEqual({
      key: "tickets.log.moved",
      params: { key: "TK-113", state: "in_progress" },
    });
  });

  it("keeps a blocked ticket blocked, dates it done and undates it when it leaves done", async () => {
    const { ctx, rows } = contextOf();
    await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "111", state: "done" },
      ctx,
    );
    const ticket = rows.find((row) => row.number === 111);
    expect(ticket).toMatchObject({ state: "done", blockedReason: "attend la clé Stripe de test" });
    expect(ticket?.doneAt).toBeInstanceOf(Date);
    await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "tk-111", state: "to_do" },
      ctx,
    );
    expect(rows.find((row) => row.number === 111)?.doneAt).toBeNull();
  });

  it("moves a ticket to another sprint, logs it, and logs nothing for a new place in its column", async () => {
    const { ctx } = contextOf();
    const sprint = await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "TK-109", sprint: 1 },
      ctx,
    );
    expect(moveTicketOperation.log?.({ input: {} as never, output: sprint })).toEqual({
      key: "tickets.log.movedSprint",
      params: { key: "TK-109", sprint: 1 },
    });
    const place = await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "TK-114", position: 0 },
      ctx,
    );
    expect(place.position).toBe(0);
    expect(moveTicketOperation.log?.({ input: {} as never, output: place })).toBeNull();
  });

  it("refuses a move that says nowhere, to a sprint the version lacks, and an unknown ticket", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(moveTicketOperation, { projectId: PROJECT, ticket: "TK-113" }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.nowhere" });
    await expect(
      runOperation(moveTicketOperation, { projectId: PROJECT, ticket: "TK-113", sprint: 5 }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noSprint", params: { sprint: 5 } });
    await expect(
      runOperation(
        moveTicketOperation,
        { projectId: PROJECT, ticket: "TK-999", state: "done" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noTicket", params: { key: "TK-999" } });
  });

  it("gives a ticket to a member, to nobody, and refuses someone outside the project", async () => {
    const { ctx, rows } = contextOf();
    const given = await runOperation(
      assignTicket,
      { projectId: PROJECT, ticket: "TK-112", assigneeId: "karim" },
      ctx,
    );
    expect(given).toMatchObject({ key: "TK-112", assigneeId: "karim" });
    expect(assignTicket.log?.({ input: {} as never, output: given })?.key).toBe(
      "tickets.log.assigned",
    );
    const nobody = await runOperation(
      assignTicket,
      { projectId: PROJECT, ticket: "TK-112", assigneeId: null },
      ctx,
    );
    expect(rows.find((row) => row.number === 112)?.assigneeId).toBeNull();
    expect(assignTicket.log?.({ input: {} as never, output: nobody })?.key).toBe(
      "tickets.log.unassigned",
    );
    await expect(
      runOperation(
        assignTicket,
        { projectId: PROJECT, ticket: "TK-112", assigneeId: "marie" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "tickets.error.notMember" });
  });

  it("flags a ticket blocked with its reason (120 characters at most) and clears it", async () => {
    const { ctx, emit, rows } = contextOf();
    const blocked = await runOperation(
      blockTicket,
      { projectId: PROJECT, ticket: "TK-113", reason: "  attend les textes de Marie " },
      ctx,
    );
    expect(blocked).toMatchObject({ blockedReason: "attend les textes de Marie", state: "to_do" });
    expect(blockTicket.log?.({ input: {} as never, output: blocked })).toEqual({
      key: "tickets.log.blocked",
      params: { key: "TK-113" },
    });
    await expect(
      runOperation(
        blockTicket,
        { projectId: PROJECT, ticket: "TK-113", reason: "x".repeat(121) },
        ctx,
      ),
    ).rejects.toThrow();
    const cleared = await runOperation(
      unblockTicket,
      { projectId: PROJECT, ticket: "TK-113" },
      ctx,
    );
    expect(cleared.blockedReason).toBeNull();
    expect(rows.find((row) => row.number === 113)?.blockedReason).toBeNull();
    expect(unblockTicket.log?.({ input: {} as never, output: cleared })?.key).toBe(
      "tickets.log.unblocked",
    );
    emit.mockClear();
    await runOperation(unblockTicket, { projectId: PROJECT, ticket: "TK-113" }, ctx);
    expect(emit).not.toHaveBeenCalled();
  });
});
