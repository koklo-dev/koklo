import { describe, expect, it } from "vitest";
import {
  campaignKey,
  compareNumbers,
  followedVersion,
  groupCounts,
  isBuilt,
  landingOf,
  reportStateOf,
} from "../src/domain/campaign.ts";

describe("the Acceptance app's rules (KO-1001)", () => {
  it("numbers a campaign R-1 and compares versions as numbers", () => {
    expect(campaignKey(1)).toBe("R-1");
    expect(compareNumbers("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareNumbers("1.0", "1.0.0")).toBe(0);
  });

  it("follows the version the desktop follows when it is built or in acceptance, else the one being built", () => {
    const versions = [
      { number: "0.2.0", state: "framing" },
      { number: "0.1.0", state: "construction" },
      { number: "0.3.0", state: "validated" },
    ];
    expect(followedVersion(versions, "0.2.0")?.number).toBe("0.1.0");
    expect(followedVersion(versions, "0.3.0")?.number).toBe("0.1.0");
    expect(followedVersion(versions, "0.1.0")?.number).toBe("0.1.0");
    expect(followedVersion(versions, undefined)?.number).toBe("0.1.0");
    const two = [
      { number: "0.1.0", state: "acceptance" },
      { number: "0.2.0", state: "construction" },
    ];
    expect(followedVersion(two, "0.2.0")?.number).toBe("0.2.0");
  });

  it("falls back on a signed version not built, then the last delivered, then none", () => {
    expect(followedVersion([{ number: "0.1.0", state: "validated" }], undefined)?.number).toBe(
      "0.1.0",
    );
    expect(
      followedVersion(
        [
          { number: "0.1.0", state: "delivered" },
          { number: "0.2.0", state: "delivered" },
        ],
        undefined,
      )?.number,
    ).toBe("0.2.0");
    expect(followedVersion([{ number: "0.1.0", state: "framing" }], undefined)).toBeNull();
  });

  it("says a version is built once in construction with every ticket done, or further on", () => {
    expect(isBuilt("construction", { total: 14, done: 14 })).toBe(true);
    expect(isBuilt("construction", { total: 14, done: 13 })).toBe(false);
    expect(isBuilt("construction", { total: 0, done: 0 })).toBe(false);
    expect(isBuilt("validated", { total: 0, done: 0 })).toBe(false);
    expect(isBuilt("acceptance", { total: 14, done: 12 })).toBe(true);
    expect(isBuilt("delivered", { total: 0, done: 0 })).toBe(true);
  });

  it("lands on the campaign, the proposal, or why it waits", () => {
    expect(landingOf({ version: null, built: false, campaign: null })).toBe("noVersion");
    expect(landingOf({ version: { state: "construction" }, built: false, campaign: null })).toBe(
      "notBuilt",
    );
    expect(landingOf({ version: { state: "construction" }, built: true, campaign: null })).toBe(
      "proposal",
    );
    expect(landingOf({ version: { state: "acceptance" }, built: true, campaign: {} })).toBe(
      "campaign",
    );
  });

  it("counts each group's checks passed and who plays them, in the spec's order", () => {
    const groups = [
      { id: "prestations", title: "Prestations" },
      { id: "rappels", title: "Rappels" },
      { id: "agenda", title: "Agenda du salon" },
    ];
    const checks = [
      { group: "rappels", playedBy: "client" as const, passed: false, failed: true },
      { group: "rappels", playedBy: "ci" as const, passed: true, failed: false },
      { group: "prestations", playedBy: "team" as const, passed: true, failed: false },
    ];
    expect(groupCounts(groups, checks)).toEqual([
      {
        id: "prestations",
        title: "Prestations",
        passed: 1,
        failed: 0,
        total: 1,
        playedBy: ["team"],
      },
      {
        id: "rappels",
        title: "Rappels",
        passed: 1,
        failed: 1,
        total: 2,
        playedBy: ["ci", "client"],
      },
      { id: "agenda", title: "Agenda du salon", passed: 0, failed: 0, total: 0, playedBy: [] },
    ]);
  });

  it("says the report is signed once the client signed it, sent while it waits for her, else ready or not", () => {
    expect(reportStateOf(null, true)).toBe("not_ready");
    expect(reportStateOf({ state: "open" }, false)).toBe("not_ready");
    expect(reportStateOf({ state: "open" }, true)).toBe("ready");
    expect(reportStateOf({ state: "sent" }, true)).toBe("sent");
    expect(reportStateOf({ state: "signed" }, false)).toBe("signed");
  });
});
