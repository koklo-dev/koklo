import { describe, expect, it } from "vitest";
import {
  canTransition,
  InvalidTicketStatusError,
  InvalidTicketTransitionError,
  isTicketStatus,
  TICKET_STATUSES,
  type TicketStatus,
  transitionTicket,
} from "../src/index.ts";
import { makeTicket, ticketIn } from "./helpers.ts";

type Pair = readonly [id: string, from: TicketStatus, to: TicketStatus];

const ALLOWED: readonly Pair[] = [
  ["T01", "backlog", "todo"],
  ["T02", "backlog", "cancelled"],
  ["T03", "todo", "in_progress"],
  ["T04", "todo", "backlog"],
  ["T05", "todo", "blocked"],
  ["T06", "todo", "cancelled"],
  ["T07", "in_progress", "in_review"],
  ["T08", "in_progress", "blocked"],
  ["T09", "in_progress", "todo"],
  ["T10", "in_progress", "cancelled"],
  ["T11", "in_review", "done"],
  ["T12", "in_review", "in_progress"],
  ["T13", "in_review", "blocked"],
  ["T14", "in_review", "cancelled"],
  ["T15", "blocked", "todo"],
  ["T16", "blocked", "backlog"],
  ["T17", "blocked", "cancelled"],
];

const REFUSED: readonly (readonly [TicketStatus, TicketStatus])[] = [
  // auto-transitions (7)
  ["backlog", "backlog"],
  ["todo", "todo"],
  ["in_progress", "in_progress"],
  ["in_review", "in_review"],
  ["blocked", "blocked"],
  ["done", "done"],
  ["cancelled", "cancelled"],
  // terminaux (12)
  ["done", "backlog"],
  ["done", "todo"],
  ["done", "in_progress"],
  ["done", "in_review"],
  ["done", "blocked"],
  ["done", "cancelled"],
  ["cancelled", "backlog"],
  ["cancelled", "todo"],
  ["cancelled", "in_progress"],
  ["cancelled", "in_review"],
  ["cancelled", "blocked"],
  ["cancelled", "done"],
  // sauts interdits (13)
  ["backlog", "in_progress"],
  ["backlog", "in_review"],
  ["backlog", "blocked"],
  ["backlog", "done"],
  ["todo", "in_review"],
  ["todo", "done"],
  ["in_progress", "backlog"],
  ["in_progress", "done"],
  ["in_review", "backlog"],
  ["in_review", "todo"],
  ["blocked", "in_progress"],
  ["blocked", "in_review"],
  ["blocked", "done"],
];

describe("CA1.d statuses (closed list)", () => {
  it("exposes exactly the 7 statuses, in the stable order", () => {
    expect([...TICKET_STATUSES]).toEqual([
      "backlog",
      "todo",
      "in_progress",
      "in_review",
      "blocked",
      "done",
      "cancelled",
    ]);
  });

  it("isTicketStatus accepts the statuses and refuses the rest (CA1.a)", () => {
    for (const status of TICKET_STATUSES) expect(isTicketStatus(status)).toBe(true);
    for (const bad of ["review", "", "BACKLOG", undefined, null, 3, {}]) {
      expect(isTicketStatus(bad)).toBe(false);
    }
  });
});

describe("table exhaustive", () => {
  it("counts 17 allowed and 32 refused, that is the 49 pairs without duplicates or omissions", () => {
    expect(ALLOWED).toHaveLength(17);
    expect(REFUSED).toHaveLength(32);
    const decided = [
      ...ALLOWED.map(([, f, t]) => `${f}>${t}`),
      ...REFUSED.map(([f, t]) => `${f}>${t}`),
    ];
    const product = TICKET_STATUSES.flatMap((f) => TICKET_STATUSES.map((t) => `${f}>${t}`));
    expect(new Set(decided).size).toBe(decided.length);
    expect([...decided].sort()).toEqual([...product].sort());
  });
});

describe("allowed transitions", () => {
  it.each(ALLOWED)("%s: %s -> %s is allowed", (_id, from, to) => {
    const ticket = ticketIn(from);
    const next = transitionTicket(ticket, to);
    expect(next.status).toBe(to);
    expect(canTransition(from, to)).toBe(true);
  });
});

describe("refused transitions", () => {
  it.each(REFUSED)("refuses %s -> %s with InvalidTicketTransitionError(from, to)", (from, to) => {
    const ticket = ticketIn(from);
    let caught: unknown;
    try {
      transitionTicket(ticket, to);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidTicketTransitionError);
    expect(caught).toMatchObject({ from, to });
    expect(ticket.status).toBe(from);
    expect(canTransition(from, to)).toBe(false);
  });
});

describe("consistency and immutability", () => {
  it("CA1.b canTransition and transitionTicket give the same verdict for the 49 pairs", () => {
    for (const from of TICKET_STATUSES) {
      for (const to of TICKET_STATUSES) {
        let ok = true;
        try {
          transitionTicket(ticketIn(from), to);
        } catch {
          ok = false;
        }
        expect(ok).toBe(canTransition(from, to));
      }
    }
  });

  it("CA1.c does not modify the input and keeps key, pkg and sensitivity", () => {
    const ticket = makeTicket({ sensitivity: "sensitive", pkg: "api" });
    const next = transitionTicket(ticket, "todo");
    expect(next).not.toBe(ticket);
    expect(ticket.status).toBe("backlog");
    expect(next).toMatchObject({ key: ticket.key, pkg: "api", sensitivity: "sensitive" });
    expect(Object.isFrozen(next)).toBe(true);
  });

  it("CA1.a refuses a target status outside the list (InvalidTicketStatusError)", () => {
    for (const bad of ["review", "", undefined]) {
      expect(() => transitionTicket(makeTicket(), bad as never)).toThrow(InvalidTicketStatusError);
    }
    expect(canTransition("review" as never, "todo")).toBe(false);
    expect(canTransition("todo", undefined as never)).toBe(false);
  });
});
