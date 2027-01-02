import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { ticketsSprints, ticketsTickets } from "../src/db/tables.ts";
import { reasonOf, waitingTickets } from "../src/domain/sprints.ts";
import { defectMoved, moveTicketOperation } from "../src/operations/board.ts";
import { createDefect, readDefects } from "../src/operations/defects.ts";
import { ticketReserves } from "../src/subscriptions.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const RETURN = "00000000-0000-4000-8000-000000000007";

type Row = Record<string, unknown>;

/** v0.1.0 in two sprints, its fourteen tickets done but one; Moussa holds TK-114. */
function contextOf(options: { sprints?: Row[] } = {}) {
  const tickets: Row[] = [
    { id: "id-113", projectId: PROJECT, number: 113, version: "0.1.0", sprint: 2, state: "done" },
    {
      id: "id-114",
      projectId: PROJECT,
      number: 114,
      version: "0.1.0",
      sprint: 2,
      state: "to_do",
      position: 0,
      assigneeId: "moussa",
    },
  ];
  const tables = new Map<unknown, Row[]>([
    [ticketsTickets, tickets],
    [
      ticketsSprints,
      options.sprints ?? [
        { projectId: PROJECT, version: "0.1.0", number: 1 },
        { projectId: PROJECT, version: "0.1.0", number: 2 },
      ],
    ],
  ]);
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const select = vi.fn(
    async (
      table: unknown,
      query: {
        where?: Row;
        orderBy?: { column: string; direction?: string }[];
        limit?: number;
      } = {},
    ) => {
      let found = (tables.get(table) ?? []).filter((row) => matches(row, query.where));
      const order = query.orderBy?.[0];
      if (order) {
        const sign = order.direction === "desc" ? -1 : 1;
        found = [...found].sort(
          (a, b) => sign * ((a[order.column] as number) - (b[order.column] as number)),
        );
      }
      return query.limit === undefined ? found : found.slice(0, query.limit);
    },
  );
  const insert = vi.fn(async (table: unknown, values: Row) => {
    const row = { id: `new-${values.number}`, ...values };
    tables.get(table)?.push(row);
    return row;
  });
  const update = vi.fn(async (table: unknown, where: Row, changes: Row) => {
    for (const row of (tables.get(table) ?? []).filter((candidate) => matches(candidate, where))) {
      Object.assign(row, changes);
    }
  });
  const emit = vi.fn(async () => undefined);
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    timeZone: "Europe/Paris",
    actor: { kind: "person", userId: "awa" },
    can: async () => true,
    emit,
    db: { select, insert, update },
    people: {
      names: async (ids: readonly string[]) =>
        new Map(ids.filter((id) => id === "moussa").map((id) => [id, "Moussa Kane"])),
    },
  } as unknown as OperationContext;
  return { ctx, tickets, emit };
}

const DEFECT = {
  projectId: PROJECT,
  version: "0.1.0",
  returnId: RETURN,
  title: "Le rappel part à 17 h au lieu de 18 h",
  defect: "blocking" as const,
  features: ["F-020"],
};

