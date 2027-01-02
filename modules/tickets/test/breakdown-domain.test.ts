import { addCalendarDays } from "@koklo/kit/time";
import { describe, expect, it } from "vitest";
import {
  breakDown,
  chunkFeatures,
  type FeatureFact,
  type JourneyFact,
  nameTickets,
  namingSources,
  type ScreenFact,
  sprintDays,
  sprintsOf,
} from "../src/domain/breakdown.ts";

/** A portal signed with 14 validated screens and 28 features in 7 groups (board FinTicketsDecoupage). */
const FEATURES: FeatureFact[] = Array.from({ length: 28 }, (_, index) => ({
  id: `F-${String(index + 1).padStart(3, "0")}`,
  title: `Feature ${index + 1}`,
  group: `G-${Math.floor(index / 4) + 1}`,
}));
const f = (...numbers: number[]) => numbers.map((n) => `F-${String(n).padStart(3, "0")}`);
const screen = (id: string, journey: string | null, features: string[], state = "validated") => ({
  id,
  title: `Screen ${id}`,
  purpose: `What ${id} shows`,
  journey,
  features,
  state,
});
const SCREENS: ScreenFact[] = [
  screen("S-01", "P-book", f(1, 2)),
  screen("S-02", "P-book", f(3, 4, 5)),
  screen("S-03", "P-book", f(6, 7)),
  screen("S-04", "P-book", f(8, 9)),
  screen("S-05", "P-book", f(10)),
  screen("S-06", "P-pay", f(11, 12, 13)),
  screen("S-07", "P-book", f(14, 15)),
  screen("S-08", "P-manage", f(16, 17, 18)),
  screen("S-09", "P-team", f(19)),
  screen("S-10", "P-team", f(20)),
  screen("S-11", "P-team", f(21, 22)),
  screen("S-12", "P-team", f(23)),
  screen("S-13", "P-team", f(24, 25)),
  screen("S-14", "P-manage", f(26, 27, 28)),
];
const JOURNEYS: JourneyFact[] = [
  { id: "P-book", title: "Réserver", screens: ["S-02", "S-01", "S-03", "S-04", "S-05", "S-07"] },
  { id: "P-pay", title: "Payer", screens: ["S-06"] },
  { id: "P-manage", title: "Gérer", screens: ["S-08", "S-14"] },
  { id: "P-team", title: "L'équipe", screens: ["S-09", "S-10", "S-11", "S-12", "S-13"] },
];
const PORTAL = { screens: SCREENS, journeys: JOURNEYS, features: FEATURES };

describe("the breakdown of a signed version (KO-902)", () => {
  it("proposes 14 tickets in 2 sprints of 7, one per validated screen, in the journeys' order", () => {
    const drafts = breakDown(PORTAL);
    expect(drafts).toHaveLength(14);
    expect(drafts.map((draft) => draft.screen?.id)).toEqual([
      "S-02",
      "S-01",
      "S-03",
      "S-04",
      "S-05",
      "S-07",
      "S-06",
      "S-08",
      "S-14",
      "S-09",
      "S-10",
      "S-11",
      "S-12",
      "S-13",
    ]);
    expect(drafts.map((draft) => draft.sprint)).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2]);
    expect(new Set(drafts.flatMap((draft) => draft.features)).size).toBe(28);
    expect(drafts[0]).toMatchObject({
      screen: { id: "S-02", title: "Screen S-02" },
      features: f(3, 4, 5),
      title: "Screen S-02",
    });
  });

  it("gives the same structure for the same signed version, in whatever order it is read", () => {
    const again = breakDown({
      screens: [...SCREENS].reverse(),
      journeys: JOURNEYS,
      features: FEATURES,
    });
    expect(again).toEqual(breakDown(PORTAL));
  });

  it("splits a screen serving 5 features into two tickets, a group's features kept together", () => {
    const five = breakDown({
      screens: [screen("S-01", "P-book", f(1, 5, 2, 6, 3))],
      journeys: JOURNEYS,
      features: FEATURES.filter((feature) => f(1, 2, 3, 5, 6).includes(feature.id)),
    });
    expect(five.map((draft) => draft.features)).toEqual([f(1, 2, 3), f(5, 6)]);
    expect(five.map((draft) => draft.title)).toEqual(["Screen S-01 (1/2)", "Screen S-01 (2/2)"]);
  });

  it("cuts a group larger than 3 into threes, and lets a small group join what is left", () => {
    const group = (id: string) => (id === "F-009" ? "B" : "A");
    const rank = (id: string) => (id === "A" ? 0 : 1);
    expect(chunkFeatures(f(1, 2, 3, 4, 9), group, rank)).toEqual([f(1, 2, 3), f(4, 9)]);
    expect(
      chunkFeatures(
        f(1, 2, 3, 4, 5, 6),
        () => "A",
        () => 0,
      ),
    ).toEqual([f(1, 2, 3), f(4, 5, 6)]);
  });

  it("gives a feature served by no screen a ticket of its own, after the screens, and skips unvalidated ones", () => {
    const drafts = breakDown({
      screens: [screen("S-01", null, f(1, 99)), screen("S-02", "P-book", f(2), "with_client")],
      journeys: JOURNEYS,
      features: FEATURES.slice(0, 2),
    });
    expect(drafts).toEqual([
      expect.objectContaining({ screen: { id: "S-01", title: "Screen S-01" }, features: f(1) }),
      expect.objectContaining({ screen: null, features: f(2), title: "Feature 2", journey: 4 }),
    ]);
  });

  it("keeps a validated screen serving none of the version's features as a ticket", () => {
    const drafts = breakDown({
      screens: [screen("S-01", "P-book", [])],
      journeys: [],
      features: [],
    });
    expect(drafts).toEqual([expect.objectContaining({ features: [], sprint: 1 })]);
  });

  it("makes as few sprints as 7 a sprint allows, as even as possible", () => {
    expect(sprintsOf(0)).toEqual([]);
    expect(sprintsOf(7)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(sprintsOf(15)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
  });

  it("gives one-week sprints, the first starting on the day given", () => {
    expect(sprintDays(2, "2027-02-27", addCalendarDays)).toEqual([
      { number: 1, startsOn: "2027-02-27", endsOn: "2027-03-05" },
      { number: 2, startsOn: "2027-03-06", endsOn: "2027-03-12" },
    ]);
  });
});

