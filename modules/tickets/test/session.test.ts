import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import {
  clientOfName,
  knownStepMessage,
  readBriefMessage,
  ticketOfBranch,
} from "../src/domain/session.ts";
import {
  endSession,
  readMine,
  readSession,
  reportStep,
  takeTicket,
} from "../src/operations/session.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MOUSSA_AGENT = { kind: "agent", userId: "moussa", agentId: "token-moussa" };

type Row = Record<string, unknown>;

/** Sprint 2 of board FinTicketsSprint: TK-110 free to do, TK-111 Karim's, TK-112 in progress, TK-101 of sprint 1. */
function tickets(): Row[] {
  const row = (number: number, state: string, position: number, extra: Row = {}) => ({
    id: `id-${number}`,
    number,
    title: number === 110 ? "Payer l’acompte" : `Ticket ${number}`,
    version: "0.1.0",
    sprint: 2,
    state,
    position,
    screenId: "S-06",
    featureIds: ["F-016"],
    blockedReason: null,
    assigneeId: null,
    ...extra,
  });
  return [
    row(110, "to_do", 0),
    row(111, "to_do", 1, { assigneeId: "karim" }),
    row(113, "in_review", 0, { assigneeId: "moussa" }),
    row(114, "to_do", 2, { assigneeId: "moussa", blockedReason: " attend Stripe " }),
    row(112, "in_progress", 0),
    row(101, "done", 0, { sprint: 1, assigneeId: "moussa" }),
  ];
}

function contextOf(
  options: {
    actor?: Row;
    sessions?: Row[];
    steps?: Row[];
    sprints?: Row[];
    tokens?: { id: string; name: string; client?: string }[] | "fails";
    team?: "fails";
  } = {},
) {
  const tables = new Map<unknown, Row[]>([
    [ticketsTickets, tickets()],
    [ticketsSessions, options.sessions ?? []],
    [ticketsSessionSteps, options.steps ?? []],
    [
      ticketsSprints,
      options.sprints ?? [
        { number: 1, startsOn: "2020-01-01", endsOn: "2020-01-07" },
        { number: 2, startsOn: "2020-01-08", endsOn: "2999-01-14" },
      ],
    ],
  ]);
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(
      ([key, value]) =>
        !(key in row) || (Array.isArray(value) ? value.includes(row[key]) : row[key] === value),
    );
  const select = vi.fn(async (table: unknown, query?: { where?: Row }) =>
    (tables.get(table) ?? []).filter((row) => matches(row, query?.where)),
  );
  let made = 0;
  const insert = vi.fn(async (table: unknown, values: Row) => {
    made += 1;
    const row = { id: `new-${made}`, ...values };
    tables.get(table)?.push(row);
    return row;
  });
  const update = vi.fn(async (table: unknown, where: Row, changes: Row) => {
    const rows = (tables.get(table) ?? []).filter((row) => matches(row, where));
    for (const row of rows) Object.assign(row, changes);
    return rows;
  });
  const emit = vi.fn(async () => undefined);
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") {
      return { versions: [{ number: "0.1.0", state: "construction" }] };
    }
    if (operation === "agents.listTokens") {
      if (options.tokens === "fails") throw new Error("down");
      return options.tokens ?? [{ id: "token-moussa", name: "Claude Code sur le MacBook" }];
    }
    if (operation === "team.members") {
      if (options.team === "fails") throw new Error("down");
      return { members: [{ id: "moussa", role: "dev" }] };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const names = vi.fn(
    async (ids: readonly string[]) =>
      new Map(
        ids.flatMap((id) =>
          id === "moussa" ? [[id, "Moussa Keita"]] : id === "karim" ? [[id, "Karim Haidara"]] : [],
        ) as [string, string][],
      ),
  );
  const t = vi.fn((ref: string | { key: string; params?: Row }) =>
    typeof ref === "string" ? ref : `${ref.key} ${JSON.stringify(ref.params ?? {})}`,
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    timeZone: "Europe/Paris",
    actor: options.actor ?? MOUSSA_AGENT,
    can: async () => true,
    call,
    emit,
    t,
    db: { select, insert, update },
    people: { names },
  } as unknown as OperationContext;
  return { ctx, tables, insert, emit, update };
}

