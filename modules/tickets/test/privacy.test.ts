import { describe, expect, it, vi } from "vitest";
import {
  ticketsBreakdowns,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import { privacy } from "../src/privacy.ts";

const person = { userId: "lea", email: "lea@atelier-lumiere.fr" };

/** The module's rows in memory: Léa created a breakdown and TK-101, and holds TK-101 and TK-102. */
function contextOf(empty = false) {
  const rows = new Map<unknown, Record<string, unknown>[]>(
    empty
      ? []
      : [
          [ticketsBreakdowns, [{ id: "b1", createdBy: "lea" }]],
          [ticketsSprints, [{ id: "s1", number: 1 }]],
          [
            ticketsTickets,
            [
              { id: "t1", createdBy: "lea", assigneeId: "lea" },
              { id: "t2", createdBy: "awa", assigneeId: "lea" },
            ],
          ],
        ],
  );
  const select = vi.fn(async (table: unknown, options?: { where?: Record<string, unknown> }) =>
    (rows.get(table) ?? []).filter((row) =>
      Object.entries(options?.where ?? {}).every(([key, value]) => row[key] === value),
    ),
  );
  const update = vi.fn(async () => undefined);
  const remove = vi.fn(async () => 0);
  return { ctx: { db: { select, update, delete: remove } } as never, update, remove };
}

describe("what the Tickets module holds about a person (KO-027)", () => {
  it("exports her breakdowns and the tickets she created or holds, once each", async () => {
    const { ctx } = contextOf();
    const out = await privacy.exportPerson?.({ person, ctx } as never);
    expect(out).toEqual({
      ticketsBreakdowns: [{ id: "b1", createdBy: "lea" }],
      ticketsTickets: [
        { id: "t1", createdBy: "lea", assigneeId: "lea" },
        { id: "t2", createdBy: "awa", assigneeId: "lea" },
      ],
    });
    expect(await privacy.exportPerson?.({ person, ctx: contextOf(true).ctx } as never)).toEqual({});
  });

  it("keeps the project's tickets when she is erased, without her name", async () => {
    const { ctx, update } = contextOf();
    await privacy.erasePerson?.({ person, ctx } as never);
    expect(update).toHaveBeenCalledWith(
      ticketsBreakdowns,
      { createdBy: "lea" },
      { createdBy: null },
    );
    expect(update).toHaveBeenCalledWith(ticketsTickets, { createdBy: "lea" }, { createdBy: null });
    expect(update).toHaveBeenCalledWith(
      ticketsTickets,
      { assigneeId: "lea" },
      { assigneeId: null },
    );
  });

  it("exports the organization's breakdowns, sprints and tickets", async () => {
    const out = await privacy.exportOrganization?.({ ctx: contextOf().ctx } as never);
    expect(Object.keys(out ?? {})).toEqual([
      "ticketsBreakdowns",
      "ticketsSprints",
      "ticketsTickets",
    ]);
    expect(await privacy.exportOrganization?.({ ctx: contextOf(true).ctx } as never)).toEqual({});
  });
});

describe("what her agents' sessions hold about her (KO-906)", () => {
  function withSessions() {
    const rows = new Map<unknown, Record<string, unknown>[]>([
      [
        ticketsSessions,
        [
          { id: "s1", personId: "lea" },
          { id: "s2", personId: "awa" },
        ],
      ],
      [ticketsSessionSteps, [{ id: "st1", sessionId: "s1", words: "Je relis" }]],
    ]);
    const select = vi.fn(async (table: unknown, options?: { where?: Record<string, unknown> }) =>
      (rows.get(table) ?? []).filter((row) =>
        Object.entries(options?.where ?? {}).every(([key, value]) =>
          Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
        ),
      ),
    );
    const remove = vi.fn(async () => 1);
    const update = vi.fn(async () => undefined);
    return { ctx: { db: { select, update, delete: remove } } as never, remove };
  }

  it("exports her sessions and their steps, and erases them with her", async () => {
    const { ctx, remove } = withSessions();
    expect(await privacy.exportPerson?.({ person, ctx } as never)).toEqual({
      ticketsSessions: [{ id: "s1", personId: "lea" }],
      ticketsSessionSteps: [{ id: "st1", sessionId: "s1", words: "Je relis" }],
    });
    await privacy.erasePerson?.({ person, ctx } as never);
    expect(remove).toHaveBeenCalledWith(ticketsSessionSteps, { sessionId: ["s1"] });
    expect(remove).toHaveBeenCalledWith(ticketsSessions, { personId: "lea" });
    const out = await privacy.exportOrganization?.({ ctx } as never);
    expect(Object.keys(out ?? {})).toEqual(["ticketsSessions", "ticketsSessionSteps"]);
  });
});
