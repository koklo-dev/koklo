import { date, defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
import { CAMPAIGN_STATES } from "../domain/campaign.ts";
import { NOTES_AUTHORS, type NoteLine } from "../domain/notes.ts";
import { TRIAL_AUTHORS } from "../domain/proposal.ts";
import type { ReportContent } from "../domain/report.ts";
import type { TagCounts } from "../domain/results.ts";

/**
 * A group of the signed version as the campaign took it: its folder, title and description, in the spec's order, and
 * its features' ids and titles in order (KO-1004; absent from a campaign opened before).
 */
export interface CampaignGroup {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly features?: readonly { readonly id: string; readonly title: string }[];
}

/**
 * The acceptance campaigns (sprint 10 decisions): `R-` + `number`, unique in the project; the signed version tried
 * (`0.1.0`), the state (`open` while it runs, `sent` once the report went to the client, `signed` or `refused` by her),
 * the test environment (its name, address and the note the client reads on it), the repository and the commit tried,
 * its first and last days (calendar dates in the project's time zone), who opened it and when, when it was frozen (the
 * report sent), and the signed version's groups as the campaign took them (the signed version never changes, so its
 * pages never read the spec again for a title). Work tracking, never in the spec.
 */
export const acceptanceCampaigns = defineTable(
  "acceptance_campaigns",
  {
    projectId: uuid(),
    version: text(),
    number: integer(),
    state: text().default("open"),
    environmentName: text(),
    environmentUrl: text(),
    environmentNote: text().default(""),
    repository: text(),
    commit: text(),
    startsOn: date(),
    endsOn: date(),
    groups: json<CampaignGroup[]>(),
    openedBy: person().optional(),
    openedAt: timestamp(),
    frozenAt: timestamp().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "number"], unique: true },
      { columns: ["organizationId", "projectId", "version"] },
    ],
    checks: [{ column: "state", oneOf: CAMPAIGN_STATES }],
  },
);

/** A trial's states: to do, played and it works, returned (it did not), or to replay after a fix. */
export const TRIAL_STATES = ["to_do", "works", "returned", "to_replay"] as const;
/** A scenario's results, and who plays it: the CI (a test carries its tag) or the team. */
export const SCENARIO_RESULTS = ["to_play", "passed", "failed"] as const;
export const SCENARIO_PLAYERS = ["ci", "team"] as const;

/**
 * The campaign Koklo proposed for a built version (KO-1002) and nobody opened yet: how its trials were named (`koklo`
 * or `rules`), who asked for it, and once opened, when and which campaign it became. Its trials are rows of
 * `acceptance_trials` (`proposal_id`), edited before the campaign opens; its scenarios are computed again from the signed
 * version when it opens (the same version always gives the same ones).
 */
export const acceptanceProposals = defineTable(
  "acceptance_proposals",
  {
    projectId: uuid(),
    version: text(),
    /** The scenarios it holds: one per criterion of the signed version. */
    scenarios: integer(),
    namedBy: text(),
    createdBy: person().optional(),
    openedAt: timestamp().optional(),
    campaignId: uuid().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "projectId", "version"] }],
    checks: [{ column: "namedBy", oneOf: ["koklo", "rules"] }],
  },
);

/**
 * A scenario of a campaign (KO-1002): one criterion of a feature of the signed version (`TS-016-1`), its text as signed
 * and its group; who plays it (`ci` while a test may carry its tag, `team` when none does, KO-1003), its result, the
 * commit and the run it comes from, who recorded it and when, the team's note (200 characters at most).
 */
