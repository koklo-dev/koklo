import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsBreakdowns,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import {
  compareNumbers,
  FIRST_TICKET_NUMBER,
  followedVersion,
  isSigned,
  sprintCounts,
  ticketKey,
} from "../src/domain/tickets.ts";
import { readOverview } from "../src/operations/overview.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** The portal's versions of board FinVersionsSignee: v0.1.0 signed by Marie, v0.2.0 in framing, v0.3.0 of ideas. */
const SIGNED = [
  { number: "0.1.0", state: "validated" },
  { number: "0.2.0", state: "framing" },
  { number: "0.3.0", state: "ideas" },
];

/** Board FinTickets: 14 tickets in 2 sprints, the first done, 2 of the second. */
const SPRINTS = [
  { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24" },
  { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17" },
];
const TICKETS = Array.from({ length: 14 }, (_, index) => ({
  id: `t${index}`,
  number: FIRST_TICKET_NUMBER + index,
  sprint: index < 7 ? 1 : 2,
  state: index < 9 ? "done" : "to_do",
}));

function contextOf(
  options: {
    versions?: { number: string; state: string }[];
    permissions?: string[];
    tickets?: unknown[];
    sprints?: unknown[];
    breakdowns?: unknown[];
    sessions?: unknown[];
  } = {},
) {
  const permissions = new Set(options.permissions ?? ["tickets.read", "tickets.manage"]);
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") return { versions: options.versions ?? SIGNED };
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown) => {
    if (table === ticketsTickets) return options.tickets ?? [];
    if (table === ticketsSprints) return options.sprints ?? [];
    if (table === ticketsBreakdowns) return options.breakdowns ?? [];
    if (table === ticketsSessions) return options.sessions ?? [];
    throw new Error("Unexpected table");
  });
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) => permissions.has(permission),
    call,
    db: { select },
  } as unknown as OperationContext;
  return { ctx, call, select };
}

describe("tickets.overview (KO-901)", () => {
  it("follows v0.1.0, signed and not broken down, with nothing proposed yet", async () => {
    const { ctx, select } = contextOf();
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out).toEqual({
      version: { number: "0.1.0", state: "validated" },
      brokenDown: false,
      proposed: null,
      tickets: { total: 0, done: 0 },
      sprints: [],
      agents: { working: 0 },
      canManage: true,
    });
    expect(select).toHaveBeenCalledWith(ticketsTickets, {
      where: { projectId: PROJECT, version: "0.1.0" },
    });
  });

  it("counts the tickets Koklo proposed while none was created (Découpage proposé)", async () => {
    const { ctx, select } = contextOf({
      breakdowns: [{ proposal: Array.from({ length: 14 }, () => ({})) }],
    });
    const out = await runOperation(readOverview, { projectId: PROJECT, versionId: "v0.2.0" }, ctx);
    // v0.2.0 is not signed: the app follows the version being built.
    expect(out.version?.number).toBe("0.1.0");
    expect(out.proposed).toBe(14);
    expect(select).toHaveBeenCalledWith(ticketsBreakdowns, {
      where: { projectId: PROJECT, version: "0.1.0", appliedAt: null },
      orderBy: [{ column: "createdAt", direction: "desc" }],
      limit: 1,
    });
  });

  it("gives the sprints in order with their tickets done once the version is broken down (board FinTickets)", async () => {
    const { ctx } = contextOf({
      versions: [
        { number: "0.1.0", state: "construction" },
        { number: "0.2.0", state: "framing" },
      ],
      tickets: TICKETS,
      sprints: SPRINTS,
      breakdowns: [{ proposal: [{}] }],
      permissions: ["tickets.read"],
      // Two agents at work on TK-110 and TK-112 (KO-906), one session on another version's ticket.
      sessions: [
        { ticketId: "t9", agentTokenId: "moussa-claude" },
        { ticketId: "t11", agentTokenId: "karim-codex" },
        { ticketId: "t12", agentTokenId: "moussa-claude" },
        { ticketId: "elsewhere", agentTokenId: "lea-cursor" },
      ],
    });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.brokenDown).toBe(true);
    expect(out.proposed).toBeNull();
    expect(out.tickets).toEqual({ total: 14, done: 9 });
    expect(out.agents).toEqual({ working: 2 });
    expect(out.sprints).toEqual([
      { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 },
      { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 },
    ]);
    // A Designer reads the tickets and moves none.
    expect(out.canManage).toBe(false);
  });

  it("says no version is signed before the client signed any, and reads no table", async () => {
    const { ctx, select } = contextOf({ versions: [{ number: "0.1.0", state: "with_client" }] });
    const out = await runOperation(readOverview, { projectId: PROJECT }, ctx);
    expect(out.version).toBeNull();
    expect(out.brokenDown).toBe(false);
    expect(select).not.toHaveBeenCalled();
  });
});

describe("the Tickets app's rules (KO-901)", () => {
  it("follows the version the desktop follows when signed, else the one being built, else the last delivered", () => {
    const versions = [
      { number: "0.1.0", state: "delivered" },
      { number: "0.2.0", state: "construction" },
      { number: "0.3.0", state: "validated" },
      { number: "0.10.0", state: "framing" },
    ];
    expect(followedVersion(versions, "0.3.0")?.number).toBe("0.3.0");
    expect(followedVersion(versions, "0.1.0")?.number).toBe("0.1.0");
    expect(followedVersion(versions, "0.10.0")?.number).toBe("0.2.0");
    expect(followedVersion(versions, undefined)?.number).toBe("0.2.0");
    expect(
      followedVersion(
        [
          { number: "0.2.0", state: "delivered" },
          { number: "0.1.0", state: "delivered" },
        ],
        undefined,
      )?.number,
    ).toBe("0.2.0");
    expect(followedVersion([{ number: "0.1.0", state: "framing" }], "0.1.0")).toBeNull();
  });

  it("numbers tickets TK-101 onwards and knows the signed states", () => {
    expect(ticketKey(FIRST_TICKET_NUMBER)).toBe("TK-101");
    expect(["validated", "construction", "acceptance", "delivered"].every(isSigned)).toBe(true);
    expect(["ideas", "framing", "with_client", "changes_requested"].some(isSigned)).toBe(false);
    expect(compareNumbers("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareNumbers("1.0", "1.0.0")).toBe(0);
  });

  it("counts a sprint with no ticket as none", () => {
    expect(sprintCounts([{ number: 3, startsOn: "a", endsOn: "b" }], TICKETS)).toEqual([
      { number: 3, startsOn: "a", endsOn: "b", total: 0, done: 0 },
    ]);
  });
});
