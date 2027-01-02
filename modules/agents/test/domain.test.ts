import { describe, expect, it } from "vitest";
import {
  type AgentRead,
  agentRoute,
  clientKey,
  dateOf,
  firstNameOf,
  nowOf,
  pageOf,
} from "../src/domain/agents.ts";

const ID = "0b7c6f9e-1d1a-4a8e-9a55-6a3a3a4f1e01";

const agent = (extra: Partial<AgentRead> = {}): AgentRead => ({
  id: ID,
  name: "Claude Code",
  client: "claude-code",
  machine: "MacBook Pro de Moussa",
  person: { id: "moussa", name: "Moussa Keita", role: "dev" },
  connectedAt: "2027-02-10T09:00:00.000Z",
  lastUsedAt: null,
  paused: null,
  mine: false,
  canManage: false,
  ...extra,
});

describe("the Agents app's rules (KO-909)", () => {
  it("opens the list, or an agent's sheet by its token's id", () => {
    expect(pageOf("/")).toEqual({ kind: "list" });
    expect(pageOf("/agent/nope")).toEqual({ kind: "list" });
    expect(pageOf(`${agentRoute(ID.toUpperCase())}?x=1`)).toEqual({ kind: "agent", id: ID });
  });

  it("names a person by her first name and a product by its catalog key", () => {
    expect(firstNameOf("  Moussa Keita ")).toBe("Moussa");
    expect(clientKey("claude-code")).toBe("claudeCode");
    expect(clientKey("codex")).toBe("codex");
  });

  it("says a paused agent first, then its open session, else nothing", () => {
    const activity = {
      agentId: ID,
      key: "TK-110",
      title: "Rappel par SMS la veille",
      kind: "review" as const,
      now: "attend la relecture",
      detail: "Pull request #42 ouverte.",
      startedAt: "2027-02-19T08:00:00.000Z",
    };
    expect(nowOf(agent({ paused: { at: new Date(), by: "Awa" } }), [activity])).toEqual({
      kind: "paused",
    });
    expect(nowOf(agent(), [activity])).toEqual({ kind: "working", activity });
    expect(nowOf(agent(), [])).toEqual({ kind: "idle" });
  });

  it("reads a date given as a Date or as a string", () => {
    const at = new Date("2027-02-10T09:00:00.000Z");
    expect(dateOf(at)).toBe(at);
    expect(dateOf("2027-02-10T09:00:00.000Z").getTime()).toBe(at.getTime());
  });
});
