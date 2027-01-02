/**
 * The release pull request's check run `koklo/version` (KO-1011, sprint 10 decisions): green on the commit the client
 * accepted, running on the commit the campaign tries, red on any other head commit of a pull request towards the
 * repository's default branch. Pure rules: the operations read the facts and queue what this says (`ctx.checks`).
 */
import type { CheckRunState, MessageRef } from "@koklo/kit";
import { campaignKey } from "./campaign.ts";

/** The check's name, what a branch protection requires: the same in every language. */
export const VERSION_CHECK = "koklo/version";

/** GitHub accepts a check run on a full commit only. */
const FULL_SHA = /^[0-9a-f]{40}$/i;

export const isFullSha = (sha: string): boolean => FULL_SHA.test(sha);

/** Two commits are the same when one names the other (a short SHA of 7 characters or more, as the CI may report). */
export function sameCommit(left: string, right: string): boolean {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  if (a.length < 7 || b.length < 7) return false;
  return a.startsWith(b) || b.startsWith(a);
}

/** What the check is computed from: the latest campaign on the repository, and the latest report the client accepted. */
export interface VersionCheckFacts {
  readonly campaign: {
    readonly number: number;
    readonly state: string;
    readonly commit: string;
    readonly version: string;
  } | null;
  readonly accepted: {
    readonly commit: string;
    readonly version: string;
    /** Her name, as the team reads it; null when it is not known. */
    readonly signer: string | null;
    /** When she signed, an ISO instant. */
    readonly at: string;
  } | null;
}

/** A check run to publish: its state, title and summary (message keys), and the parameters written as a day. */
export interface VersionCheck {
  readonly state: CheckRunState;
  readonly title: MessageRef;
  readonly summary: MessageRef;
  readonly dates: readonly string[];
}

/**
 * The check on commit `sha`: green on the accepted commit, with who signed and when; running on the commit an open or sent campaign tries; red anywhere else, naming the accepted commit when
 * there is one. Null for a repository that never had a campaign: Koklo says nothing of its pull requests.
 */
export function versionCheckOn(sha: string, facts: VersionCheckFacts): VersionCheck | null {
  const { campaign, accepted } = facts;
  if (accepted && sameCommit(sha, accepted.commit)) {
    return {
      state: "success",
      title: { key: "acceptance.check.signedTitle" },
      summary: {
        key: "acceptance.check.signed",
        params: {
          named: accepted.signer ? "yes" : "no",
          signer: accepted.signer ?? "",
          date: accepted.at,
          version: accepted.version,
        },
      },
      dates: ["date"],
    };
  }
  if (
    campaign &&
    (campaign.state === "open" || campaign.state === "sent") &&
    sameCommit(sha, campaign.commit)
  ) {
    return {
      state: "in_progress",
      title: { key: "acceptance.check.runningTitle" },
      summary: {
        key: "acceptance.check.running",
        params: { campaign: campaignKey(campaign.number), version: campaign.version },
      },
      dates: [],
    };
  }
  if (!campaign && !accepted) return null;
  return {
    state: "failure",
    title: { key: "acceptance.check.missingTitle" },
    summary: {
      key: "acceptance.check.missing",
      params: {
        accepted: accepted ? "yes" : "no",
        commit: accepted ? accepted.commit.slice(0, 7) : "",
      },
    },
    dates: [],
  };
}
