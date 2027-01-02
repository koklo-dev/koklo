import { describe, expect, it } from "vitest";
import {
  checksOf,
  isBlocking,
  NO_FACTS,
  placeAfter,
  reportOf,
  reviewCheck,
  SCREEN_CHECK_RUN,
  scenariosCheck,
  tagsOfTest,
  testsCheck,
  ticketOfPullRequest,
  versionCheck,
  withReview,
} from "../src/domain/checks.ts";

const AT = new Date("2027-02-19T10:50:00Z");

/** 48 tests, 9 of them tagged with TK-110's scenarios (3 per feature). */
function report48(failing = 0) {
  const tests = Array.from({ length: 48 }, (_, index) => {
    const tag = index < 9 ? ["@TS-016", "@TS-017", "@TS-011"][index % 3] : null;
    return {
      name: tag ? `${tag} criterion ${index}` : `unit ${index}`,
      outcome: (index < failing ? "failed" : "passed") as "passed" | "failed",
    };
  });
  return reportOf(tests, AT, null);
}

describe("the ticket a pull request belongs to", () => {
  it("by its head branch, else by its title, else none", () => {
    expect(ticketOfPullRequest({ headBranch: "tk-110-acompte", title: "Acompte" })).toBe(110);
    expect(ticketOfPullRequest({ headBranch: "feat/x", title: "Payer l’acompte (TK-110)" })).toBe(
      110,
    );
    expect(ticketOfPullRequest({ headBranch: "feat/x", title: "Payer (tk-112)" })).toBe(112);
    expect(ticketOfPullRequest({ headBranch: "main", title: "Chore" })).toBeNull();
  });
});

describe("where the ticket goes", () => {
  it("opened: to review; merged: done; closed unmerged: back in progress", () => {
    expect(placeAfter("in_progress", "open")).toBe("in_review");
    expect(placeAfter("to_do", "open")).toBe("in_review");
    expect(placeAfter("in_review", "open")).toBeNull();
    expect(placeAfter("done", "open")).toBeNull();
    expect(placeAfter("in_review", "merged")).toBe("done");
    expect(placeAfter("done", "merged")).toBeNull();
    expect(placeAfter("in_review", "closed")).toBe("in_progress");
    expect(placeAfter("done", "closed")).toBeNull();
  });
});

describe("the test report", () => {
  it("counts every test, those passing and by scenario tag, from names and tags", () => {
    const report = reportOf(
      [
        { name: "pays the deposit @TS-016", outcome: "passed" },
        { name: "refuses a card", outcome: "failed", tags: ["@ts-016", "@TS-017"] },
        { name: "skipped", outcome: "skipped" },
      ],
      AT,
      "a".repeat(40),
    );
    expect(report).toEqual({
      total: 3,
      passed: 1,
      tags: { "@TS-016": { total: 2, passed: 1 }, "@TS-017": { total: 1, passed: 0 } },
      at: AT.toISOString(),
      headSha: "a".repeat(40),
    });
    expect(tagsOfTest({ name: "@TS-011 and @TS-011" })).toEqual(["@TS-011"]);
  });
});

describe("Tests", () => {
  it("48 sur 48 passent from the report, or those failing", () => {
    expect(testsCheck({ ...NO_FACTS, report: report48() })).toEqual({
      state: "passed",
      key: "tickets.check.testsPassed",
      params: { passed: 48, total: 48 },
    });
    expect(testsCheck({ ...NO_FACTS, report: report48(2) })).toMatchObject({
      state: "failed",
      params: { failed: 2, total: 48 },
    });
  });

  it("without a report, GitHub's check runs of the head commit, Koklo's own screen check left out", () => {
    expect(testsCheck(NO_FACTS).state).toBe("pending");
    const runs = {
      test: { status: "completed", conclusion: "success" },
      lint: { status: "completed", conclusion: "skipped" },
      [SCREEN_CHECK_RUN]: { status: "completed", conclusion: "failure" },
    };
    expect(testsCheck({ ...NO_FACTS, runs })).toMatchObject({
      state: "passed",
      key: "tickets.check.githubPassed",
      params: { count: 2 },
    });
    expect(
      testsCheck({
        ...NO_FACTS,
        runs: { ...runs, e2e: { status: "in_progress", conclusion: null } },
      }),
    ).toMatchObject({ state: "pending", key: "tickets.check.githubRunning" });
    expect(
      testsCheck({
        ...NO_FACTS,
        runs: { ...runs, e2e: { status: "completed", conclusion: "failure" } },
      }),
    ).toMatchObject({ state: "failed", params: { failed: 1, count: 3 } });
  });
});

