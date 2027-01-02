import { defineOperation, type OperationContext, type RowOf, z } from "@koklo/kit";
import {
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceReleaseNotes,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../db/tables.ts";
import {
  allPlayed,
  CAMPAIGN_STATES,
  type CheckFact,
  campaignKey,
  followedVersion,
  groupCounts,
  isBuilt,
  PLAYERS,
  REPORT_STATES,
  reportStateOf,
  type TicketCount,
  totalsOf,
  type VersionFact,
} from "../domain/campaign.ts";
import { isTrialPlayed, reportReadiness } from "../domain/report.ts";
import { clientOf } from "./client.ts";

/** A version of the project (`0.2.0`, or `v0.2.0`). */
export const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

export const SIGNED_STATES = ["validated", "construction", "acceptance", "delivered"] as const;

export const OverviewOut = z.object({
  /**
   * The version the app follows: the one the person's desktop follows when it is being built or in acceptance, else the
   * lowest one in acceptance or construction, else the lowest signed one not delivered. Null before any signature.
   */
  version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable(),
  /** Its tickets and those done (`tickets.overview`'s); the acceptance starts once all are done. */
  tickets: z.object({ total: z.number().int(), done: z.number().int() }),
  /** In construction with every ticket done, or further on: the campaign may be opened. */
  built: z.boolean(),
  /** A campaign Koklo proposed and nobody opened yet (`Campagne proposée`): its scenarios and trials; null when none. */
  proposal: z.object({ scenarios: z.number().int(), trials: z.number().int() }).nullable(),
  /** The version's latest campaign; null before one is opened. */
  campaign: z
    .object({
      /** `R-1`. */
      key: z.string(),
      number: z.number().int(),
      state: z.enum(CAMPAIGN_STATES),
      startsOn: z.string(),
      endsOn: z.string(),
      environment: z.object({ name: z.string(), url: z.string() }),
      repository: z.string(),
      commit: z.string(),
    })
    .nullable(),
  /** The campaign's groups in the spec's order, with their checks passed out of all and who plays them. */
  groups: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      passed: z.number().int(),
      failed: z.number().int(),
      total: z.number().int(),
      playedBy: z.array(z.enum(PLAYERS)),
    }),
  ),
  /** The campaign's checks (its scenarios and the client's trials) passed, failed and left to play (KO-1004). */
  totals: z.object({
    passed: z.number().int(),
    failed: z.number().int(),
    toPlay: z.number().int(),
    total: z.number().int(),
  }),
  /** The client's trials left to play (to do, or to replay after a fix), those played and all (KO-1012). */
  trials: z.object({ toDo: z.number().int(), played: z.number().int(), total: z.number().int() }),
  /**
   * What waits for the team's decision on the desktop (KO-1012, `À décider`): the blocking defects to fix, then the
   * returns to classify (from the client's trials or not), three at most, each with its title.
   */
  decide: z.array(
    z.object({
      kind: z.enum(["fix", "classify"]),
      id: z.string(),
      title: z.string(),
      fromClient: z.boolean(),
    }),
  ),
  /** Every check passed and no blocking defect is open (`Tout est joué, aucune anomalie bloquante`). */
  allPlayed: z.boolean(),
  /** The client's first name (`Marie`) once a campaign is open; null when it is not known to the reader. */
  client: z.string().nullable(),
  /**
   * The campaign's latest run reported by the CI (KO-1003): its commit (a newer one than the campaign's once the report
   * was sent), when, its tests and those passing; null before any (`La CI n’a encore rien rejoué…`).
   */
  run: z
    .object({
      commit: z.string(),
      at: z.string(),
      total: z.number().int(),
      passed: z.number().int(),
    })
    .nullable(),
  /** The returns still open (`2 ouverts`), and the blocking defects among them. */
  returns: z.object({ open: z.number().int(), blocking: z.number().int() }),
  /** Where the acceptance report stands (`pas prêt`, `prêt`, `envoyé`, `signé`, KO-1009). */
  report: z.enum(REPORT_STATES),
  /** Whether the person opens the campaign and records its results (`acceptance.manage`): a Designer reads only. */
  canManage: z.boolean(),
});
export type OverviewRead = z.infer<typeof OverviewOut>;

