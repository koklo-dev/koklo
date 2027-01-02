/**
 * Pure rules of a ticket's pull request (sprint 9, KO-907): which ticket a pull request belongs to, where the ticket
 * goes when its pull request opens, merges or closes, and its five checks, recomputed from what GitHub and the CI said
 * (the test report, the check runs of its head commit, the reviews) and from the signed version. Koklo never merges:
 * nothing here, nor anywhere in the module, asks GitHub to.
 */
import { featureTagOf, scenarioTagsOf } from "@koklo/kit";
import type { ScreenFact } from "./screen.ts";
import { ticketOfBranch } from "./session.ts";
import type { TicketState } from "./tickets.ts";

/** The five checks, in the order the `Pull request` tab lists them. */
export const CHECK_IDS = ["tests", "scenarios", "screen", "version", "review"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

/** A green check, a red cross, a clock. */
export const CHECK_STATES = ["pending", "passed", "failed"] as const;
export type CheckState = (typeof CHECK_STATES)[number];

/** A pull request is open, merged (on GitHub, by a person) or closed without merging. */
export const PULL_REQUEST_STATES = ["open", "merged", "closed"] as const;
export type PullRequestState = (typeof PULL_REQUEST_STATES)[number];

/** A check as stored: its state and what it says, a message key and its parameters, rendered in each reader's language. */
export interface CheckResult {
  readonly state: CheckState;
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export type Checks = Readonly<Record<CheckId, CheckResult>>;

/** The check run Koklo publishes on the head commit (sprint 9 decisions): not one of the team's tests. */
export const SCREEN_CHECK_RUN = "Koklo · écran conforme";

/** How many tests a CI report may hold, and how many tags one test may carry (the Kit's, shared with Acceptance). */
export { REPORT_TESTS_MAX, TEST_TAGS_MAX } from "@koklo/kit";

/** What the CI reported for the pull request (`tickets.reportTests`): counts, and counts by scenario tag. */
export interface TestReport {
  readonly total: number;
  readonly passed: number;
  /** `@TS-016` → its tests and those passing. */
  readonly tags: Readonly<Record<string, { readonly total: number; readonly passed: number }>>;
  /** When it was reported, an ISO instant. */
  readonly at: string;
  /** The head commit it was run on, when the CI said. */
  readonly headSha: string | null;
}

/** A check run of the head commit, by name, as GitHub last said it. */
export interface CheckRunFact {
  readonly status: string;
  readonly conclusion: string | null;
}

export const REVIEW_STATES = ["approved", "changes_requested", "commented", "dismissed"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

/** A reviewer's standing review, by login: only a person's counts, never a bot's or an app's. */
export interface ReviewFact {
  readonly state: ReviewState;
  readonly bot: boolean;
}

/** Everything the checks are computed from, kept on the pull request. */
export interface PullRequestFacts {
  readonly report: TestReport | null;
  readonly runs: Readonly<Record<string, CheckRunFact>>;
  readonly reviews: Readonly<Record<string, ReviewFact>>;
  /** The last screen pushed for the head commit (KO-908); absent or null before any. */
  readonly screen?: ScreenFact | null;
}

export const NO_FACTS: PullRequestFacts = { report: null, runs: {}, reviews: {} };

/**
 * The features' scenario tags a test carries (`@TS-016`, a criterion's `@TS-016-1` counted as its feature's), read the
 * Kit's way, as Acceptance reads them: those of its name and its own tags, upper case, once each.
 */
export function tagsOfTest(test: { readonly name: string; readonly tags?: readonly string[] }) {
  return [...new Set(scenarioTagsOf(test).map(featureTagOf))];
}

/** A CI report, counted: every test, those passing, and by scenario tag. A skipped test counts as not passing. */
export function reportOf(
  tests: readonly {
    readonly name: string;
    readonly outcome: "passed" | "failed" | "skipped";
    readonly tags?: readonly string[];
  }[],
  at: Date,
  headSha: string | null,
): TestReport {
  const tags: Record<string, { total: number; passed: number }> = {};
  let passed = 0;
  for (const test of tests) {
    const ok = test.outcome === "passed";
    if (ok) passed += 1;
    for (const tag of tagsOfTest(test)) {
      const count = tags[tag] ?? { total: 0, passed: 0 };
      tags[tag] = { total: count.total + 1, passed: count.passed + (ok ? 1 : 0) };
    }
  }
  return { total: tests.length, passed, tags, at: at.toISOString(), headSha };
}

const check = (
  state: CheckState,
  key: string,
  params: Record<string, string | number> = {},
): CheckResult => ({ state, key: `tickets.check.${key}`, params });

/** Conclusions that fail a check run; `neutral` and `skipped` do not. */
const FAILING = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "action_required",
  "startup_failure",
]);

/**
 * `Tests`: the CI's report (`48 sur 48 passent`), else the check runs GitHub ran on the head commit (Koklo's own screen
 * check left out), else waiting.
 */
export function testsCheck(facts: PullRequestFacts): CheckResult {
  const { report } = facts;
  if (report && report.total > 0) {
    return report.passed === report.total
      ? check("passed", "testsPassed", { passed: report.passed, total: report.total })
      : check("failed", "testsFailed", {
          failed: report.total - report.passed,
          total: report.total,
        });
  }
  const runs = Object.entries(facts.runs).filter(([name]) => name !== SCREEN_CHECK_RUN);
  if (runs.length === 0) return check("pending", "testsWaiting");
  const failed = runs.filter(([, run]) => run.conclusion && FAILING.has(run.conclusion)).length;
  if (failed > 0) return check("failed", "githubFailed", { failed, count: runs.length });
  const running = runs.some(([, run]) => run.status !== "completed");
  return running
    ? check("pending", "githubRunning", { count: runs.length })
    : check("passed", "githubPassed", { count: runs.length });
}

/**
 * `Scénarios du ticket`: the report's tests tagged with the ticket's scenarios (one per criterion), `9 sur 9 : @TS-016,
 * @TS-017, @TS-011`; a scenario no test carries fails it, naming it.
 */
export function scenariosCheck(facts: PullRequestFacts, tags: readonly string[]): CheckResult {
  if (tags.length === 0) return check("passed", "scenariosNone");
  const list = tags.join(", ");
  const { report } = facts;
  if (!report) return check("pending", "scenariosWaiting", { tags: list });
  const missing = tags.filter((tag) => !report.tags[tag]);
  if (missing.length > 0) return check("failed", "scenariosMissing", { tags: missing.join(", ") });
  let total = 0;
  let passed = 0;
  for (const tag of tags) {
    total += report.tags[tag]?.total ?? 0;
    passed += report.tags[tag]?.passed ?? 0;
  }
  return passed === total
    ? check("passed", "scenariosPassed", { passed, total, tags: list })
    : check("failed", "scenariosFailed", { failed: total - passed, total, tags: list });
}

/**
 * `Écran conforme à l’écran validé` (KO-908), from the last screen pushed for the head commit: it fails when a support
 * drifts beyond the limit (`S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px`, the largest drift of the
 * supports) or lacks a key of the mockup (naming it); it waits while no screen, or not every validated support, was
 * pushed; it passes with the largest drift (`S-06 · écart maximal 1 px, seuil 4 px`).
 */
export function screenCheck(facts: PullRequestFacts): CheckResult {
  const fact = facts.screen;
  if (!fact) return check("pending", "screenWaiting");
  const verdicts = Object.values(fact.supports).filter((verdict) => verdict !== undefined);
  const base = { screen: fact.screen, limit: fact.limit };
  const drifting = verdicts
    .filter((verdict) => !verdict.passed && verdict.worst)
    .sort((a, b) => (b.worst?.pixels ?? 0) - (a.worst?.pixels ?? 0))[0]?.worst;
  if (drifting) {
    return check("failed", "screenDrift", {
      ...base,
      role: drifting.role,
      text: drifting.text,
      pixels: drifting.pixels,
      kind: drifting.kind,
    });
  }
  const missing = verdicts.find((verdict) => !verdict.passed && verdict.missing)?.missing;
  if (missing) {
    return check("failed", "screenMissing", { ...base, role: missing.role, text: missing.text });
  }
  const waiting = fact.expected.find((support) => !fact.supports[support]);
  if (waiting) return check("pending", "screenPartial", { screen: fact.screen, support: waiting });
  const drift = verdicts.reduce((largest, verdict) => Math.max(largest, verdict.drift), 0);
  return check("passed", "screenPassed", { ...base, drift });
}

/** The signed version as Versions says it: signed or not, and its tag's name and whether it is set. */
export interface VersionStanding {
  readonly version: string;
  readonly signed: boolean;
  readonly tag: { readonly name: string; readonly set: boolean } | null;
}

/** `Version signée`: `Le ticket fait partie de spec-v0.1.0` once its version is signed and tagged. */
export function versionCheck(standing: VersionStanding | null): CheckResult {
  if (!standing) return check("pending", "versionUnknown");
  if (!standing.signed) return check("failed", "versionUnsigned", { version: standing.version });
  const tag = standing.tag?.name ?? `spec-v${standing.version}`;
  return standing.tag?.set
    ? check("passed", "versionPassed", { tag })
    : check("pending", "versionTagPending", { tag });
}

/**
 * `Relecture humaine`: a person's approval on GitHub passes it, a person asking for changes fails it; an approval by a
 * bot or an app never counts. While it waits, the read names who may review (`Awa ou Karim, sur GitHub`).
 */
export function reviewCheck(facts: PullRequestFacts): CheckResult {
  const people = Object.entries(facts.reviews).filter(([, review]) => !review.bot);
  const changes = people.find(([, review]) => review.state === "changes_requested");
  if (changes) return check("failed", "reviewChanges", { login: changes[0] });
  const approved = people.find(([, review]) => review.state === "approved");
  if (approved) return check("passed", "reviewApproved", { login: approved[0] });
  return check("pending", "reviewWaiting");
}

/** A reviewer's standing review after a new one: a comment leaves an approval or a change request standing. */
export function withReview(
  reviews: Readonly<Record<string, ReviewFact>>,
  login: string,
  review: ReviewFact,
): Record<string, ReviewFact> {
  const next = { ...reviews };
  const before = next[login];
  if (review.state === "dismissed") delete next[login];
  else if (review.state !== "commented" || !before) next[login] = review;
  return next;
}

/** The five checks from the facts, the ticket's scenario tags and its version's standing (kept as it was when unread). */
export function checksOf(
  facts: PullRequestFacts,
  tags: readonly string[],
  version: CheckResult,
): Checks {
  return {
    tests: testsCheck(facts),
    scenarios: scenariosCheck(facts, tags),
    screen: screenCheck(facts),
    version,
    review: reviewCheck(facts),
  };
}

/** Whether a check blocks the merge: one failed (`… · un contrôle bloque`). */
export const isBlocking = (checks: Checks): boolean =>
  CHECK_IDS.some((id) => checks[id].state === "failed");

/**
 * The ticket a pull request belongs to: its head branch starts with `tk-110`, else its title holds `(TK-110)`; null
 * for a pull request of no ticket.
 */
export function ticketOfPullRequest(pull: {
  readonly headBranch: string;
  readonly title: string;
}): number | null {
  const byBranch = ticketOfBranch(pull.headBranch);
  if (byBranch !== null) return byBranch;
  const found = /\(TK-(\d{1,9})\)/i.exec(pull.title);
  return found ? Number(found[1]) : null;
}

/**
 * Where a ticket goes when its pull request changes (sprint 9 decisions): opened, it waits for a review (`À relire`);
 * merged, it is done; closed without merging, it goes back to `En cours`. Null when it stays where it is.
 */
export function placeAfter(state: TicketState, pull: PullRequestState): TicketState | null {
  if (pull === "merged") return state === "done" ? null : "done";
  if (pull === "open") return state === "to_do" || state === "in_progress" ? "in_review" : null;
  return state === "in_review" ? "in_progress" : null;
}
