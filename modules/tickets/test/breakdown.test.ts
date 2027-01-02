import {
  type AnyOperation,
  Invalid,
  type KitAgent,
  type OperationContext,
  parseOperationInput,
  runParsedOperation,
  withAgent,
} from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { ticketsBreakdowns, ticketsSprints, ticketsTickets } from "../src/db/tables.ts";
import { createTickets, proposeBreakdown, readBreakdown } from "../src/operations/breakdown.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const BREAKDOWN_ID = "3f1c9b0e-6f0a-4c5e-9a57-0d5b8f7c2a11";

const f = (n: number) => `F-${String(n).padStart(3, "0")}`;
/** Three validated screens, one with the client, and four features; F-004 is served by no validated screen. */
const SCREENS = [
  {
    id: "S-01",
    title: "Prestations",
    journey: "P-book",
    features: [f(1), f(2)],
    state: "validated",
  },
  { id: "S-02", title: "Confirmation", journey: "P-book", features: [f(3)], state: "validated" },
  { id: "S-03", title: "Paiement", journey: "P-pay", features: [], state: "validated" },
  { id: "S-04", title: "Brouillon", journey: "P-pay", features: [f(4)], state: "with_client" },
];
const JOURNEYS = [
  { id: "P-book", title: "Réserver", screens: ["S-02", "S-01"] },
  { id: "P-pay", title: "Payer", screens: ["S-03", "S-04"] },
];
const FEATURES = [1, 2, 3, 4].map((n) => ({ id: f(n), group: "G-1", title: `Feature ${n}` }));

interface Options {
  versions?: { number: string; state: string }[];
  permissions?: string[];
  tickets?: Record<string, unknown>[];
  breakdowns?: Record<string, unknown>[];
  screens?: unknown[];
  agent?: KitAgent;
}