/** The blocking defects to fix, then the returns to classify, oldest first: three at most (KO-1012). */
function decisionsOf(open: readonly RowOf<typeof acceptanceReturns>[]): OverviewRead["decide"] {
  const line = (row: RowOf<typeof acceptanceReturns>, kind: "fix" | "classify") => ({
    kind,
    id: row.id,
    title: row.title,
    fromClient: row.origin === "trial",
  });
  const byAge = [...open].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return [
    ...byAge.filter((row) => row.class === "blocking").map((row) => line(row, "fix")),
    ...byAge.filter((row) => row.class === "to_classify").map((row) => line(row, "classify")),
  ].slice(0, 3);
}

/**
 * The checks of a campaign (its scenarios, played by the CI or the team, and the client's trials), the returns open
 * (KO-1006) and, before a campaign, the proposal waiting with its scenarios and trials.
 */
async function campaignFacts(
  ctx: OperationContext,
  projectId: string,
  version: string,
  campaignId: string | null,
): Promise<{
  checks: CheckFact[];
  openReturns: number;
  blocking: number;
  trialsToDo: number;
  played: number;
  trialsTotal: number;
  decide: OverviewRead["decide"];
  run: { commit: string; at: string; total: number; passed: number } | null;
  proposal: { scenarios: number; trials: number } | null;
  ready: boolean;
}> {
  if (campaignId === null) {
    const [waiting] = await ctx.db.select(acceptanceProposals, {
      where: { projectId, version, openedAt: null },
      orderBy: [{ column: "createdAt", direction: "desc" }],
      limit: 1,
    });
    const trials = waiting
      ? await ctx.db.select(acceptanceTrials, { where: { proposalId: waiting.id } })
      : [];
    return {
      checks: [],
      openReturns: 0,
      blocking: 0,
      trialsToDo: 0,
      played: 0,
      trialsTotal: 0,
      decide: [],
      run: null,
      proposal: waiting ? { scenarios: waiting.scenarios, trials: trials.length } : null,
      ready: false,
    };
  }
  const [scenarios, trials, open, [run], [notes]] = await Promise.all([
    ctx.db.select(acceptanceScenarios, { where: { campaignId } }),
    ctx.db.select(acceptanceTrials, { where: { campaignId } }),
    ctx.db.select(acceptanceReturns, { where: { campaignId, closedAt: null } }),
    ctx.db.select(acceptanceRuns, {
      where: { campaignId },
      orderBy: [{ column: "createdAt", direction: "desc" }],
      limit: 1,
    }),
    ctx.db.select(acceptanceReleaseNotes, { where: { campaignId }, limit: 1 }),
  ]);
  // The report's four conditions (KO-1009), read from what the overview already holds: no ticket is asked for.
  const { ready } = reportReadiness({
    trials: {
      played: trials.filter((trial) => isTrialPlayed(trial.state)).length,
      total: trials.length,
    },
    blocking: open
      .filter((row) => row.class === "blocking")
      .map((row) => ({ ticket: row.ticket ?? null, state: null })),
    toClassify: open.filter((row) => row.class === "to_classify").length,
    checks: {
      passed: scenarios.filter((scenario) => scenario.result === "passed").length,
      total: scenarios.length,
    },
    notes: notes ? (notes.writtenBy as "koklo" | "rules" | "team") : null,
  });
  return {
    checks: [
      ...scenarios.map((scenario) => ({
        group: scenario.groupId,
        playedBy: scenario.playedBy === "team" ? ("team" as const) : ("ci" as const),
        passed: scenario.result === "passed",
        failed: scenario.result === "failed",
      })),
      ...trials.map((trial) => ({
        group: trial.groupId,
        playedBy: "client" as const,
        passed: trial.state === "works",
        failed: trial.state === "returned",
      })),
    ],
    openReturns: open.length,
    blocking: open.filter((row) => row.class === "blocking").length,
    trialsToDo: trials.filter((trial) => trial.state === "to_do" || trial.state === "to_replay")
      .length,
    played: trials.filter((trial) => isTrialPlayed(trial.state)).length,
    trialsTotal: trials.length,
    decide: decisionsOf(open),
    run: run
      ? {
          commit: run.commit,
          at: run.createdAt.toISOString(),
          total: run.total,
          passed: run.passed,
        }
      : null,
    proposal: null,
    ready,
  };
}

