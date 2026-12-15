import { describe, expect, it } from "vitest";
import {
  CounterLimitReachedError,
  escalate,
  InvalidTicketError,
  recordAttempt,
  recordReviewRound,
  transitionTicket,
} from "../src/index.ts";
import { makeTicket, ticketIn } from "./helpers.ts";

describe("C1 ticket neuf", () => {
  it("starts at 0 attempts and 0 review rounds", () => {
    expect(makeTicket()).toMatchObject({ attempts: 0, reviewRounds: 0 });
  });
});

describe("C2 capped increments", () => {
  it("recordAttempt increments by 1 without touching reviewRounds", () => {
    const next = recordAttempt(makeTicket(), { max: 3 });
    expect(next).toMatchObject({ attempts: 1, reviewRounds: 0 });
  });
  it("recordReviewRound increments by 1 without touching attempts", () => {
    const next = recordReviewRound(makeTicket({ attempts: 2 }), { max: 3 });
    expect(next).toMatchObject({ attempts: 2, reviewRounds: 1 });
  });
  it("accepts reaching the cap then refuses beyond it", () => {
    const atMax = recordAttempt(makeTicket({ attempts: 2 }), { max: 3 });
    expect(atMax.attempts).toBe(3);
    const ticket = makeTicket({ attempts: 3 });
    expect(() => recordAttempt(ticket, { max: 3 })).toThrow(CounterLimitReachedError);
    expect(() => recordAttempt(ticket, { max: 3 })).toThrow(
      expect.objectContaining({ counter: "attempts", max: 3 }),
    );
    expect(ticket.attempts).toBe(3);
  });
  it("independent review cap", () => {
    const ticket = makeTicket({ reviewRounds: 2, attempts: 0 });
    expect(() => recordReviewRound(ticket, { max: 2 })).toThrow(
      expect.objectContaining({ counter: "reviewRounds", max: 2 }),
    );
    expect(recordAttempt(ticket, { max: 1 }).attempts).toBe(1);
  });
  it("refuses an invalid cap", () => {
    for (const max of [-1, 1.5, Number.NaN]) {
      expect(() => recordAttempt(makeTicket(), { max })).toThrow(InvalidTicketError);
    }
  });
  it("returns a frozen ticket distinct from the input", () => {
    const ticket = makeTicket();
    const next = recordAttempt(ticket, { max: 3 });
    expect(next).not.toBe(ticket);
    expect(Object.isFrozen(next)).toBe(true);
    expect(ticket.attempts).toBe(0);
  });
});

describe("C3 incident-07-counters-reset-on-escalation", () => {
  it("incident-07-counters-reset-on-escalation: escalate resets attempts AND reviewRounds to 0", () => {
    const stuck = ticketIn("in_progress", { attempts: 3, reviewRounds: 2 });
    const escalated = escalate(stuck);
    expect(escalated).toMatchObject({ attempts: 0, reviewRounds: 0, status: "blocked" });
    expect(stuck).toMatchObject({ attempts: 3, reviewRounds: 2, status: "in_progress" });
  });
  it("a ticket taken again after escalation is not escalated again immediately", () => {
    const escalated = escalate(ticketIn("in_progress", { attempts: 3, reviewRounds: 2 }));
    const resumed = transitionTicket(transitionTicket(escalated, "todo"), "in_progress");
    expect(recordAttempt(resumed, { max: 3 }).attempts).toBe(1);
    expect(recordReviewRound(resumed, { max: 2 }).reviewRounds).toBe(1);
  });
  it("from a status without a transition to blocked, only the counters change", () => {
    const backlog = escalate(ticketIn("backlog", { attempts: 1, reviewRounds: 1 }));
    expect(backlog).toMatchObject({ status: "backlog", attempts: 0, reviewRounds: 0 });
    const done = escalate(ticketIn("done", { attempts: 1 }));
    expect(done.status).toBe("done");
  });
});

describe("C4 incident-08-review-budget-persists-across-resume", () => {
  it("incident-08-review-budget-persists-across-resume: only escalation resets", () => {
    let ticket = ticketIn("in_progress");
    for (let round = 1; round <= 3; round += 1) {
      ticket = transitionTicket(ticket, "in_review");
      ticket = recordReviewRound(ticket, { max: 5 });
      ticket = transitionTicket(ticket, "in_progress");
      expect(ticket.reviewRounds).toBe(round);
    }
    expect(escalate(ticket).reviewRounds).toBe(0);
  });
});

describe("C5 invalid counters on creation", () => {
  const bad = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "2"];
  it.each(bad.map((v) => [String(v), v] as const))("refuses attempts = %s", (_l, v) => {
    expect(() => makeTicket({ attempts: v })).toThrow(
      expect.objectContaining({ field: "attempts" }),
    );
  });
  it.each(bad.map((v) => [String(v), v] as const))("refuses reviewRounds = %s", (_l, v) => {
    expect(() => makeTicket({ reviewRounds: v })).toThrow(
      expect.objectContaining({ field: "reviewRounds" }),
    );
  });
});
