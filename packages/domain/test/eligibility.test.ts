import { describe, expect, it } from "vitest";
import {
  areDependenciesSatisfied,
  createDependencyGraph,
  isEligible,
  TICKET_STATUSES,
  type TicketStatus,
} from "../src/index.ts";
import { byKey, makeTicket, ticketIn } from "./helpers.ts";

const dep = (ticket: string, dependsOn: string, type: "blocks" | "related" = "blocks") => ({
  ticket,
  dependsOn,
  type,
});

describe("E1 without a dependency", () => {
  it("a todo ticket without a dependency is eligible", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    expect(isEligible(a, createDependencyGraph(), byKey([a]))).toBe(true);
  });
});

describe("E2 one done dependency", () => {
  it("is eligible", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    const b = ticketIn("done", { key: "TK-2" });
    const graph = createDependencyGraph([dep("TK-1", "TK-2")]);
    expect(isEligible(a, graph, byKey([a, b]))).toBe(true);
  });
});

describe("E3 all blocking dependencies", () => {
  it("done + in_review: not eligible", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    const b = ticketIn("done", { key: "TK-2" });
    const c = ticketIn("in_review", { key: "TK-3" });
    const graph = createDependencyGraph([dep("TK-1", "TK-2"), dep("TK-1", "TK-3")]);
    expect(isEligible(a, graph, byKey([a, b, c]))).toBe(false);
  });
});

describe("E4 each of the 7 statuses for a blocks dependency", () => {
  it.each(TICKET_STATUSES.map((status) => [status] as [TicketStatus]))(
    "dependency in %s: eligible iff done (cancelled does not satisfy, H5)",
    (status) => {
      const a = ticketIn("todo", { key: "TK-1" });
      const b = ticketIn(status, { key: "TK-2" });
      const graph = createDependencyGraph([dep("TK-1", "TK-2")]);
      expect(isEligible(a, graph, byKey([a, b]))).toBe(status === "done");
      expect(areDependenciesSatisfied(a, graph, byKey([a, b]))).toBe(status === "done");
    },
  );
});

describe("E5 related dependency", () => {
  it("does not block, whatever the status of the target", () => {
    for (const status of TICKET_STATUSES) {
      const a = ticketIn("todo", { key: "TK-1" });
      const b = ticketIn(status, { key: "TK-2" });
      const graph = createDependencyGraph([dep("TK-1", "TK-2", "related")]);
      expect(isEligible(a, graph, byKey([a, b]))).toBe(true);
    }
  });

  it("an unknown related does not block either", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    const graph = createDependencyGraph([dep("TK-1", "TK-77", "related")]);
    expect(isEligible(a, graph, byKey([a]))).toBe(true);
  });
});

describe("E6 dependency on a missing key (fail-closed, H7)", () => {
  it("is not eligible and throws no exception", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    const graph = createDependencyGraph([dep("TK-1", "TK-77")]);
    expect(() => isEligible(a, graph, byKey([a]))).not.toThrow();
    expect(isEligible(a, graph, byKey([a]))).toBe(false);
    expect(areDependenciesSatisfied(a, graph, byKey([a]))).toBe(false);
  });
});

describe("E7 only todo is eligible", () => {
  it.each(TICKET_STATUSES.map((status) => [status] as [TicketStatus]))(
    "ticket in %s without a dependency: eligible iff todo",
    (status) => {
      const a = ticketIn(status, { key: "TK-1" });
      expect(isEligible(a, createDependencyGraph(), byKey([a]))).toBe(status === "todo");
    },
  );

  it("a non-todo ticket whose dependencies are satisfied stays satisfied but ineligible", () => {
    const a = ticketIn("backlog", { key: "TK-1" });
    expect(areDependenciesSatisfied(a, createDependencyGraph(), byKey([a]))).toBe(true);
    expect(isEligible(a, createDependencyGraph(), byKey([a]))).toBe(false);
  });
});

describe("E8 only the direct dependency counts", () => {
  it("A->B->C, C done, B todo: A not eligible; B eligible", () => {
    const a = ticketIn("todo", { key: "TK-1" });
    const b = ticketIn("todo", { key: "TK-2" });
    const c = ticketIn("done", { key: "TK-3" });
    const graph = createDependencyGraph([dep("TK-1", "TK-2"), dep("TK-2", "TK-3")]);
    const all = byKey([a, b, c]);
    expect(isEligible(a, graph, all)).toBe(false);
    expect(isEligible(b, graph, all)).toBe(true);
  });

  it("is pure: the inputs do not change", () => {
    const a = makeTicket({ key: "TK-1", status: "todo" });
    const tickets = byKey([a]);
    isEligible(a, createDependencyGraph(), tickets);
    expect(tickets.size).toBe(1);
    expect(Object.isFrozen(a)).toBe(true);
  });
});