/** The version the app follows and its tickets, read through Versions and Tickets (no import of them). */
export async function followedOf(ctx: OperationContext, projectId: string, asked?: string) {
  const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId });
  const followed = followedVersion(versions, asked);
  if (!followed) return null;
  const { tickets } = await ctx.call<{ tickets: TicketCount }>("tickets.overview", {
    projectId,
    versionId: followed.number,
  });
  return {
    number: followed.number,
    state: followed.state as (typeof SIGNED_STATES)[number],
    tickets,
    built: isBuilt(followed.state, tickets),
  };
}

/** The version's latest campaign, if any. */
export async function latestCampaign(ctx: OperationContext, projectId: string, version: string) {
  const [campaign] = await ctx.db.select(acceptanceCampaigns, {
    where: { projectId, version },
    orderBy: [{ column: "number", direction: "desc" }],
    limit: 1,
  });
  return campaign;
}

export const readOverview = defineOperation({
  id: "acceptance.overview",
  summary:
    "What the Acceptance app shows of a project (KO-1001): the version it follows (`versionId` when that version is being built or in acceptance, else the lowest one in acceptance or construction, else the lowest signed one; null before the client signed any), its tickets and those done and whether it is built (in construction with every ticket done: the acceptance waits until then), the campaign Koklo proposed and nobody opened yet (its scenarios and trials), the version's latest campaign (R-n, state, days, test environment, repository and commit), its groups with their checks passed out of all and who plays them, the client's trials to play, played and in all, what waits for the team's decision (the blocking defects to fix, then the returns to classify, three at most, with their titles), the returns open, where the acceptance report stands, and whether the person may open the campaign and record results (acceptance.manage). The agency's: the client tries the version in her own app.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: OverviewOut,
  async run({ input, ctx }) {
    const [followed, canManage] = await Promise.all([
      followedOf(ctx, input.projectId, input.versionId),
      ctx.can("acceptance.manage"),
    ]);
    if (!followed) {
      return {
        version: null,
        tickets: { total: 0, done: 0 },
        built: false,
        proposal: null,
        campaign: null,
        groups: [],
        totals: { passed: 0, failed: 0, toPlay: 0, total: 0 },
        trials: { toDo: 0, played: 0, total: 0 },
        decide: [],
        allPlayed: false,
        client: null,
        run: null,
        returns: { open: 0, blocking: 0 },
        report: "not_ready" as const,
        canManage,
      };
    }
    const campaign = await latestCampaign(ctx, input.projectId, followed.number);
    const [facts, client] = await Promise.all([
      campaignFacts(ctx, input.projectId, followed.number, campaign?.id ?? null),
      campaign ? clientOf(ctx, input.projectId) : null,
    ]);
    const totals = totalsOf(facts.checks);
    return {
      version: { number: followed.number, state: followed.state },
      tickets: followed.tickets,
      built: followed.built,
      proposal: campaign ? null : facts.proposal,
      campaign: campaign
        ? {
            key: campaignKey(campaign.number),
            number: campaign.number,
            state: campaign.state as (typeof CAMPAIGN_STATES)[number],
            startsOn: campaign.startsOn,
            endsOn: campaign.endsOn,
            environment: { name: campaign.environmentName, url: campaign.environmentUrl },
            repository: campaign.repository,
            commit: campaign.commit,
          }
        : null,
      groups: campaign ? groupCounts(campaign.groups, facts.checks) : [],
      totals,
      trials: { toDo: facts.trialsToDo, played: facts.played, total: facts.trialsTotal },
      decide: facts.decide,
      allPlayed: campaign ? allPlayed(totals, facts.blocking) : false,
      client,
      run: facts.run,
      returns: { open: facts.openReturns, blocking: facts.blocking },
      report: reportStateOf(campaign ?? null, facts.ready),
      canManage,
    };
  },
});
