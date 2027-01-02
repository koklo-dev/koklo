/**
 * The team's view of one trial of the client (KO-1006, board FinRecetteAnomalie): what she was asked, what she answered,
 * her words and her capture, and the return's class.
 */
import { defineOperation, NotFound, z } from "@koklo/kit";
import {
  acceptanceAttachments,
  acceptanceReturns,
  acceptanceTrials,
  RETURN_CLASSES,
  TRIAL_STATES,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { trialKey } from "../domain/proposal.ts";
import { CAPTURE_TYPES, initialsOf } from "../domain/returns.ts";
import { clientOf } from "./client.ts";
import { VersionNumber } from "./overview.ts";
import { CampaignOut, campaignOut } from "./pages.ts";
import { ReturnOutParts, returnDetail } from "./returns-list.ts";
import { campaignOf } from "./shared.ts";
import { TrialKey } from "./trials.ts";

const ClassificationOut = ReturnOutParts;

const TrialOut = z.object({
  campaign: CampaignOut,
  group: z.object({ id: z.string(), title: z.string() }),
  trial: z.object({
    key: z.string(),
    title: z.string(),
    minutes: z.number().int(),
    steps: z.array(z.string()),
    expected: z.array(z.string()),
    state: z.enum(TRIAL_STATES),
    /** When the client played it last; null while it is to do. */
    playedAt: z.string().nullable(),
  }),
  /** The client's first name (`Marie`) once known to the reader. */
  client: z.string().nullable(),
  /** Her latest return on the trial: her words, who wrote them, its class, and her capture (asked with `capture`). */
  return: z
    .object({
      words: z.string(),
      at: z.string(),
      by: z.object({ name: z.string(), initials: z.string() }).nullable(),
      class: z.enum(RETURN_CLASSES),
      closed: z.boolean(),
      /** The team's note to her, written when it classifies (KO-1007); null until then. */
      note: z.string().nullable(),
      /** Whether she joined a capture, and the capture itself when `capture` was asked. */
      hasCapture: z.boolean(),
      capture: z.object({ type: z.enum(CAPTURE_TYPES), data: z.string() }).nullable(),
    })
    .nullable(),
  /**
   * Her latest return as the team classifies it (KO-1007): its id, class and what follows (Koklo's proposal, the
   * defect's ticket, where the change went), Koklo's reason, the version a change would go into, whether the person
   * may classify it; null while she sent none.
   */
  classification: ClassificationOut.nullable(),
});
export type TrialRead = z.infer<typeof TrialOut>;

export const readTrial = defineOperation({
  id: "acceptance.trial",
  summary:
    "One trial of the client in the acceptance campaign of the version the app follows, as the team reads it (KO-1006; `trial` is its key, such as E-07): its group, title, minutes, steps and what should happen, its state (to do, works, returned, to replay) and when she played it, and her latest return on it (her words, who wrote them, when, its class: to classify, blocking, minor or change, and whether it closed), with her capture when `capture` is true (a PNG or JPEG in base64, up to 2 MB: ask for it only to show it). Refused before a campaign is open (acceptance.error.noCampaign) and for a trial it does not hold (acceptance.error.noTrial). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    trial: TrialKey,
    capture: z.boolean().optional(),
  }),
  output: TrialOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const [trial] = await ctx.db.select(acceptanceTrials, {
      where: { campaignId: campaign.id, number: input.trial },
      limit: 1,
    });
    if (!trial) {
      throw new NotFound({
        key: "acceptance.error.noTrial",
        params: { key: trialKey(input.trial) },
        message: `No trial ${trialKey(input.trial)} in ${campaignKey(campaign.number)}.`,
      });
    }
    const [latest] = await ctx.db.select(acceptanceReturns, {
      where: { campaignId: campaign.id, trialId: trial.id },
      orderBy: [{ column: "createdAt", direction: "desc" }],
      limit: 1,
    });
    const [attachment] = latest
      ? await ctx.db.select(acceptanceAttachments, { where: { returnId: latest.id }, limit: 1 })
      : [];
    const [names, client, classification] = await Promise.all([
      latest?.foundBy ? ctx.people.names([latest.foundBy]) : new Map<string, string>(),
      clientOf(ctx, input.projectId),
      latest ? returnDetail(ctx, campaign, latest) : null,
    ]);
    const name = latest?.foundBy ? names.get(latest.foundBy) : undefined;
    const group = campaign.groups.find((candidate) => candidate.id === trial.groupId);
    return {
      campaign: campaignOut(campaign),
      group: { id: trial.groupId, title: group?.title ?? trial.groupId },
      trial: {
        key: trialKey(trial.number),
        title: trial.title,
        minutes: trial.minutes,
        steps: [...trial.steps],
        expected: [...trial.expected],
        state: trial.state as (typeof TRIAL_STATES)[number],
        playedAt: trial.playedAt?.toISOString() ?? null,
      },
      client: name?.trim().split(/\s+/)[0] ?? client,
      return: latest
        ? {
            words: latest.words,
            at: latest.createdAt.toISOString(),
            by: name ? { name, initials: initialsOf(name) } : null,
            class: latest.class as (typeof RETURN_CLASSES)[number],
            closed: latest.closedAt != null,
            note: latest.clientNote ?? null,
            hasCapture: attachment !== undefined,
            capture:
              attachment && input.capture
                ? { type: attachment.type as (typeof CAPTURE_TYPES)[number], data: attachment.data }
                : null,
          }
        : null,
      classification,
    };
  },
});