function contextOf(options: Options = {}) {
  const permissions = new Set(options.permissions ?? ["tickets.read", "tickets.manage"]);
  const inserted: { table: unknown; values: Record<string, unknown> }[] = [];
  const call = vi.fn(async (operation: string, input: Record<string, unknown>) => {
    switch (operation) {
      case "versions.list":
        return { versions: options.versions ?? [{ number: "0.1.0", state: "validated" }] };
      case "versions.get":
        return { signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" } };
      case "versions.markBuilding":
        return { version: input.version, state: "construction", changed: true };
      case "design.screens":
        return { screens: options.screens ?? SCREENS };
      case "design.journeys":
        return { journeys: JOURNEYS };
      case "functional.list":
        return { features: FEATURES, total: FEATURES.length };
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  const select = vi.fn(async (table: unknown, query?: { where?: Record<string, unknown> }) => {
    if (table === ticketsTickets) {
      const version = query?.where?.version;
      return (options.tickets ?? []).filter((row) => !version || row.version === version);
    }
    if (table === ticketsBreakdowns) return options.breakdowns ?? [];
    throw new Error("Unexpected table");
  });
  const insert = vi.fn(async (table: unknown, values: Record<string, unknown>) => {
    inserted.push({ table, values });
    return values;
  });
  const update = vi.fn(async () => []);
  const emit = vi.fn(async () => undefined);
  const warn = vi.fn();
  const base = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    timeZone: "Europe/Paris",
    can: async (permission: string) => permissions.has(permission),
    call,
    emit,
    log: { warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() },
    db: { select, insert, update, tryLock: async () => true },
  } as unknown as OperationContext;
  const ctx = options.agent ? withAgent(base, options.agent) : base;
  return { ctx, call, select, insert, inserted, update, emit, warn };
}

/** Runs an operation the way the doors do: its `prepare` first, when it has one, then `run`. */
async function run<Op extends AnyOperation>(operation: Op, input: unknown, ctx: OperationContext) {
  const parsed = await parseOperationInput(operation, input as never);
  const prepared = await operation.prepare?.({ input: parsed, ctx });
  return runParsedOperation(operation, parsed, ctx, prepared);
}

const drafting = (output: Record<string, unknown>): KitAgent => ({
  propose: vi.fn(),
  draft: vi.fn(async () => ({
    status: "draft" as const,
    output,
    depth: "essential" as const,
    notices: [],
  })),
});

describe("tickets.proposeBreakdown (KO-902)", () => {
  it("names the tickets after their screens without AI, and stores the proposal", async () => {
    const { ctx, inserted, emit } = contextOf();
    const out = await run(proposeBreakdown, { projectId: PROJECT }, ctx);
    expect(out).toEqual({ version: "0.1.0", tickets: 4, sprints: 1, naming: "rules" });
    expect(inserted).toEqual([
      {
        table: ticketsBreakdowns,
        values: {
          projectId: PROJECT,
          version: "0.1.0",
          namedBy: "rules",
          createdBy: "awa",
          proposal: [
            {
              title: "Confirmation",
              screen: "S-02",
              screenTitle: "Confirmation",
              features: [f(3)],
              sprint: 1,
            },
            {
              title: "Prestations",
              screen: "S-01",
              screenTitle: "Prestations",
              features: [f(1), f(2)],
              sprint: 1,
            },
            { title: "Paiement", screen: "S-03", screenTitle: "Paiement", features: [], sprint: 1 },
            { title: "Feature 4", screen: null, screenTitle: null, features: [f(4)], sprint: 1 },
          ],
        },
      },
    ]);
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 0 });
  });

  it("lets Koklo name them, the structure unchanged", async () => {
    const agent = drafting({
      tickets: [
        { ticket: 2, title: "Afficher les prestations" },
        { ticket: 1, title: "Confirmer par e-mail" },
      ],
    });
    const { ctx, inserted } = contextOf({ agent });
    const out = await run(proposeBreakdown, { projectId: PROJECT }, ctx);
    expect(out.naming).toBe("koklo");
    const proposal = inserted[0]?.values.proposal as { title: string; screen: string | null }[];
    expect(proposal.map((ticket) => [ticket.screen, ticket.title])).toEqual([
      ["S-01", "Afficher les prestations"],
      ["S-02", "Confirmer par e-mail"],
      ["S-03", "Paiement"],
      [null, "Feature 4"],
    ]);
    expect(inserted[0]?.values.namedBy).toBe("koklo");
    expect(agent.draft).toHaveBeenCalledWith(
      expect.objectContaining({ module: "tickets", projectId: PROJECT }),
    );
  });

  it("falls back on the screens' titles when Koklo's model fails or answers nonsense, and says so", async () => {
    const failing: KitAgent = {
      propose: vi.fn(),
      draft: vi.fn(async () => {
        throw new Invalid({ key: "kit.error.agentFailed" });
      }),
    };
    const first = contextOf({ agent: failing });
    expect((await run(proposeBreakdown, { projectId: PROJECT }, first.ctx)).naming).toBe("failed");
    expect(first.inserted[0]?.values.namedBy).toBe("rules");
    expect(first.warn).toHaveBeenCalled();
    const nonsense = contextOf({ agent: drafting({ tickets: "none" }) });
    expect((await run(proposeBreakdown, { projectId: PROJECT }, nonsense.ctx)).naming).toBe(
      "failed",
    );
    const empty = contextOf({ agent: drafting({ tickets: [{ ticket: 1, title: " " }] }) });
    expect((await run(proposeBreakdown, { projectId: PROJECT }, empty.ctx)).naming).toBe("failed");
    const refused: KitAgent = {
      propose: vi.fn(),
      draft: vi.fn(async () => ({ status: "refused" as const, messageKey: "kit.agent.keyPasted" })),
    };
    const pasted = contextOf({ agent: refused });
    expect((await run(proposeBreakdown, { projectId: PROJECT }, pasted.ctx)).naming).toBe("failed");
  });

  it("takes the names an agent passes without asking Koklo", async () => {
    const { ctx, inserted } = contextOf();
    const out = await run(
      proposeBreakdown,
      { projectId: PROJECT, names: [{ ticket: 3, title: "Payer l'acompte" }] },
      ctx,
    );
    expect(out.naming).toBe("koklo");
    const proposal = inserted[0]?.values.proposal as { title: string }[] | undefined;
    expect(proposal?.[2]?.title).toBe("Payer l'acompte");
    const none = contextOf();
    expect((await run(proposeBreakdown, { projectId: PROJECT, names: [] }, none.ctx)).naming).toBe(
      "rules",
    );
  });

  it("is refused before any signature, once the tickets exist, and without a validated screen", async () => {
    const unsigned = contextOf({ versions: [{ number: "0.1.0", state: "with_client" }] });
    await expect(run(proposeBreakdown, { projectId: PROJECT }, unsigned.ctx)).rejects.toMatchObject(
      {
        messageKey: "tickets.error.noSignedVersion",
      },
    );
    const built = contextOf({ tickets: [{ version: "0.1.0", number: 101 }] });
    await expect(run(proposeBreakdown, { projectId: PROJECT }, built.ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.alreadyBrokenDown",
      params: { version: "0.1.0" },
    });
    const empty = contextOf({ screens: [SCREENS[3]] });
    await expect(run(proposeBreakdown, { projectId: PROJECT }, empty.ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.nothingToBreakDown",
    });
  });

  it("logs how many tickets were proposed", () => {
    expect(
      proposeBreakdown.log?.({
        input: { projectId: PROJECT },
        output: { version: "0.1.0", tickets: 14, sprints: 2, naming: "koklo" },
      }),
    ).toEqual({ key: "tickets.log.proposed", params: { count: 14, version: "0.1.0" } });
  });
});

const PROPOSAL = [
  {
    title: "Afficher les prestations",
    screen: "S-02",
    screenTitle: "Prestations",
    features: [f(1), f(2), f(3)],
    sprint: 1,
  },
  {
    title: "Payer l’acompte",
    screen: "S-06",
    screenTitle: "Paiement",
    features: [f(4)],
    sprint: 1,
  },
  { title: "Rappels", screen: null, features: [f(5)], sprint: 2 },
];
const WAITING = {
  id: BREAKDOWN_ID,
  namedBy: "koklo",
  createdAt: new Date("2027-02-09T11:00:00Z"),
  proposal: PROPOSAL,
};

describe("tickets.breakdown (KO-902)", () => {
  it("gives the waiting proposal with the keys its tickets will take and who signed", async () => {
    const { ctx } = contextOf({ breakdowns: [WAITING] });
    const out = await run(readBreakdown, { projectId: PROJECT, versionId: "v0.1.0" }, ctx);
    expect(out).toEqual({
      version: { number: "0.1.0", state: "validated" },
      signature: { by: "Marie Lefèvre", at: "2027-02-09T10:00:00.000Z" },
      brokenDown: false,
      proposal: {
        id: BREAKDOWN_ID,
        namedBy: "koklo",
        createdAt: "2027-02-09T11:00:00.000Z",
        features: 5,
        screens: 2,
        sprints: 2,
        tickets: [
          {
            key: "TK-101",
            title: "Afficher les prestations",
            screen: { id: "S-02", title: "Prestations" },
            features: [f(1), f(2), f(3)],
            sprint: 1,
          },
          {
            key: "TK-102",
            title: "Payer l’acompte",
            screen: { id: "S-06", title: "Paiement" },
            features: [f(4)],
            sprint: 1,
          },
          { key: "TK-103", title: "Rappels", screen: null, features: [f(5)], sprint: 2 },
        ],
      },
      canManage: true,
    });
  });

  it("numbers after the project's highest ticket, says when the version is built, and reads for a Designer", async () => {
    const other = contextOf({
      breakdowns: [{ ...WAITING, namedBy: "rules" }],
      tickets: [{ version: "0.0.1", number: 117 }],
      permissions: ["tickets.read"],
    });
    const out = await run(readBreakdown, { projectId: PROJECT }, other.ctx);
    expect(out.proposal?.tickets[0]?.key).toBe("TK-118");
    expect(out.proposal?.namedBy).toBe("rules");
    expect(out.canManage).toBe(false);
    const built = contextOf({
      breakdowns: [WAITING],
      tickets: [{ version: "0.1.0", number: 101 }],
    });
    expect(await run(readBreakdown, { projectId: PROJECT }, built.ctx)).toMatchObject({
      brokenDown: true,
      proposal: null,
    });
  });

  it("gives nothing before a signature, and no signature where Versions cannot say", async () => {
    const none = contextOf({ versions: [] });
    expect(await run(readBreakdown, { projectId: PROJECT }, none.ctx)).toEqual({
      version: null,
      signature: null,
      brokenDown: false,
      proposal: null,
      canManage: true,
    });
    const quiet = contextOf();
    quiet.call.mockImplementationOnce(async () => ({
      versions: [{ number: "0.1.0", state: "validated" }],
    }));
    quiet.call.mockImplementationOnce(async () => {
      throw new Error("versions.get refused");
    });
    expect(await run(readBreakdown, { projectId: PROJECT }, quiet.ctx)).toMatchObject({
      signature: null,
      proposal: null,
    });
  });
});

describe("tickets.create (KO-902)", () => {
  it("creates the sprints and the tickets in order, marks the proposal applied and the version being built", async () => {
    const { ctx, inserted, update, call, emit } = contextOf({ breakdowns: [WAITING] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-09T23:30:00Z"));
    try {
      const out = await run(createTickets, { projectId: PROJECT }, ctx);
      expect(out).toEqual({
        version: "0.1.0",
        tickets: 3,
        sprints: 2,
        first: "TK-101",
        last: "TK-103",
      });
    } finally {
      vi.useRealTimers();
    }
    expect(inserted.filter((row) => row.table === ticketsSprints).map((row) => row.values)).toEqual(
      [
        {
          projectId: PROJECT,
          version: "0.1.0",
          number: 1,
          startsOn: "2027-02-11",
          endsOn: "2027-02-17",
        },
        {
          projectId: PROJECT,
          version: "0.1.0",
          number: 2,
          startsOn: "2027-02-18",
          endsOn: "2027-02-24",
        },
      ],
    );
    const tickets = inserted.filter((row) => row.table === ticketsTickets).map((row) => row.values);
    expect(
      tickets.map((ticket) => [ticket.number, ticket.sprint, ticket.position, ticket.screenId]),
    ).toEqual([
      [101, 1, 0, "S-02"],
      [102, 1, 1, "S-06"],
      [103, 2, 0, null],
    ]);
    expect(tickets[0]).toMatchObject({
      state: "to_do",
      featureIds: [f(1), f(2), f(3)],
      createdBy: "awa",
    });
    expect(update).toHaveBeenCalledWith(
      ticketsBreakdowns,
      { id: BREAKDOWN_ID },
      { appliedAt: expect.any(Date) },
    );
    expect(call).toHaveBeenCalledWith("versions.markBuilding", {
      projectId: PROJECT,
      version: "0.1.0",
    });
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 3 });
  });

  it("is refused a second time, without a proposal, and while another creation runs", async () => {
    const twice = contextOf({
      breakdowns: [WAITING],
      tickets: [{ version: "0.1.0", number: 101 }],
    });
    await expect(run(createTickets, { projectId: PROJECT }, twice.ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.alreadyBrokenDown",
    });
    const none = contextOf();
    await expect(run(createTickets, { projectId: PROJECT }, none.ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.noProposal",
    });
    const busy = contextOf({ breakdowns: [WAITING] });
    (busy.ctx.db as unknown as { tryLock: () => Promise<boolean> }).tryLock = async () => false;
    await expect(run(createTickets, { projectId: PROJECT }, busy.ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.alreadyBrokenDown",
    });
  });

  it("logs the keys created", () => {
    expect(
      createTickets.log?.({
        input: { projectId: PROJECT },
        output: { version: "0.1.0", tickets: 14, sprints: 2, first: "TK-101", last: "TK-114" },
      }),
    ).toEqual({
      key: "tickets.log.created",
      params: { count: 14, version: "0.1.0", first: "TK-101", last: "TK-114" },
    });
  });
});