describe("Scénarios du ticket", () => {
  const tags = ["@TS-016", "@TS-017", "@TS-011"];

  it("9 sur 9 with the ticket's tags", () => {
    expect(scenariosCheck({ ...NO_FACTS, report: report48() }, tags)).toEqual({
      state: "passed",
      key: "tickets.check.scenariosPassed",
      params: { passed: 9, total: 9, tags: "@TS-016, @TS-017, @TS-011" },
    });
  });

  it("fails when one fails or no test carries a scenario; waits without a report; passes without any", () => {
    expect(scenariosCheck({ ...NO_FACTS, report: report48(1) }, tags)).toMatchObject({
      state: "failed",
      params: { failed: 1, total: 9 },
    });
    expect(scenariosCheck({ ...NO_FACTS, report: report48() }, [...tags, "@TS-020"])).toEqual({
      state: "failed",
      key: "tickets.check.scenariosMissing",
      params: { tags: "@TS-020" },
    });
    expect(scenariosCheck(NO_FACTS, tags).state).toBe("pending");
    expect(scenariosCheck(NO_FACTS, []).state).toBe("passed");
  });
});

describe("Relecture humaine", () => {
  it("an app's or a bot's approval never counts; a person's does; changes asked fail it", () => {
    const app = withReview({}, "reviewer-app", { state: "approved", bot: true });
    expect(reviewCheck({ ...NO_FACTS, reviews: app }).state).toBe("pending");
    const awa = withReview(app, "awa", { state: "approved", bot: false });
    expect(reviewCheck({ ...NO_FACTS, reviews: awa })).toEqual({
      state: "passed",
      key: "tickets.check.reviewApproved",
      params: { login: "awa" },
    });
    const karim = withReview(awa, "karim", { state: "changes_requested", bot: false });
    expect(reviewCheck({ ...NO_FACTS, reviews: karim })).toMatchObject({
      state: "failed",
      params: { login: "karim" },
    });
  });

  it("a comment leaves a review standing; a dismissal takes it away", () => {
    const approved = withReview({}, "awa", { state: "approved", bot: false });
    expect(withReview(approved, "awa", { state: "commented", bot: false })).toEqual(approved);
    expect(withReview({}, "awa", { state: "commented", bot: false })).toEqual({
      awa: { state: "commented", bot: false },
    });
    expect(withReview(approved, "awa", { state: "dismissed", bot: false })).toEqual({});
  });
});

describe("Version signée", () => {
  it("passes once signed and tagged, waits for the tag, fails unsigned, waits when unread", () => {
    expect(
      versionCheck({ version: "0.1.0", signed: true, tag: { name: "spec-v0.1.0", set: true } }),
    ).toEqual({
      state: "passed",
      key: "tickets.check.versionPassed",
      params: { tag: "spec-v0.1.0" },
    });
    expect(versionCheck({ version: "0.1.0", signed: true, tag: null })).toMatchObject({
      state: "pending",
      params: { tag: "spec-v0.1.0" },
    });
    expect(versionCheck({ version: "0.2.0", signed: false, tag: null }).state).toBe("failed");
    expect(versionCheck(null).key).toBe("tickets.check.versionUnknown");
  });
});

describe("the five checks", () => {
  it("in order, the screen waiting for KO-908, blocking once one fails", () => {
    const version = versionCheck({ version: "0.1.0", signed: true, tag: null });
    const checks = checksOf({ ...NO_FACTS, report: report48() }, ["@TS-016"], version);
    expect(Object.keys(checks)).toEqual(["tests", "scenarios", "screen", "version", "review"]);
    expect(checks.screen).toEqual({
      state: "pending",
      key: "tickets.check.screenWaiting",
      params: {},
    });
    expect(isBlocking(checks)).toBe(false);
    expect(isBlocking(checksOf({ ...NO_FACTS, report: report48(1) }, [], version))).toBe(true);
  });
});