describe("tickets.createDefect (KO-1007)", () => {
  it("makes the next ticket in the version's last sprint, blocking, to do, and reads it back", async () => {
    const { ctx, tickets, emit } = contextOf();
    const out = await runOperation(createDefect, DEFECT, ctx);
    expect(out).toEqual({
      key: "TK-115",
      sprint: 2,
      defect: "blocking",
      state: "to_do",
      created: true,
    });
    expect(tickets.at(-1)).toMatchObject({
      number: 115,
      sprint: 2,
      state: "to_do",
      position: 1,
      defect: "blocking",
      returnId: RETURN,
      featureIds: ["F-020"],
      createdBy: "awa",
    });
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 1 });
    expect(createDefect.log?.({ input: {} as never, output: out })).toEqual({
      key: "tickets.log.defect",
      params: { key: "TK-115", defect: "blocking", sprint: 2 },
    });
    // Asked again for the same return: the same ticket, its kind set while it is to do.
    const again = await runOperation(createDefect, { ...DEFECT, defect: "minor" }, ctx);
    expect(again).toMatchObject({ key: "TK-115", defect: "minor", created: false });
    expect(tickets).toHaveLength(3);
    const same = await runOperation(createDefect, { ...DEFECT, defect: "minor" }, ctx);
    expect(same.created).toBe(false);
    Object.assign(tickets.at(-1) as Row, { state: "in_progress", assigneeId: "moussa" });
    await expect(runOperation(createDefect, DEFECT, ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.defectStarted",
    });
    const read = await runOperation(readDefects, { projectId: PROJECT, version: "0.1.0" }, ctx);
    expect(read.defects).toEqual([
      {
        key: "TK-115",
        returnId: RETURN,
        defect: "minor",
        state: "in_progress",
        doneAt: null,
        assignee: { id: "moussa", name: "Moussa Kane" },
      },
    ]);
  });

  it("refuses a version without sprint", async () => {
    const { ctx } = contextOf({ sprints: [] });
    await expect(runOperation(createDefect, DEFECT, ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.noSprints",
    });
  });

  it("tells the Acceptance module when a defect enters or leaves Terminé, never for another ticket", async () => {
    const { ctx, tickets, emit } = contextOf();
    await runOperation(createDefect, DEFECT, ctx);
    emit.mockClear();
    await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "TK-115", state: "done" },
      ctx,
    );
    expect(emit).toHaveBeenCalledWith("tickets.defectChanged", {
      returnId: RETURN,
      ticket: "TK-115",
      done: true,
    });
    expect((tickets.at(-1) as Row).doneAt).toBeInstanceOf(Date);
    emit.mockClear();
    await runOperation(
      moveTicketOperation,
      { projectId: PROJECT, ticket: "TK-114", state: "done" },
      ctx,
    );
    expect(emit).not.toHaveBeenCalledWith("tickets.defectChanged", expect.anything());
    await defectMoved(ctx, { number: 115, returnId: RETURN }, "in_progress", "in_review");
    expect(emit).not.toHaveBeenCalledWith("tickets.defectChanged", expect.anything());
    await defectMoved(ctx, { number: 115, returnId: RETURN }, "done", "in_review");
    expect(emit).toHaveBeenCalledWith("tickets.defectChanged", {
      returnId: RETURN,
      ticket: "TK-115",
      done: false,
    });
  });

  it("puts a blocking defect first in À regarder maintenant", () => {
    expect(
      reasonOf({
        number: 1,
        title: "",
        state: "to_do",
        assigneeId: null,
        blockedReason: null,
        defect: "blocking",
      }),
    ).toEqual({ kind: "defect" });
    expect(
      reasonOf({
        number: 1,
        title: "",
        state: "done",
        assigneeId: null,
        blockedReason: null,
        defect: "blocking",
      }),
    ).toBeNull();
    expect(
      reasonOf({
        number: 1,
        title: "",
        state: "to_do",
        assigneeId: null,
        blockedReason: null,
        defect: "minor",
      }),
    ).toBeNull();
    const waiting = waitingTickets([
      {
        number: 110,
        title: "a",
        state: "in_review",
        assigneeId: null,
        blockedReason: null,
        review: true,
      },
      {
        number: 115,
        title: "b",
        state: "to_do",
        assigneeId: null,
        blockedReason: null,
        defect: "blocking",
      },
    ]);
    expect(waiting.map((ticket) => ticket.key)).toEqual(["TK-115", "TK-110"]);
  });
});

describe("the client's reserves become minor defects (KO-1010)", () => {
  const event = (payload: unknown) => ({ payload }) as never;
  const reserves = {
    projectId: PROJECT,
    version: "0.1.0",
    reserves: [
      { returnId: RETURN, title: "Le bouton est pâle" },
      { returnId: "00000000-0000-4000-8000-000000000008", title: "Le logo est flou" },
    ],
  };

  it("makes one minor ticket per reserve, once, and tells the Acceptance module", async () => {
    const { ctx, tickets, emit } = contextOf();
    await ticketReserves.run({ event: event(reserves), ctx });
    expect(
      tickets.slice(-2).map((row) => [row.number, row.defect, row.returnId, row.sprint]),
    ).toEqual([
      [115, "minor", RETURN, 2],
      [116, "minor", "00000000-0000-4000-8000-000000000008", 2],
    ]);
    expect(emit).toHaveBeenCalledWith("tickets.defectChanged", {
      returnId: RETURN,
      ticket: "TK-115",
      done: false,
    });
    emit.mockClear();
    await ticketReserves.run({ event: event(reserves), ctx });
    expect(tickets).toHaveLength(4);
    expect(emit).not.toHaveBeenCalledWith("tickets.defectChanged", expect.anything());
  });

  it("keeps the reserves as returns when the version has no sprint, and ignores a malformed event", async () => {
    const { ctx, tickets } = contextOf({ sprints: [] });
    await ticketReserves.run({ event: event(reserves), ctx });
    await ticketReserves.run({ event: event({ projectId: "x" }), ctx });
    expect(tickets).toHaveLength(2);
    const failing = contextOf();
    Object.assign(failing.ctx.db, { insert: async () => Promise.reject(new Error("down")) });
    await expect(ticketReserves.run({ event: event(reserves), ctx: failing.ctx })).rejects.toThrow(
      "down",
    );
  });
});
