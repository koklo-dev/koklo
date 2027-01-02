/**
 * The client's `Vos essais` (KO-1005, boards FinMarieEssaisAccueil, FinMarieEssaisGroupe, FinMarieEssai): the trials of
 * her campaign in her words, group by group, and her own answer "Ça marche". Never a scenario, a ticket, a person of the
 * team nor a commit. The campaign lives in the project's space, which her own spaces do not include: every query names
 * the organization and the project of the call (both checked by the platform before `run`), and what she writes lands
 * in the campaign's space, where the team reads it.
 */
import {
  Conflict,
  defineOperation,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { acceptanceCampaigns, acceptanceReturns, acceptanceTrials } from "../db/tables.ts";
import { campaignKey, followedVersion } from "../domain/campaign.ts";
import { trialKey } from "../domain/proposal.ts";
import {
  ANSWER_KINDS,
  answerOf,
  CLIENT_TRIAL_STATES,
  clientGroupState,
  clientTrialState,
  isPlayed,
} from "../domain/trials.ts";
import { message } from "../messages.ts";
import { TrialKey } from "./trials.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;
type Trial = RowOf<typeof acceptanceTrials>;

/** Her campaign: the latest of the version she follows (in acceptance, else being built), or none yet. */
export async function herCampaign(
  ctx: OperationContext,
  projectId: string,
): Promise<Campaign | undefined> {
  const versions = await ctx.spec.versions();
  const followed = followedVersion(
    versions.map((version) => ({ number: version.number, state: version.state ?? "framing" })),
    undefined,
  );
  if (!followed) return undefined;
  const [campaign] = await ctx.db.unscoped().select(acceptanceCampaigns, {
    where: { organizationId: ctx.organizationId, projectId, version: followed.number },
    orderBy: [{ column: "number", direction: "desc" }],
    limit: 1,
  });
  return campaign;
}

/** Her campaign's trials, in their groups' order then by number. */
export async function herTrials(ctx: OperationContext, campaign: Campaign): Promise<Trial[]> {
  return ctx.db.unscoped().select(acceptanceTrials, {
    where: { organizationId: ctx.organizationId, campaignId: campaign.id },
    orderBy: [
      { column: "position", direction: "asc" },
      { column: "number", direction: "asc" },
    ],
  });
}

/** Her latest return on each trial of the campaign, by the trial's id (KO-1006). */
async function herReturns(ctx: OperationContext, campaign: Campaign) {
  const returns = await ctx.db.unscoped().select(acceptanceReturns, {
    where: { organizationId: ctx.organizationId, campaignId: campaign.id, origin: "trial" },
    orderBy: [{ column: "createdAt", direction: "desc" }],
  });
  const latest = new Map<string, RowOf<typeof acceptanceReturns>>();
  for (const row of returns) {
    if (row.trialId && !latest.has(row.trialId)) latest.set(row.trialId, row);
  }
  return latest;
}

const TrialOut = z.object({
  /** `E-07`: how she names it to the team, and the key `acceptance.markWorks` takes. */
  key: z.string(),
  title: z.string(),
  minutes: z.number().int(),
  /** "Comment faire", four steps at most, and "Ce qui doit se passer". */
  steps: z.array(z.string()),
  expected: z.array(z.string()),
  state: z.enum(CLIENT_TRIAL_STATES),
  /**
   * Her latest return on it while it counts (KO-1006): her words, the answer she reads (the team looks at it, corrects
   * it, noted it for the next version, fixed it) and the team's note to her when it wrote one. Null once it works again.
   */
  answer: z
    .object({ words: z.string(), kind: z.enum(ANSWER_KINDS), note: z.string().nullable() })
    .nullable(),
});

export const TrialsOut = z.object({
  /** Her campaign; null before the team opened one (the coming-up screen stays). */
  campaign: z
    .object({
      /** Its last day, a calendar date (`jusqu’au 3 mars`). */
      endsOn: z.string(),
      /** The test version: its name, its address and the note she reads on it. */
      environment: z.object({ name: z.string(), url: z.string(), note: z.string() }),
      /** `open` while she may answer; once the report is sent her answers no longer change. */
      state: z.enum(["open", "sent", "signed", "refused"]),
    })
    .nullable(),
  /** Her trials played (it works, her idea or her return was sent) out of all (`7 essais faits sur 12`). */
  played: z.number().int(),
  total: z.number().int(),
  /** The groups that hold trials, in the signed version's order, each with its trials played and its state. */
  groups: z.array(
    z.object({
      /** The group's folder, to name it in a page's address. */
      id: z.string(),
      title: z.string(),
      description: z.string(),
      played: z.number().int(),
      total: z.number().int(),
      state: z.enum(["done", "returned", "to_do"]),
      trials: z.array(TrialOut),
    }),
  ),
  /** She may answer now (`acceptance.clientTry`, the campaign still open): a viewer of her company only reads. */
  canTry: z.boolean(),
  /** The agency's name, who reads her returns (`L’équipe d’Atelier Lumière reçoit votre message`); empty if unknown. */
  agency: z.string(),
});
export type TrialsRead = z.infer<typeof TrialsOut>;

const NOTHING = { campaign: null, played: 0, total: 0, groups: [], agency: "" };

export const readTrials = defineOperation({
  id: "acceptance.trials",
  summary:
    "What the client reads of her acceptance campaign in Vos essais (KO-1005): its last day, the test version (name, address and the note she reads on it) and its state, her trials played out of all, and the groups holding trials in the signed version's order (folder, title, description, trials played, state: done, returned or to do), each with its trials (key E-07, title, minutes, steps, what should happen, state: to do, works, idea sent when her return went to the next version, returned, to replay; and her latest return's words with the answer she reads: looking, fixing, next_version or fixed, and the team's note to her), whether she may answer now (acceptance.markWorks, acceptance.sendReturn), and the agency's name. Null campaign before the team opened one. Never a scenario, a ticket, a person of the team nor a commit. The client's only: the agency reads the Acceptance app.",
  permission: "acceptance.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: TrialsOut,
  async run({ input, ctx }) {
    const [campaign, canAnswer] = await Promise.all([
      herCampaign(ctx, input.projectId),
      ctx.can("acceptance.clientTry"),
    ]);
    if (!campaign) return { ...NOTHING, canTry: false };
    const [trials, returns, agency] = await Promise.all([
      herTrials(ctx, campaign),
      herReturns(ctx, campaign),
      ctx.people.organizationName(),
    ]);
    const shown = trials.map((trial) => {
      const latest = returns.get(trial.id);
      const fact = latest ? { class: latest.class, closed: latest.closedAt != null } : null;
      const state = clientTrialState(trial.state, fact);
      return {
        group: trial.groupId,
        trial: {
          key: trialKey(trial.number),
          title: trial.title,
          minutes: trial.minutes,
          steps: [...trial.steps],
          expected: [...trial.expected],
          state,
          answer:
            latest && fact && state !== "works" && state !== "to_do"
              ? {
                  words: latest.words,
                  kind: answerOf(trial.state, fact),
                  note: latest.clientNote ?? null,
                }
              : null,
        },
      };
    });
    const groups = campaign.groups.flatMap((group) => {
      const own = shown.filter((item) => item.group === group.id).map((item) => item.trial);
      if (own.length === 0) return [];
      const states = own.map((trial) => trial.state);
      return [
        {
          id: group.id,
          title: group.title,
          description: group.description,
          played: states.filter(isPlayed).length,
          total: own.length,
          state: clientGroupState(states),
          trials: own,
        },
      ];
    });
    return {
      campaign: {
        endsOn: campaign.endsOn,
        environment: {
          name: campaign.environmentName,
          url: campaign.environmentUrl,
          note: campaign.environmentNote,
        },
        state: campaign.state as "open" | "sent" | "signed" | "refused",
      },
      played: groups.reduce((sum, group) => sum + group.played, 0),
      total: groups.reduce((sum, group) => sum + group.total, 0),
      groups,
      canTry: canAnswer && campaign.state === "open",
      agency,
    };
  },
});

/**
 * Her campaign, still open, and one of its trials by its key: refused before a campaign is open
 * (`acceptance.error.noTrials`), once the report was sent (`acceptance.error.trialsClosed`), and for a trial it does not hold
 * (`acceptance.error.noTrial`).
 */
export async function herOpenTrial(ctx: OperationContext, projectId: string, number: number) {
  const campaign = await herCampaign(ctx, projectId);
  if (!campaign) {
    throw new NotFound({
      key: "acceptance.error.noTrials",
      message: "No acceptance campaign is open for this project.",
    });
  }
  const key = campaignKey(campaign.number);
  if (campaign.state !== "open") {
    throw new Conflict({
      key: "acceptance.error.trialsClosed",
      message: `The report of ${key} was sent: the answers no longer change.`,
    });
  }
  const [trial] = await ctx.db.unscoped().select(acceptanceTrials, {
    where: { organizationId: ctx.organizationId, campaignId: campaign.id, number },
    limit: 1,
  });
  if (!trial) {
    throw new NotFound({
      key: "acceptance.error.noTrial",
      params: { key: trialKey(number) },
      message: `No trial ${trialKey(number)} in this campaign.`,
    });
  }
  return { campaign, trial };
}

export const markWorks = defineOperation({
  id: "acceptance.markWorks",
  summary:
    'Records the client\'s own answer "Ça marche" on one of her trials (KO-1005; `trial` is its key, such as E-07), on the commit the campaign tries, so the team counts one more check passed; she may change it to "Ça ne marche pas" (acceptance.sendReturn) until the report is sent. Her answer only: no agent gives it, not even hers (kit.error.humanOnly). Refused before a campaign is open (acceptance.error.noTrials), once the report was sent (acceptance.error.trialsClosed), and for a trial the campaign does not hold (acceptance.error.noTrial). The client\'s only.',
  permission: "acceptance.clientTry",
  effect: "write",
  humanOnly: true,
  input: z.object({ projectId: z.uuid(), trial: TrialKey }),
  output: z.object({ trial: z.string(), state: z.literal("works"), at: z.string() }),
  async run({ input, ctx }) {
    const { campaign, trial } = await herOpenTrial(ctx, input.projectId, input.trial);
    const at = new Date();
    await ctx.db
      .unscoped()
      .update(
        acceptanceTrials,
        { organizationId: ctx.organizationId, id: trial.id },
        { state: "works", playedAt: at, playedCommit: campaign.commit },
      );
    await ctx.emit("acceptance.changed", {});
    return { trial: trialKey(trial.number), state: "works" as const, at: at.toISOString() };
  },
  log: ({ output }) => message("acceptance.log.works", { trial: output.trial }),
});
