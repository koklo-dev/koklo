import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsBreakdowns,
  ticketsScreenChecks,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsTickets,
} from "../src/db/tables.ts";
import {
  branchOf,
  criterionTag,
  pullRequestSuffix,
  scenarioTag,
  screenPushCommand,
  slugOf,
  speaksOf,
} from "../src/domain/ticket.ts";
import { readBrief, readHistory, readTicket } from "../src/operations/ticket.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** TK-110 of board FinTicketsTicket: three features, 9 criteria, screen S-06, Moussa's. */
const TK_110 = {
  id: "id-110",
  number: 110,
  title: "Payer l’acompte",
  version: "0.1.0",
  sprint: 2,
  state: "in_review",
  position: 0,
  screenId: "S-06" as string | null,
  featureIds: ["F-016", "F-017", "F-011"],
  blockedReason: null as string | null,
  assigneeId: "moussa" as string | null,
};

const FEATURES = [
  {
    id: "F-011",
    group: "reservation",
    title: "Garder le créneau pendant le paiement",
    criteria: 2,
  },
  { id: "F-016", group: "acompte", title: "Payer un acompte", criteria: 5 },
  { id: "F-017", group: "acompte", title: "Recevoir un reçu", criteria: 2 },
];

const GROUPS = [
  { id: "reservation", title: "Réservation d’un créneau" },
  { id: "acompte", title: "Paiement de l’acompte" },
];

const BRIEF = {
  screen: { id: "S-06", title: "Paiement de l’acompte" },
  mockup: {
    state: "drawn",
    supports: ["desktop", "phone"],
    documents: [
      { support: "phone", html: "<main data-k='pay'>Payer</main>" },
      { support: "desktop", html: "<main data-k='pay'>Payer l’acompte</main>" },
    ],
  },
  supports: [
    { id: "desktop", width: 1280 },
    { id: "phone", width: 390 },
  ],
  texts: ["Payer l’acompte"],
  driftLimit: 4,
};

interface Options {
  ticket?: typeof TK_110 | null;
  functionalFails?: boolean;
  designFails?: boolean;
  mockupsFails?: boolean;
  log?: { id: string; operationId: string; key: string; params: Record<string, unknown> }[];
  logPages?: number;
  /** The ticket's agent sessions (KO-906). */
  sessions?: Record<string, unknown>[];
  actor?: Record<string, unknown>;
}