const SESSION = {
  id: "session-1",
  projectId: PROJECT,
  ticketId: "id-110",
  agentTokenId: "token-moussa",
  personId: "moussa",
  client: "claude-code",
  startedAt: new Date("2027-02-19T08:11:00Z"),
  endedAt: null,
  state: "working",
};

describe("a session's rules (KO-906)", () => {
  it("reads the agent's product from its token's name", () => {
    expect(clientOfName("Claude Code sur le MacBook de Moussa")).toBe("claude-code");
    expect(clientOfName("codex cli")).toBe("codex");
    expect(clientOfName("Cursor")).toBe("cursor");
    expect(clientOfName("mon agent")).toBe("other");
  });

  it("says the known steps with their facts, and which fact a step misses", () => {
    expect(knownStepMessage("branch", { branch: "tk-110-acompte" })).toEqual({
      key: "tickets.step.branch",
      params: { branch: "tk-110-acompte" },
    });
    expect(knownStepMessage("tests_written", { count: 9 })).toEqual({
      key: "tickets.step.testsWritten",
      params: { count: 9 },
    });
    expect(knownStepMessage("tests_written", {})).toEqual({ missing: "count" });
    expect(knownStepMessage("tests_passing", {})).toEqual({ key: "tickets.step.testsPassing" });
    expect(knownStepMessage("pull_request", { number: 42 })).toEqual({
      key: "tickets.step.pullRequest",
      params: { number: 42 },
    });
    expect(knownStepMessage("pull_request", {})).toEqual({ missing: "number" });
  });

  it("notes the brief's reading with or without a screen", () => {
    expect(readBriefMessage({ number: 110, features: 3, criteria: 9, screen: "S-06" })).toEqual({
      key: "tickets.step.readBrief",
      params: { key: "TK-110", features: 3, criteria: 9, screen: "S-06" },
    });
    expect(readBriefMessage({ number: 114, features: 1, criteria: 2, screen: null }).key).toBe(
      "tickets.step.readBriefNoScreen",
    );
  });

  it("finds the ticket of a branch pushed on GitHub", () => {
    expect(ticketOfBranch("tk-110-acompte")).toBe(110);
    expect(ticketOfBranch("refs/heads/TK-112")).toBe(112);
    expect(ticketOfBranch("tk-1100x")).toBeNull();
    expect(ticketOfBranch("main")).toBeNull();
  });
});

describe("tickets.take (KO-906)", () => {
  it("gives TK-110 to Moussa, moves it to in progress and opens his agent's session", async () => {
    const { ctx, tables, emit } = contextOf();
    const out = await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out).toMatchObject({
      key: "TK-110",
      state: "in_progress",
      assigneeId: "moussa",
      session: true,
    });
    const row = tables.get(ticketsTickets)?.find((ticket) => ticket.number === 110);
    expect(row).toMatchObject({ state: "in_progress", assigneeId: "moussa", position: 1 });
    expect(tables.get(ticketsSessions)).toEqual([
      expect.objectContaining({
        ticketId: "id-110",
        agentTokenId: "token-moussa",
        personId: "moussa",
        client: "claude-code",
        state: "working",
      }),
    ]);
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 1 });
    expect(takeTicket.log?.({ input: {} as never, output: out })).toEqual({
      key: "tickets.log.taken",
      params: { key: "TK-110" },
    });
  });

  it("changes nothing when the agent takes again what it holds", async () => {
    const { ctx, tables, emit } = contextOf({ sessions: [{ ...SESSION }] });
    const row = tables.get(ticketsTickets)?.find((ticket) => ticket.number === 110);
    Object.assign(row ?? {}, { assigneeId: "moussa", state: "in_progress" });
    await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(tables.get(ticketsSessions)).toHaveLength(1);
    expect(emit).not.toHaveBeenCalled();
  });

  it("takes without a session for a person or the Koklo agent, and keeps a ticket in review where it is", async () => {
    const { ctx, tables } = contextOf({ actor: { kind: "person", userId: "moussa" } });
    const out = await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-113" }, ctx);
    expect(out).toMatchObject({ state: "in_review", session: false });
    const koklo = contextOf({ actor: { kind: "agent", userId: "moussa", agentId: "koklo" } });
    await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, koklo.ctx);
    expect(tables.get(ticketsSessions)).toEqual([]);
    expect(koklo.tables.get(ticketsSessions)).toEqual([]);
  });

  it("refuses a ticket another person holds, or where another agent's session is open", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-111" }, ctx),
    ).rejects.toMatchObject({
      messageKey: "tickets.error.taken",
      params: { key: "TK-111", name: "Karim Haidara" },
    });
    const other = contextOf({ sessions: [{ ...SESSION, agentTokenId: "token-other" }] });
    await expect(
      runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, other.ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.taken" });
  });

  it("names the agent `other` when its token cannot be read", async () => {
    const { ctx, tables } = contextOf({ tokens: "fails" });
    await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(tables.get(ticketsSessions)?.[0]?.client).toBe("other");
    const unknown = contextOf({ tokens: [] });
    await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, unknown.ctx);
    expect(unknown.tables.get(ticketsSessions)?.[0]?.client).toBe("other");
  });

  it("reads the agent's product stored on its token before its name (KO-909)", async () => {
    const { ctx, tables } = contextOf({
      tokens: [{ id: "token-moussa", name: "Claude Code", client: "codex" }],
    });
    await runOperation(takeTicket, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(tables.get(ticketsSessions)?.[0]?.client).toBe("codex");
  });
});

