import { defineOperation, NotFound, type OperationContext, type RowOf, z } from "@koklo/kit";
import {
  type acceptanceCampaigns,
  acceptanceReturns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../db/tables.ts";
import { CAMPAIGN_STATES, campaignKey, featureCounts } from "../domain/campaign.ts";
import { trialKey } from "../domain/proposal.ts";
import { clientOf } from "./client.ts";
import { VersionNumber } from "./overview.ts";
import { campaignOf } from "./shared.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;

/** The campaign as a page's heading names it. */
export const CampaignOut = z.object({
  key: z.string(),
  version: z.string(),
  state: z.enum(CAMPAIGN_STATES),
  commit: z.string(),
});

export const campaignOut = (campaign: Campaign) => ({
  key: campaignKey(campaign.number),
  version: campaign.version,
  state: campaign.state as (typeof CAMPAIGN_STATES)[number],
  commit: campaign.commit,
});

/** A group of the campaign by its id, refused when the campaign holds none (`acceptance.error.noGroup`). */
function groupOf(campaign: Campaign, id: string) {
  const group = campaign.groups.find((candidate) => candidate.id === id);
  if (!group) {
    throw new NotFound({
      key: "acceptance.error.noGroup",
      params: { group: id, key: campaignKey(campaign.number) },
      message: `${campaignKey(campaign.number)} holds no group ${id}.`,
    });
  }
  return group;
}

const TRIAL_STATES = ["to_do", "works", "returned", "to_replay"] as const;

const GroupOut = z.object({
  campaign: CampaignOut,
  group: z.object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    passed: z.number().int(),
    total: z.number().int(),
  }),
  /** Its features in the signed version's order, each with its scenarios passed, failed, left and who plays them. */
  features: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      scenarios: z.number().int(),
      passed: z.number().int(),
      failed: z.number().int(),
      toPlay: z.number().int(),
      playedBy: z.array(z.enum(["ci", "team"])),
    }),
  ),
  /** The client's trials of the group, in order, with their state and the defect's ticket once one is made (KO-1007). */
  trials: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      state: z.enum(TRIAL_STATES),
      ticket: z.string().nullable(),
    }),
  ),
  client: z.string().nullable(),
});
export type GroupRead = z.infer<typeof GroupOut>;

export const readGroup = defineOperation({
  id: "acceptance.group",
  summary:
    "One group (journey) of the acceptance campaign of the version the app follows (KO-1004; `group` is its id, as `acceptance.overview` lists them): its title and description, its checks passed out of all, its features in the signed version's order with their scenarios passed, failed and left to play and who plays them (the CI or the team), and the client's trials of the group with their state (to do, works, returned, to replay). Refused before a campaign is open (acceptance.error.noCampaign) and for a group the campaign does not hold (acceptance.error.noGroup). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    group: z.string().trim().min(1).max(120),
  }),
  output: GroupOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const group = groupOf(campaign, input.group);
    const [scenarios, trials, client, returns] = await Promise.all([
      ctx.db.select(acceptanceScenarios, {
        where: { campaignId: campaign.id, groupId: group.id },
        orderBy: [
          { column: "featureId", direction: "asc" },
          { column: "criterion", direction: "asc" },
        ],
      }),
      ctx.db.select(acceptanceTrials, {
        where: { campaignId: campaign.id, groupId: group.id },
        orderBy: [{ column: "number", direction: "asc" }],
      }),
      clientOf(ctx, input.projectId),
      ctx.db.select(acceptanceReturns, {
        where: { campaignId: campaign.id, groupId: group.id },
        orderBy: [{ column: "createdAt", direction: "asc" }],
      }),
    ]);
    // A trial's defect's ticket (KO-1007): its latest return's, once classified as a defect.
    const ticketOf = new Map(
      returns.flatMap((row) => (row.trialId ? [[row.trialId, row.ticket ?? null] as const] : [])),
    );
    const passed =
      scenarios.filter((scenario) => scenario.result === "passed").length +
      trials.filter((trial) => trial.state === "works").length;
    return {
      campaign: campaignOut(campaign),
      group: {
        id: group.id,
        title: group.title,
        description: group.description,
        passed,
        total: scenarios.length + trials.length,
      },
      features: featureCounts(group.features ?? [], scenarios),
      trials: trials.map((trial) => ({
        key: trialKey(trial.number),
        title: trial.title,
        state: trial.state as (typeof TRIAL_STATES)[number],
        ticket: ticketOf.get(trial.id) ?? null,
      })),
      client,
    };
  },
});

