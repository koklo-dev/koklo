import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsPullRequests,
  ticketsScreenChecks,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsTickets,
} from "../src/db/tables.ts";
import { readAgentActivity } from "../src/operations/agent-activity.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

type Row = Record<string, unknown>;

const ticket = (number: number, extra: Row = {}) => ({
  id: `id-${number}`,
  number,
  title: `Ticket ${number}`,
  blockedReason: null,
  ...extra,
});

const session = (id: string, number: number, token: string, extra: Row = {}) => ({
  id,
  projectId: PROJECT,
  ticketId: `id-${number}`,
  agentTokenId: token,
  personId: "moussa",
  state: "working",
  startedAt: new Date("2027-02-19T08:00:00Z"),
  ...extra,
});

const review = (state: string) => ({ state, key: `tickets.check.${state}`, params: {} });

function contextOf(tables: Map<unknown, Row[]>, team: "fails" | undefined = undefined) {
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([key, value]) =>
      Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
    );
  const select = vi.fn(async (table: unknown, query?: { where?: Row }) =>
    (tables.get(table) ?? []).filter((row) => matches(row, query?.where)),
  );
  const call = vi.fn(async (operation: string) => {
    if (operation === "team.members" && team !== "fails") {
      return {
        members: [
          { id: "moussa", name: "Moussa Keita", role: "dev" },
          { id: "karim", name: "Karim Haddad", role: "dev" },
          { id: "lea", name: "Léa Martin", role: "designer" },
        ],
      };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const t = vi.fn((ref: string | { key: string; params?: Row }, params?: Row) =>
    typeof ref === "string"
      ? `${ref}${params ? ` ${JSON.stringify(params)}` : ""}`
      : `${ref.key} ${JSON.stringify(ref.params ?? {})}`,
  );
  return {
    organizationId: "org",
    projectId: PROJECT,
    locale: "fr-FR",
    actor: { kind: "person", userId: "awa" },
    can: async () => true,
    call,
    t,
    db: { select },
  } as unknown as OperationContext;
}

const read = (ctx: OperationContext) =>
  runOperation(readAgentActivity, { projectId: PROJECT }, ctx) as Promise<{
    agents: { agentId: string; key: string; kind: string; now: string; detail: string }[];
  }>;

describe("what each agent does now (KO-909)", () => {
  it("says nothing without an open session", async () => {
    const tables = new Map<unknown, Row[]>([
      [ticketsSessions, [session("s1", 110, "token-moussa", { state: "ended" })]],
    ]);
    expect(await read(contextOf(tables))).toEqual({ agents: [] });
  });

  it("gives each agent its latest open session, the most telling state first", async () => {
    const tables = new Map<unknown, Row[]>([
      [
        ticketsTickets,
        [
          ticket(110),
          ticket(112),
          ticket(113),
          ticket(114, { blockedReason: "attend Stripe" }),
          ticket(115),
          ticket(116),
        ],
      ],
      [
        ticketsSessions,
        [
          session("s110", 110, "token-moussa"),
          session("s112", 112, "token-karim", { personId: "karim" }),
          session("s113", 113, "token-awa"),
          session("s114", 114, "token-lea"),
          session("s115", 115, "token-codex"),
          session("s116", 116, "token-other"),
          // An older session of Moussa's agent: its latest speaks for it.
          session("s-old", 116, "token-moussa", { startedAt: new Date("2027-02-18T08:00:00Z") }),
        ],
      ],
      [
        ticketsPullRequests,
        [
          {
            ticketId: "id-110",
            number: 42,
            state: "open",
            personId: "moussa",
            openedAt: new Date(),
            checks: { review: review("pending") },
          },
          {
            ticketId: "id-113",
            number: 43,
            state: "open",
            personId: "awa",
            openedAt: new Date(),
            checks: { review: review("passed") },
          },
        ],
      ],
      [
        ticketsScreenChecks,
        [
          {
            ticketId: "id-112",
            support: "desktop",
            pushedAt: new Date(),
            passed: false,
            fixRequestedAt: new Date(),
            limit: 4,
            drifts: [
              { key: "cta", kind: "down", pixels: 6, role: "button", text: "Continuer" },
              { key: "title", kind: "up", pixels: 5, role: "heading", text: "Créneau" },
            ],
            missing: [],
          },
          {
            ticketId: "id-115",
            support: "phone",
            pushedAt: new Date(),
            passed: false,
            fixRequestedAt: new Date(),
            limit: 4,
            drifts: [],
            missing: [{ key: "cta", role: "button", text: "Continuer" }],
          },
        ],
      ],
      [
        ticketsSessionSteps,
        [
          { sessionId: "s116", at: new Date("2027-02-19T09:00:00Z"), words: "Écrit les tests" },
          { sessionId: "s116", at: new Date("2027-02-19T08:30:00Z"), words: "Lit le brief" },
        ],
      ],
    ]);
    const { agents } = await read(contextOf(tables));
    const byAgent = Object.fromEntries(agents.map((agent) => [agent.agentId, agent]));
    expect(agents).toHaveLength(6);
    expect(byAgent["token-moussa"]).toMatchObject({
      key: "TK-110",
      kind: "review",
      now: "tickets.activity.review",
    });
    // Karim may review Moussa's pull request, Moussa himself and the Designer do not.
    expect(byAgent["token-moussa"]?.detail).toContain('"names":"Karim"');
    expect(byAgent["token-karim"]).toMatchObject({ key: "TK-112", kind: "fix" });
    expect(byAgent["token-karim"]?.now).toContain('"pixels":6');
    expect(byAgent["token-karim"]?.detail).toContain("tickets.activity.fixDetail");
    expect(byAgent["token-codex"]).toMatchObject({
      kind: "fix",
      now: "tickets.activity.fixMissing",
    });
    expect(byAgent["token-awa"]).toMatchObject({ kind: "pullRequest" });
    expect(byAgent["token-awa"]?.detail).toMatch(/\.$/);
    expect(byAgent["token-lea"]).toMatchObject({ kind: "blocked", detail: "attend Stripe" });
    expect(byAgent["token-other"]).toMatchObject({ kind: "working", detail: "Écrit les tests" });
  });

  it("says a review waits for anyone when the team cannot be read, and a session without steps", async () => {
    const tables = new Map<unknown, Row[]>([
      [ticketsTickets, [ticket(110), ticket(111)]],
      [
        ticketsSessions,
        [session("s110", 110, "token-moussa"), session("s111", 111, "token-karim")],
      ],
      [
        ticketsPullRequests,
        [
          {
            ticketId: "id-110",
            number: 42,
            state: "open",
            personId: "moussa",
            openedAt: new Date(),
            checks: { review: review("pending") },
          },
        ],
      ],
    ]);
    const { agents } = await read(contextOf(tables, "fails"));
    expect(agents.find((agent) => agent.agentId === "token-moussa")?.detail).toContain(
      "tickets.activity.reviewDetailAnyone",
    );
    expect(agents.find((agent) => agent.agentId === "token-karim")?.detail).toContain(
      "tickets.activity.workingDetail",
    );
  });
});
