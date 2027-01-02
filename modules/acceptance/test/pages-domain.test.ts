import { describe, expect, it } from "vitest";
import { allPlayed, featureCounts, groupStateOf, totalsOf } from "../src/domain/campaign.ts";
import { findChecks, groupPath, normalized } from "../src/domain/search.ts";

describe("what the campaign's pages count (KO-1004)", () => {
  it("says a group passed once all its checks passed, failing while one fails, else in progress", () => {
    expect(groupStateOf({ passed: 9, failed: 0, total: 9 })).toBe("passed");
    expect(groupStateOf({ passed: 9, failed: 1, total: 11 })).toBe("failed");
    expect(groupStateOf({ passed: 39, failed: 0, total: 40 })).toBe("running");
    expect(groupStateOf({ passed: 0, failed: 0, total: 0 })).toBe("running");
  });

  it("totals the checks and says when everything is played with nothing blocking", () => {
    const totals = totalsOf([
      { group: "a", playedBy: "ci", passed: true, failed: false },
      { group: "a", playedBy: "client", passed: false, failed: true },
      { group: "b", playedBy: "team", passed: false, failed: false },
    ]);
    expect(totals).toEqual({ passed: 1, failed: 1, toPlay: 1, total: 3 });
    expect(allPlayed(totals, 0)).toBe(false);
    const done = { passed: 3, failed: 0, toPlay: 0, total: 3 };
    expect(allPlayed(done, 0)).toBe(true);
    expect(allPlayed(done, 1)).toBe(false);
    expect(allPlayed({ passed: 0, failed: 0, toPlay: 0, total: 0 }, 0)).toBe(false);
  });

  it("counts a group's features in the spec's order, those without title or scenario handled", () => {
    const counts = featureCounts(
      [
        { id: "F-021", title: "Par e-mail" },
        { id: "F-020", title: "Par SMS" },
        { id: "F-022", title: "Sans critère" },
      ],
      [
        { featureId: "F-020", playedBy: "ci", result: "passed" },
        { featureId: "F-021", playedBy: "team", result: "failed" },
        { featureId: "F-021", playedBy: "ci", result: "to_play" },
        { featureId: "F-030", playedBy: "ci", result: "passed" },
      ],
    );
    expect(counts.map((count) => [count.id, count.title, count.playedBy])).toEqual([
      ["F-021", "Par e-mail", ["ci", "team"]],
      ["F-020", "Par SMS", ["ci"]],
      ["F-030", "F-030", ["ci"]],
    ]);
    expect(counts[0]).toMatchObject({ scenarios: 2, passed: 0, failed: 1, toPlay: 1 });
  });

  it("finds by number or words, accents and case aside", () => {
    const facts = {
      groups: [
        {
          id: "rappels",
          title: "Rappels",
          features: [{ id: "F-020", title: "Recevoir un rappel" }],
        },
        { id: "acompte", title: "Paiement de l’acompte" },
      ],
      scenarios: [
        { scenarioId: "TS-020-1", featureId: "F-020", text: "SMS la veille", groupId: "rappels" },
      ],
      trials: [{ number: 7, title: "Recevoir le rappel la veille", groupId: "rappels" }],
    };
    expect(normalized(" Réservation ")).toBe("reservation");
    expect(findChecks("RAPPEL", facts).map((found) => [found.kind, found.id])).toEqual([
      ["group", "rappels"],
      ["feature", "F-020"],
      ["trial", "E-07"],
    ]);
    expect(findChecks("veille", facts).map((found) => found.path)).toEqual([
      "/feature/F-020",
      "/group/rappels",
    ]);
    expect(findChecks("paiement", facts)[0]?.path).toBe(groupPath("acompte"));
    expect(findChecks("  ", facts)).toEqual([]);
    expect(findChecks("e-07", { ...facts, groups: [] })[0]?.params).toEqual({
      trial: "E-07",
      group: "rappels",
    });
  });
});