const FeatureOut = z.object({
  campaign: CampaignOut,
  group: z.object({ id: z.string(), title: z.string() }),
  feature: z.object({ id: z.string(), title: z.string() }),
  /** Its scenarios, one per criterion in order, with the criterion's text as signed. */
  scenarios: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      playedBy: z.enum(["ci", "team"]),
      result: z.enum(["to_play", "passed", "failed"]),
      note: z.string().nullable(),
      /** An open return of the scenario (`À classer` until a person classifies it). */
      returned: z.boolean(),
    }),
  ),
  /** When the CI last played its scenarios, and on which commit; null before any run carried one. */
  played: z.object({ at: z.string(), commit: z.string() }).nullable(),
  /** Whether the person may record the team's results now: acceptance.manage and the campaign still open. */
  canRecord: z.boolean(),
});
export type FeatureRead = z.infer<typeof FeatureOut>;

/** `F-016`, `f-16` or `016` → `F-016` as the spec numbers it (three digits at least). */
export const featureIdFrom = (typed: string): string => {
  const digits = typed.trim().replace(/^F-/i, "");
  return `F-${digits.padStart(3, "0")}`;
};

/** The CI's last play of a feature's scenarios: the latest recorded instant among those it played. */
function playedOf(scenarios: readonly RowOf<typeof acceptanceScenarios>[]) {
  let latest: { at: Date; commit: string } | null = null;
  for (const scenario of scenarios) {
    if (scenario.playedBy !== "ci" || !scenario.recordedAt || !scenario.commit) continue;
    if (!latest || scenario.recordedAt > latest.at) {
      latest = { at: scenario.recordedAt, commit: scenario.commit };
    }
  }
  return latest ? { at: latest.at.toISOString(), commit: latest.commit } : null;
}

async function featureRows(ctx: OperationContext, campaign: Campaign, featureId: string) {
  const [scenarios, open] = await Promise.all([
    ctx.db.select(acceptanceScenarios, {
      where: { campaignId: campaign.id, featureId },
      orderBy: [{ column: "criterion", direction: "asc" }],
    }),
    ctx.db.select(acceptanceReturns, { where: { campaignId: campaign.id, closedAt: null } }),
  ]);
  return { scenarios, returned: new Set(open.map((row) => row.scenarioId)) };
}

export const readFeature = defineOperation({
  id: "acceptance.feature",
  summary:
    "One feature's scenarios in the acceptance campaign of the version the app follows (KO-1004; `feature` is its id, such as F-016): one per acceptance criterion, in order, each with its number (TS-016-1), the criterion's text as signed, who plays it (the CI when a test carries its tag, else the team), its result (to play, passed, failed), the team's note and whether a return is open for it; when the CI last played them and on which commit; and whether the person may record the team's results (acceptance.recordResult). Refused before a campaign is open (acceptance.error.noCampaign) and for a feature the campaign does not try (acceptance.error.noFeature). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    feature: z
      .string()
      .trim()
      .regex(/^(?:F-)?\d{1,6}$/i)
      .transform(featureIdFrom),
  }),
  output: FeatureOut,
  async run({ input, ctx }) {
    const [campaign, canManage] = await Promise.all([
      campaignOf(ctx, input.projectId, input.versionId),
      ctx.can("acceptance.manage"),
    ]);
    const { scenarios, returned } = await featureRows(ctx, campaign, input.feature);
    const first = scenarios[0];
    if (!first) {
      throw new NotFound({
        key: "acceptance.error.noFeature",
        params: { feature: input.feature, key: campaignKey(campaign.number) },
        message: `${campaignKey(campaign.number)} does not try ${input.feature}.`,
      });
    }
    const group = campaign.groups.find((candidate) => candidate.id === first.groupId);
    const title =
      group?.features?.find((feature) => feature.id === input.feature)?.title ?? input.feature;
    return {
      campaign: campaignOut(campaign),
      group: { id: first.groupId, title: group?.title ?? first.groupId },
      feature: { id: input.feature, title },
      scenarios: scenarios.map((scenario) => ({
        id: scenario.scenarioId,
        text: scenario.text,
        playedBy: scenario.playedBy === "team" ? ("team" as const) : ("ci" as const),
        result: scenario.result as "to_play" | "passed" | "failed",
        note: scenario.note ?? null,
        returned: returned.has(scenario.scenarioId),
      })),
      played: playedOf(scenarios),
      canRecord: canManage && campaign.state === "open",
    };
  },
});