describe("the tickets' names (KO-902)", () => {
  const drafts = breakDown(PORTAL);

  it("takes Koklo's checked names and falls back on the screen's title for the others", () => {
    const { tickets, named } = nameTickets(drafts, [
      { ticket: 1, title: "  Afficher\nles prestations " },
      { ticket: 2, title: "" },
      { ticket: 3, title: "x".repeat(81) },
      { ticket: 1, title: "Twice" },
      { ticket: 99, title: "Nobody" },
    ]);
    expect(named).toBe(true);
    expect(tickets[0]).toEqual({
      title: "Afficher les prestations",
      screen: "S-02",
      screenTitle: "Screen S-02",
      features: f(3, 4, 5),
      sprint: 1,
    });
    expect(tickets.slice(1, 3).map((ticket) => ticket.title)).toEqual([
      "Screen S-01",
      "Screen S-03",
    ]);
  });

  it("reorders as Koklo listed them only inside a journey and a sprint", () => {
    const { tickets } = nameTickets(drafts, [
      { ticket: 7, title: "Payer l'acompte" },
      { ticket: 2, title: "Accueil" },
      { ticket: 1, title: "Prestations" },
    ]);
    // S-06 is alone in its journey: it stays 7th. S-01 goes before S-02 inside Réserver.
    expect(tickets.map((ticket) => ticket.screen).slice(0, 7)).toEqual([
      "S-01",
      "S-02",
      "S-03",
      "S-04",
      "S-05",
      "S-07",
      "S-06",
    ]);
    expect(tickets.map((ticket) => ticket.sprint)).toEqual(drafts.map((draft) => draft.sprint));
  });

  it("names every ticket after its screen without Koklo", () => {
    const { tickets, named } = nameTickets(drafts, null);
    expect(named).toBe(false);
    expect(tickets.map((ticket) => ticket.title)).toEqual(drafts.map((draft) => draft.title));
  });

  it("gives Koklo the numbered tickets with their screens, journeys and features as data", () => {
    const [text] = namingSources(drafts.slice(0, 1), PORTAL);
    expect(text).toBe(
      'Tickets to name, in order:\n1. screen S-02 "Screen S-02" (What S-02 shows) journey "Réserver" sprint 1 features: F-003 Feature 3; F-004 Feature 4; F-005 Feature 5',
    );
    const [alone] = namingSources(
      [{ screen: null, features: ["F-404"], journey: 9, sprint: 1, title: "Lost" }],
      PORTAL,
    );
    expect(alone).toContain("1. no screen sprint 1 features: F-404");
  });
});