export const acceptanceScenarios = defineTable(
  "acceptance_scenarios",
  {
    projectId: uuid(),
    campaignId: uuid(),
    featureId: text(),
    criterion: integer(),
    scenarioId: text(),
    text: text(),
    groupId: text(),
    playedBy: text().default("ci"),
    result: text().default("to_play"),
    commit: text().optional(),
    runId: uuid().optional(),
    recordedBy: person().optional(),
    recordedAt: timestamp().optional(),
    note: text().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "campaignId", "scenarioId"], unique: true },
      { columns: ["organizationId", "campaignId", "groupId"] },
    ],
    checks: [
      { column: "playedBy", oneOf: SCENARIO_PLAYERS },
      { column: "result", oneOf: SCENARIO_RESULTS },
    ],
  },
);

/**
 * A trial of the client (KO-1002): `E-` + `number` in its proposal and then its campaign, its group and features, its
 * title, steps ("Comment faire", four at most) and what should happen, in her words, the minutes it takes and its place;
 * its state, when she played it and on which commit; who named it. Proposed with the campaign (`proposal_id`), it joins
 * the campaign when it opens (`campaign_id`).
 */
export const acceptanceTrials = defineTable(
  "acceptance_trials",
  {
    projectId: uuid(),
    proposalId: uuid(),
    campaignId: uuid().optional(),
    number: integer(),
    groupId: text(),
    featureIds: json<string[]>(),
    title: text(),
    steps: json<string[]>(),
    expected: json<string[]>(),
    minutes: integer(),
    position: integer().default(0),
    state: text().default("to_do"),
    playedAt: timestamp().optional(),
    playedCommit: text().optional(),
    namedBy: text(),
  },
  {
    indexes: [
      { columns: ["organizationId", "proposalId", "number"], unique: true },
      { columns: ["organizationId", "campaignId"] },
    ],
    checks: [
      { column: "state", oneOf: TRIAL_STATES },
      { column: "namedBy", oneOf: TRIAL_AUTHORS },
    ],
  },
);

/**
 * A run the CI reported on the test environment (KO-1003): the campaign, the repository and the commit it tested, who
 * reported it (the person behind the token) and when, its tests and those passing, and its counts by scenario tag. Every
 * run is kept: after the report was sent the campaign stays on its commit, and a newer run is shown, not taken.
 */
export const acceptanceRuns = defineTable(
  "acceptance_runs",
  {
    projectId: uuid(),
    campaignId: uuid(),
    repository: text(),
    commit: text(),
    reportedBy: person().optional(),
    total: integer(),
    passed: integer(),
    tags: json<TagCounts>(),
  },
  { indexes: [{ columns: ["organizationId", "campaignId", "createdAt"] }] },
);

/** Where a return comes from: a trial of the client, a scenario that failed (the CI's or the team's), a review. */
export const RETURN_ORIGINS = ["trial", "scenario", "review"] as const;
/** A return's class: to classify until a person of the team picks one (KO-1007). */
export const RETURN_CLASSES = ["to_classify", "blocking", "minor", "change"] as const;
/** The classes a person (or Koklo's proposal) picks: a blocking or a minor defect, or a change request. */
export const PROPOSED_CLASSES = ["blocking", "minor", "change"] as const;

/**
 * Something that did not work during the campaign (sprint 10 decisions): its title and the words as written (2000
 * characters at most), who found it (none for the CI), where it comes from (a trial, a scenario, a review) with the
 * features it touches, its class (`to_classify` until a person picks one, KO-1007), and when it closed. KO-1003 opens the
 * returns of failed scenarios, KO-1006 the client's (origin `trial`) and the note the team writes her (`client_note`, set
 * when it classifies); KO-1007 adds its group, Koklo's proposal, the defect's ticket or where the change was planned, and
 * who classified it and when. A change request closes once planned; a defect once its ticket is done.
 */
