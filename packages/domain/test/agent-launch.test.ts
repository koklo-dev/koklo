import { describe, expect, it } from "vitest";
import {
  AGENT_LAUNCH_STALE_MS,
  AGENT_LAUNCH_STATUSES,
  AGENT_PROPOSAL_KINDS,
  AGENT_PROPOSE_LIMITS,
  AGENT_PROPOSE_QUEUE,
  AGENT_READS,
  agentProposeSingletonKey,
  DELIVERABLES,
  FUNCTIONAL_MODES,
  isActiveLaunch,
  isStaleLaunch,
  LAUNCH_DISCARD_REASONS,
  LAUNCH_STOP_REASONS,
  PROPOSAL_NOTIFY_AFTER_MS,
  SECURITY_MODES,
} from "../src/index.ts";

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: cases of one procedure, one test per behaviour
describe("TK-99a constants and rules of the agent launch", () => {
  it("`agent-propose` queue, singleton per launch", () => {
    expect(AGENT_PROPOSE_QUEUE).toBe("agent-propose");
    expect(agentProposeSingletonKey("abc")).toBe("abc");
  });

  it("seven deliverables in writing order", () => {
    expect([...DELIVERABLES]).toEqual([
      "functional",
      "data",
      "architecture",
      "technical",
      "security",
      "design",
      "quality",
    ]);
  });

  it("modes of the Features deliverable, statuses, types and caps of the sheet", () => {
    expect([...FUNCTIONAL_MODES]).toEqual(["complete", "criteria", "update", "all"]);
    expect([...AGENT_LAUNCH_STATUSES]).toEqual(["queued", "running", "done", "failed", "canceled"]);
    expect([...AGENT_PROPOSAL_KINDS]).toEqual([
      "feature",
      "criteria",
      "rule",
      "role",
      "flow",
      "table",
      "relations",
      "fixtures",
      "component",
      "archflow",
      "adr",
      "doc_section",
      "stack",
      "op",
      "nfr",
      "env",
      "threat",
      "sensitive",
      "right",
      "asvs",
      "summary",
    ]);
    expect(AGENT_PROPOSE_LIMITS).toEqual({
      zones: 12,
      perZone: 25,
      perLaunch: 500,
      instruction: 500,
      segments: 8,
      links: 200,
      coverage: { features: 15, flows: 5, components: 10, calls: 30, roles: 5, reprises: 60 },
    });
  });

  it("TK-114b: closed reasons for a dropped zone and for stopping the launch (B618)", () => {
    expect([...LAUNCH_DISCARD_REASONS]).toEqual([
      "truncated",
      "output_invalid",
      "prompt_rejected",
      "refused",
    ]);
    expect([...LAUNCH_STOP_REASONS]).toEqual(["completed", "cap", "deadline", "cancelled"]);
  });

  it("modes of Security (TK-117, B806)", () => {
    expect([...SECURITY_MODES]).toEqual(["threats", "classify", "asvs", "summary"]);
  });

  it("What the agent reads for Security: features, roles, tables, technical specification, current security", () => {
    expect([...AGENT_READS.security]).toEqual([
      "functional.features",
      "functional.roles",
      "data.tables",
      "technical.current",
      "security.current",
    ]);
  });

  it("What the agent reads for the Features deliverable: frozen folder, Summary, risks, current specification", () => {
    expect([...AGENT_READS.functional]).toEqual([
      "idea.frozen",
      "idea.synthesis",
      "idea.risks",
      "functional.current",
    ]);
  });

  it("What the agent reads for Data: functional specification, rules, roles, journeys, current model (TK-107)", () => {
    expect([...AGENT_READS.data]).toEqual([
      "functional.features",
      "functional.rules",
      "functional.roles",
      "functional.flows",
      "data.current",
    ]);
  });

  it("What the agent reads for Architecture: Features, tables, current architecture, known requirements (TK-111)", () => {
    expect([...AGENT_READS.architecture]).toEqual([
      "functional.features",
      "functional.rules",
      "functional.roles",
      "functional.flows",
      "data.tables",
      "architecture.current",
      "nfr.known",
    ]);
  });

  it("What the agent reads for Technical: Features, tables, architecture, known requirements, current specification (TK-115)", () => {
    expect([...AGENT_READS.technical]).toEqual([
      "functional.features",
      "functional.rules",
      "functional.roles",
      "functional.flows",
      "data.tables",
      "architecture.current",
      "nfr.known",
      "technical.current",
    ]);
  });

  it("an active launch is queued or running; stale after 5 minutes without a signal", () => {
    expect(isActiveLaunch("queued")).toBe(true);
    expect(isActiveLaunch("running")).toBe(true);
    expect(isActiveLaunch("done")).toBe(false);
    expect(AGENT_LAUNCH_STALE_MS).toBe(300_000);
    const now = new Date("2026-11-11T10:00:00Z");
    expect(isStaleLaunch("running", new Date(now.getTime() - 300_001), now)).toBe(true);
    expect(isStaleLaunch("running", new Date(now.getTime() - 299_000), now)).toBe(false);
    expect(isStaleLaunch("queued", new Date(now.getTime() - 400_000), now)).toBe(false);
    expect(isStaleLaunch("done", new Date(now.getTime() - 400_000), now)).toBe(false);
  });

  it("the user has left after 30 seconds without a read", () => {
    expect(PROPOSAL_NOTIFY_AFTER_MS).toBe(30_000);
  });
});