function contextOf(options: Options = {}) {
  const ticket = options.ticket === undefined ? { ...TK_110 } : options.ticket;
  const sessions = options.sessions ?? [];
  let logPage = 0;
  const call = vi.fn(async (operation: string, input: Record<string, unknown>) => {
    if (operation === "versions.list") {
      return { versions: [{ number: "0.1.0", state: "construction" }] };
    }
    if (operation === "functional.list") {
      if (options.functionalFails) throw new Error("off");
      // The version's list leaves F-011 out: planned for an earlier version, it comes from "all".
      const listed =
        input.version === "all" ? FEATURES : FEATURES.filter((item) => item.id !== "F-011");
      return {
        groups: GROUPS,
        features: listed.map(({ criteria, ...feature }) => ({
          ...feature,
          criteriaCount: criteria,
        })),
        total: listed.length,
      };
    }
    if (operation === "functional.get") {
      if (options.functionalFails) throw new Error("off");
      const feature = FEATURES.find((item) => item.id === input.feature);
      if (!feature) throw new Error("none");
      // A feature planned for an earlier version has no state at a later `at`... here F-011 refuses `at`.
      if (feature.id === "F-011" && input.at) throw new Error("no state at that version");
      return {
        feature: {
          id: feature.id,
          group: feature.group,
          title: feature.title,
          summary: `${feature.title}.`,
          criteria: Array.from({ length: feature.criteria }, (_, index) => ({
            id: `C${index + 1}`,
            text: `${feature.title}, critère ${index + 1}`,
          })),
        },
      };
    }
    if (operation === "design.brief") {
      if (options.designFails) throw new Error("off");
      return { ...BRIEF };
    }
    if (operation === "mockups.mockup") {
      if (options.mockupsFails) throw new Error("off");
      return {
        validated: {
          at: "2027-02-08T10:00:00.000Z",
          supports: ["phone", "desktop"],
          by: "Marie Lefèvre",
        },
      };
    }
    if (operation === "activity.list") {
      logPage += 1;
      const items = (options.log ?? []).map((entry, index) => ({
        id: entry.id,
        operationId: entry.operationId,
        message: { key: entry.key, params: entry.params },
        text: `Karim ${entry.key}`,
        author: "Karim",
        occurredAt: `2027-02-2${index}T10:00:00.000Z`,
        when: "il y a 1 h",
      }));
      return { items, hasMore: logPage < (options.logPages ?? 1) };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const select = vi.fn(async (table: unknown) => {
    if (table === ticketsTickets) return ticket ? [ticket] : [];
    if (table === ticketsSessions) return sessions;
    if (table === ticketsBreakdowns) {
      return [
        { appliedAt: new Date(), proposal: [{ screen: "S-06", screenTitle: "Paiement (gardé)" }] },
      ];
    }
    // No built screen was pushed (KO-908).
    if (table === ticketsScreenChecks) return [];
    throw new Error("Unexpected table");
  });
  const names = vi.fn(
    async (ids: readonly string[]) =>
      new Map(ids.filter((id) => id === "moussa").map((id) => [id, "Moussa Keita"])),
  );
  const insert = vi.fn(async (_table: unknown, values: Record<string, unknown>) => ({
    id: "step-1",
    ...values,
  }));
  const emit = vi.fn(async () => undefined);
  const t = vi.fn((key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    timeZone: "Europe/Paris",
    actor: options.actor ?? { kind: "agent", userId: "moussa", agentId: "koklo" },
    can: async () => true,
    call,
    t,
    emit,
    db: { select, insert },
    people: { names },
  } as unknown as OperationContext;
  return { ctx, call, insert, emit };
}

describe("a ticket's rules (KO-905)", () => {
  it("tags a feature's scenarios after its number", () => {
    expect(scenarioTag("F-016")).toBe("@TS-016");
    expect(criterionTag("F-016", 2)).toBe("@TS-016-2");
    expect(scenarioTag("F-1204")).toBe("@TS-1204");
  });

  it("names the branch after the ticket's number and title, the pull request ending with its key", () => {
    expect(slugOf("Payer l’acompte")).toBe("payer-l-acompte");
    expect(branchOf(110, "Payer l’acompte")).toBe("tk-110-payer-l-acompte");
    expect(branchOf(111, "…")).toBe("tk-111");
    expect(slugOf("Bloquer des créneaux, marquer une absence et prévenir les clientes")).toBe(
      "bloquer-des-creneaux-marquer-une-absence",
    );
    expect(pullRequestSuffix(110)).toBe("(TK-110)");
    expect(screenPushCommand(110)).toBe("koklo tickets screen push TK-110");
  });

  it("keeps the log's entries that speak of the ticket: its key, or the creation it was one of", () => {
    const entry = (operationId: string, key: string, params: Record<string, unknown>) => ({
      operationId,
      message: { key, params },
    });
    expect(speaksOf(entry("tickets.move", "tickets.log.moved", { key: "TK-110" }), 110)).toBe(true);
    expect(speaksOf(entry("tickets.move", "tickets.log.moved", { key: "TK-111" }), 110)).toBe(
      false,
    );
    expect(
      speaksOf(
        entry("tickets.create", "tickets.log.created", { first: "TK-101", last: "TK-114" }),
        110,
      ),
    ).toBe(true);
    expect(
      speaksOf(
        entry("tickets.create", "tickets.log.created", { first: "TK-115", last: "TK-120" }),
        110,
      ),
    ).toBe(false);
    expect(speaksOf(entry("design.updateScreen", "design.log.x", { key: "TK-110" }), 110)).toBe(
      false,
    );
  });
});

describe("tickets.ticket (KO-905)", () => {
  it("gives TK-110 with its three features, 9 criteria, its scenarios and its validated screen", async () => {
    const { ctx } = contextOf();
    const out = await runOperation(readTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.ticket).toEqual({
      key: "TK-110",
      number: 110,
      title: "Payer l’acompte",
      state: "in_review",
      sprint: 2,
      blockedReason: null,
      assignee: { id: "moussa", name: "Moussa Keita" },
      agent: null,
    });
    expect(out.version).toEqual({ number: "0.1.0", state: "construction" });
    expect(out.features).toEqual([
      {
        id: "F-016",
        title: "Payer un acompte",
        group: { id: "acompte", title: "Paiement de l’acompte" },
        criteria: 5,
        scenario: "@TS-016",
      },
      {
        id: "F-017",
        title: "Recevoir un reçu",
        group: { id: "acompte", title: "Paiement de l’acompte" },
        criteria: 2,
        scenario: "@TS-017",
      },
      {
        id: "F-011",
        title: "Garder le créneau pendant le paiement",
        group: { id: "reservation", title: "Réservation d’un créneau" },
        criteria: 2,
        scenario: "@TS-011",
      },
    ]);
    expect(out.criteria).toBe(9);
    expect(out.driftLimit).toBe(4);
    expect(out.screen).toEqual({
      id: "S-06",
      title: "Paiement de l’acompte",
      mockup: {
        support: "desktop",
        width: 1280,
        html: "<main data-k='pay'>Payer l’acompte</main>",
      },
      validated: {
        by: "Marie Lefèvre",
        at: "2027-02-08T10:00:00.000Z",
        supports: ["phone", "desktop"],
      },
      pushed: false,
    });
    expect(out.canManage).toBe(true);
  });

  it("keeps the breakdown's screen title and counts nothing where the Design and the spec cannot be read", async () => {
    const { ctx } = contextOf({ designFails: true, mockupsFails: true, functionalFails: true });
    const out = await runOperation(readTicket, { projectId: PROJECT, ticket: "110" }, ctx);
    expect(out.screen).toEqual({
      id: "S-06",
      title: "Paiement (gardé)",
      mockup: null,
      validated: null,
      pushed: false,
    });
    expect(out.features[0]).toEqual({
      id: "F-016",
      title: null,
      group: null,
      criteria: null,
      scenario: "@TS-016",
    });
    expect(out.criteria).toBeNull();
    expect(out.driftLimit).toBe(4);
  });

  it("gives a ticket without screen and without person", async () => {
    const { ctx, call } = contextOf({
      ticket: { ...TK_110, screenId: null, assigneeId: null, blockedReason: "  attend Stripe " },
    });
    const out = await runOperation(readTicket, { projectId: PROJECT, ticket: "tk-110" }, ctx);
    expect(out.screen).toBeNull();
    expect(out.ticket.assignee).toBeNull();
    expect(out.ticket.blockedReason).toBe("attend Stripe");
    expect(call.mock.calls.some(([operation]) => operation === "design.brief")).toBe(false);
  });

  it("refuses a ticket the project does not have", async () => {
    const { ctx } = contextOf({ ticket: null });
    await expect(
      runOperation(readTicket, { projectId: PROJECT, ticket: "TK-999" }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noTicket" });
  });
});

describe("tickets.brief (KO-905)", () => {
  it("gives the coding agent the criteria's texts, their tags, the screen's sheet and the conventions", async () => {
    const { ctx } = contextOf();
    const out = await runOperation(readBrief, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out).toMatchObject({
      key: "TK-110",
      number: 110,
      title: "Payer l’acompte",
      sprint: 2,
      version: "0.1.0",
      tag: "spec-v0.1.0",
      branch: "tk-110-payer-l-acompte",
      pullRequestTitle: "Payer l’acompte (TK-110)",
      commands: ["koklo tickets screen push TK-110"],
    });
    expect(out.features.map((feature) => [feature.id, feature.criteria.length])).toEqual([
      ["F-016", 5],
      ["F-017", 2],
      ["F-011", 2],
    ]);
    expect(out.features[0]?.criteria[0]).toEqual({
      id: "C1",
      text: "Payer un acompte, critère 1",
      scenario: "@TS-016-1",
    });
    // Each criterion carries its own tag (KO-1002): the acceptance campaign knows which one a test proves.
    expect(out.features[0]?.criteria.map((criterion) => criterion.scenario)).toEqual([
      "@TS-016-1",
      "@TS-016-2",
      "@TS-016-3",
      "@TS-016-4",
      "@TS-016-5",
    ]);
    // F-011 is read as it is in its own version when the ticket's refuses it.
    expect(out.features[2]).toMatchObject({
      title: "Garder le créneau pendant le paiement",
      group: "Réservation d’un créneau",
    });
    expect(out.doneWhen).toEqual([
      "tickets.doneWhen.tests",
      'tickets.doneWhen.screen {"limit":4}',
      "tickets.doneWhen.review",
    ]);
    expect(out.rules).toEqual(["tickets.brief.neverMerge", "tickets.brief.keepKeys"]);
    expect(out.screen).toMatchObject({ screen: { id: "S-06" }, texts: ["Payer l’acompte"] });
  });

  it("has no screen, no push and no drift line for a ticket without screen", async () => {
    const { ctx } = contextOf({ ticket: { ...TK_110, screenId: null }, functionalFails: true });
    const out = await runOperation(readBrief, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.screen).toBeNull();
    expect(out.commands).toEqual([]);
    expect(out.doneWhen).toEqual(["tickets.doneWhen.tests", "tickets.doneWhen.review"]);
    expect(out.features[0]).toEqual({
      id: "F-016",
      title: null,
      group: null,
      summary: null,
      criteria: [],
    });
  });
});

describe("tickets.brief noted in the agent's session (KO-1285)", () => {
  const session = {
    id: "session-1",
    ticketId: "id-110",
    agentTokenId: "token-moussa",
    personId: "moussa",
    client: "claude-code",
    state: "working",
    startedAt: new Date("2027-02-19T08:10:00Z"),
  };

  it("adds `A lu TK-110…` to the session the reading agent holds, and tells the open windows", async () => {
    const { ctx, insert, emit } = contextOf({
      sessions: [session],
      actor: { kind: "agent", userId: "moussa", agentId: "token-moussa" },
    });
    await runOperation(readBrief, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(insert).toHaveBeenCalledWith(
      ticketsSessionSteps,
      expect.objectContaining({
        sessionId: "session-1",
        source: "koklo",
        messageKey: "tickets.step.readBrief",
        params: { key: "TK-110", features: 3, criteria: 9, screen: "S-06" },
        words: null,
      }),
    );
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 1 });
  });

  it("notes nothing for a person, the Koklo agent, or an agent without the ticket's session", async () => {
    for (const actor of [
      { kind: "person", userId: "awa" },
      { kind: "agent", userId: "moussa", agentId: "koklo" },
      { kind: "agent", userId: "karim", agentId: "token-karim" },
    ]) {
      const { ctx, insert } = contextOf({ sessions: [session], actor });
      await runOperation(readBrief, { projectId: PROJECT, ticket: "TK-110" }, ctx);
      expect(insert).not.toHaveBeenCalled();
    }
  });

  it("uses what its prepare read, outside the write's transaction", async () => {
    const { ctx, call } = contextOf();
    const prepared = await readBrief.prepare?.({
      input: { projectId: PROJECT, ticket: 110 },
      ctx,
    });
    const reads = call.mock.calls.length;
    const out = await readBrief.run({ input: { projectId: PROJECT, ticket: 110 }, ctx, prepared });
    expect(out.key).toBe("TK-110");
    expect(call.mock.calls.length).toBe(reads);
  });

  it("names the agent working on the ticket on its page", async () => {
    const { ctx } = contextOf({ sessions: [{ ...session, state: "ended" }] });
    const out = await runOperation(readTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.ticket.agent).toEqual({ client: "claude-code" });
  });
});

describe("tickets.history (KO-905)", () => {
  const log = [
    { id: "a", operationId: "tickets.move", key: "tickets.log.moved", params: { key: "TK-110" } },
    { id: "b", operationId: "tickets.move", key: "tickets.log.moved", params: { key: "TK-111" } },
    {
      id: "c",
      operationId: "tickets.create",
      key: "tickets.log.created",
      params: { first: "TK-101", last: "TK-114" },
    },
    { id: "d", operationId: "idea.publish", key: "idea.log.published", params: {} },
  ];

  it("keeps the ticket's entries of the project's log, newest first", async () => {
    const { ctx, call } = contextOf({ log });
    const out = await runOperation(readHistory, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.entries.map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(out.entries[0]).toEqual({
      id: "a",
      operationId: "tickets.move",
      text: "Karim tickets.log.moved",
      author: "Karim",
      occurredAt: "2027-02-20T10:00:00.000Z",
      when: "il y a 1 h",
    });
    expect(out.complete).toBe(true);
    expect(call).toHaveBeenCalledWith("activity.list", { projectId: PROJECT, limit: 50 });
  });

  it("reads older pages up to its limit, and says when it stopped before the end", async () => {
    const { ctx, call } = contextOf({ log, logPages: 99 });
    const out = await runOperation(readHistory, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.complete).toBe(false);
    const reads = call.mock.calls.filter(([operation]) => operation === "activity.list");
    expect(reads).toHaveLength(10);
    expect(reads[1]?.[1]).toMatchObject({ before: "2027-02-23T10:00:00.000Z" });
  });
});