export const acceptanceReturns = defineTable(
  "acceptance_returns",
  {
    projectId: uuid(),
    campaignId: uuid(),
    title: text(),
    words: text().default(""),
    foundBy: person().optional(),
    origin: text(),
    trialId: uuid().optional(),
    scenarioId: text().optional(),
    featureIds: json<string[]>(),
    class: text().default("to_classify"),
    closedAt: timestamp().optional(),
    clientNote: text().optional(),
    /** The group it is about: the trial's, the scenario's, or the one the team named on a review (KO-1007). */
    groupId: text().optional(),
    /** Koklo's proposal (KO-1007): its class and why, once asked (`proposed_at`; no class when no AI could answer). */
    proposedClass: text().optional(),
    proposedReason: text().optional(),
    proposedAt: timestamp().optional(),
    /** A defect's ticket (`TK-115`), or where a change request was planned (`0.2.0`, or `later`). */
    ticket: text().optional(),
    plannedIn: text().optional(),
    classifiedBy: person().optional(),
    classifiedAt: timestamp().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "campaignId", "createdAt"] }],
    checks: [
      { column: "origin", oneOf: RETURN_ORIGINS },
      { column: "class", oneOf: RETURN_CLASSES },
      { column: "proposedClass", oneOf: PROPOSED_CLASSES },
    ],
  },
);

/**
 * A capture the client joined to her return (KO-1006): the return, its type (PNG or JPEG) and its bytes in base64, 2 MB
 * at most. Kept apart from the return so that lists of returns never carry images.
 */
export const acceptanceAttachments = defineTable(
  "acceptance_attachments",
  {
    projectId: uuid(),
    returnId: uuid(),
    type: text(),
    data: text(),
  },
  {
    indexes: [{ columns: ["organizationId", "returnId"] }],
    checks: [{ column: "type", oneOf: ["image/png", "image/jpeg"] }],
  },
);

/**
 * The release notes of a campaign (KO-1008): one sentence per group of the signed version (`lines`, in the spec's
 * order), whom they are written for, what comes next (`later`, null when nothing is planned) and the version it names,
 * who wrote them (`koklo`, `rules`, or `team` once edited by hand: Koklo then rewrites them only when asked), when, and
 * who edited them last. One row per campaign; a new campaign of the version starts from the team's words.
 */
export const acceptanceReleaseNotes = defineTable(
  "acceptance_release_notes",
  {
    projectId: uuid(),
    campaignId: uuid(),
    lines: json<NoteLine[]>(),
    audience: text().optional(),
    later: text().optional(),
    laterVersion: text().optional(),
    writtenBy: text(),
    writtenAt: timestamp(),
    editedBy: person().optional(),
    editedAt: timestamp().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "campaignId"], unique: true }],
    checks: [{ column: "writtenBy", oneOf: NOTES_AUTHORS }],
  },
);

/** The client's decision on the report (KO-1010): without reserve, with reserves, or not yet. */
export const REPORT_DECISIONS = ["accepted", "reserves", "refused"] as const;

/**
 * The acceptance report of a campaign (KO-1009, sprint 10 decisions): the commit it was sent on, the content the client
 * reads (what was tried, the result, the returns, the release notes) and its `fingerprint`, who sent it and when, and
 * when it was withdrawn before she signed; then her decision (KO-1010), her reserves or her words, who signed and when.
 * One row each time the report is sent: a withdrawn one stays, and so does a refused one.
 */
export const acceptanceReports = defineTable(
  "acceptance_reports",
  {
    projectId: uuid(),
    campaignId: uuid(),
    /** The campaign's number when it was sent (`R-1`): a refusal opens the next one on the same campaign (KO-1010). */
    number: integer(),
    commit: text(),
    content: json<ReportContent>(),
    fingerprint: text(),
    sentBy: person().optional(),
    sentAt: timestamp(),
    withdrawnAt: timestamp().optional(),
    decision: text().optional(),
    /** Her reserves (one per line) or, when she does not sign yet, her words. */
    words: text().optional(),
    signedBy: person().optional(),
    signedAt: timestamp().optional(),
    /** The project's Owners when it was sent: a copy of the signed report goes to them by email (KO-1010). */
    copyTo: json<string[]>().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "campaignId", "sentAt"] }],
    checks: [{ column: "decision", oneOf: REPORT_DECISIONS }],
  },
);