describe("tickets.report and tickets.endSession (KO-906)", () => {
  it("adds a known step with its facts, and the agent's own words", async () => {
    const { ctx, tables, emit } = contextOf({ sessions: [{ ...SESSION }] });
    const written = await runOperation(
      reportStep,
      { projectId: PROJECT, ticket: "TK-110", step: "tests_written", count: 9 },
      ctx,
    );
    expect(written.step.text).toBe('tickets.step.testsWritten {"count":9}');
    await runOperation(reportStep, { projectId: PROJECT, ticket: "TK-110", step: "branch" }, ctx);
    const words = await runOperation(
      reportStep,
      { projectId: PROJECT, ticket: "TK-110", words: "  Je relis le reçu  " },
      ctx,
    );
    expect(words.step.text).toBe("Je relis le reçu");
    expect(tables.get(ticketsSessionSteps)).toEqual([
      expect.objectContaining({
        sessionId: "session-1",
        source: "agent",
        messageKey: "tickets.step.testsWritten",
        params: { count: 9 },
        words: null,
      }),
      expect.objectContaining({
        messageKey: "tickets.step.branch",
        params: { branch: "tk-110-payer-l-acompte" },
      }),
      expect.objectContaining({ messageKey: null, params: null, words: "Je relis le reçu" }),
    ]);
    expect(emit).toHaveBeenCalledTimes(3);
    expect(reportStep.log?.({ input: {} as never, output: words })).toBeNull();
  });

  it("refuses a step without its fact, both a step and words, or neither", async () => {
    const { ctx } = contextOf({ sessions: [{ ...SESSION }] });
    await expect(
      runOperation(reportStep, { projectId: PROJECT, ticket: "TK-110", step: "pull_request" }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.stepFact" });
    await expect(
      runOperation(
        reportStep,
        { projectId: PROJECT, ticket: "TK-110", step: "tests_passing", words: "ok" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
    await expect(
      runOperation(
        reportStep,
        { projectId: PROJECT, ticket: "TK-110", words: "x".repeat(201) },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
  });

  it("refuses a report or an end from who does not hold the open session", async () => {
    const { ctx } = contextOf({ sessions: [{ ...SESSION, agentTokenId: "token-other" }] });
    await expect(
      runOperation(
        reportStep,
        { projectId: PROJECT, ticket: "TK-110", step: "tests_passing" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noSession", params: { key: "TK-110" } });
    const person = contextOf({
      actor: { kind: "person", userId: "moussa" },
      sessions: [{ ...SESSION }],
    });
    await expect(
      runOperation(endSession, { projectId: PROJECT, ticket: "TK-110" }, person.ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noSession" });
  });

  it("ends the session: the ticket stays where it is", async () => {
    const { ctx, tables } = contextOf({ sessions: [{ ...SESSION }] });
    const out = await runOperation(endSession, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.key).toBe("TK-110");
    expect(tables.get(ticketsSessions)?.[0]).toMatchObject({ state: "ended" });
    expect(tables.get(ticketsTickets)?.find((row) => row.number === 110)?.state).toBe("to_do");
    expect(endSession.log?.({ input: {} as never, output: out })).toEqual({
      key: "tickets.log.sessionEnded",
      params: { key: "TK-110" },
    });
  });
});

describe("tickets.session (KO-906)", () => {
  it("gives the open session with its agent, its person's role and its steps in order", async () => {
    const { ctx } = contextOf({
      sessions: [
        { ...SESSION, id: "old", state: "ended", startedAt: new Date("2027-02-18T08:00:00Z") },
        { ...SESSION },
      ],
      steps: [
        {
          id: "s1",
          sessionId: "session-1",
          at: new Date("2027-02-19T08:12:00Z"),
          source: "koklo",
          messageKey: "tickets.step.testsPassing",
          params: null,
          words: null,
        },
        {
          id: "s2",
          sessionId: "session-1",
          at: new Date("2027-02-19T08:13:00Z"),
          source: "mystery",
          messageKey: null,
          params: null,
          words: "Je relis",
        },
        { id: "s3", sessionId: "old", at: new Date(), source: "agent", words: "ancien" },
      ],
    });
    const out = await runOperation(readSession, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.session).toEqual({
      state: "working",
      client: "claude-code",
      person: { id: "moussa", name: "Moussa Keita", role: "dev" },
      startedAt: "2027-02-19T08:11:00.000Z",
      endedAt: null,
      steps: [
        {
          id: "s1",
          at: "2027-02-19T08:12:00.000Z",
          source: "koklo",
          text: "tickets.step.testsPassing {}",
        },
        { id: "s2", at: "2027-02-19T08:13:00.000Z", source: "agent", text: "Je relis" },
      ],
    });
  });

  it("gives null without a session, and no role where the team cannot be read", async () => {
    const none = contextOf();
    expect(
      await runOperation(readSession, { projectId: PROJECT, ticket: "TK-110" }, none.ctx),
    ).toEqual({ session: null });
    const ended = new Date("2027-02-19T11:00:00Z");
    const { ctx } = contextOf({
      team: "fails",
      sessions: [{ ...SESSION, state: "ended", endedAt: ended, client: "vim" }],
    });
    const out = await runOperation(readSession, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(out.session).toMatchObject({
      state: "ended",
      client: "other",
      endedAt: "2027-02-19T11:00:00.000Z",
      person: { role: null },
    });
  });
});

describe("tickets.mine (KO-906)", () => {
  it("gives the person's tickets of the current sprint, to do first, with what the agent holds", async () => {
    const { ctx } = contextOf({ sessions: [{ ...SESSION, ticketId: "id-113" }] });
    const out = await runOperation(readMine, { projectId: PROJECT }, ctx);
    expect(out.version).toEqual({ number: "0.1.0", state: "construction" });
    expect(out.sprint).toBe(2);
    expect(out.tickets).toEqual([
      {
        key: "TK-114",
        title: "Ticket 114",
        state: "to_do",
        blockedReason: "attend Stripe",
        screen: "S-06",
        branch: "tk-114-ticket-114",
        taken: false,
        fix: null,
      },
      expect.objectContaining({ key: "TK-113", state: "in_review", taken: true }),
    ]);
  });

  it("takes the next sprint not done when none is being built, and says when there is none", async () => {
    const upcoming = contextOf({
      actor: { kind: "person", userId: "moussa" },
      sprints: [
        { number: 2, startsOn: "2999-01-08", endsOn: "2999-01-14" },
        { number: 1, startsOn: "2998-01-01", endsOn: "2998-01-07" },
      ],
    });
    const out = await runOperation(readMine, { projectId: PROJECT }, upcoming.ctx);
    // Sprint 1's only ticket is done: sprint 2 comes next.
    expect(out.sprint).toBe(2);
    expect(out.tickets.map((ticket) => ticket.key)).toEqual(["TK-114", "TK-113"]);
    const none = contextOf({ sprints: [] });
    expect(await runOperation(readMine, { projectId: PROJECT }, none.ctx)).toMatchObject({
      sprint: null,
      tickets: [],
    });
  });
});
