/**
 * "Ça ne marche pas" (KO-1006, boards FinMarieEssaiRetour, FinMarieEssaiReponse): the client's return on one of her
 * trials, in her words, with a capture if she joins one. It lands in the campaign's space, where the team reads it.
 */
import { defineOperation, Invalid, z } from "@koklo/kit";
import { acceptanceAttachments, acceptanceReturns, acceptanceTrials } from "../db/tables.ts";
import { trialKey } from "../domain/proposal.ts";
import {
  CAPTURE_CHARS_MAX,
  CAPTURE_MAX_BYTES,
  CAPTURE_TYPES,
  captureProblem,
  WORDS_MAX,
} from "../domain/returns.ts";
import { message } from "../messages.ts";
import { herOpenTrial } from "./client-trials.ts";
import { TrialKey } from "./trials.ts";

/** `2 Mo`: the capture's limit as the refusal says it. */
const LIMIT = `${CAPTURE_MAX_BYTES / (1024 * 1024)}`;

export const CaptureIn = z.object({
  type: z.enum(CAPTURE_TYPES),
  /** The image's bytes in base64. */
  data: z.string().min(1).max(CAPTURE_CHARS_MAX),
});

export const sendReturn = defineOperation({
  id: "acceptance.sendReturn",
  summary: `Sends the client's own return "Ça ne marche pas" on one of her trials (KO-1006; \`trial\` is its key, such as E-07): what she saw in her words (${WORDS_MAX} characters at most) and optionally a capture (PNG or JPEG in base64, ${LIMIT} MB at most). The return waits to be classified by the team, the trial reads "Retour envoyé", and the team is told in its bell: it cannot be taken back. Her answer only: no agent sends it, not even hers (kit.error.humanOnly). Refused before a campaign is open (acceptance.error.noTrials), once the report was sent (acceptance.error.trialsClosed), for a trial the campaign does not hold (acceptance.error.noTrial), empty words (acceptance.error.wordsEmpty), and a capture too large (acceptance.error.captureTooLarge) or that is not the image it says (acceptance.error.captureNotImage). The client's only.`,
  permission: "acceptance.clientTry",
  effect: "irreversible",
  humanOnly: true,
  input: z.object({
    projectId: z.uuid(),
    trial: TrialKey,
    words: z.string().trim().max(WORDS_MAX),
    capture: CaptureIn.optional(),
  }),
  output: z.object({
    trial: z.string(),
    state: z.literal("returned"),
    at: z.string(),
    notified: z.number().int(),
  }),
  async run({ input, ctx }) {
    if (input.words === "") {
      throw new Invalid({ key: "acceptance.error.wordsEmpty", message: "Say what you saw." });
    }
    if (input.capture) {
      const problem = captureProblem(input.capture);
      if (problem === "tooLarge") {
        throw new Invalid({
          key: "acceptance.error.captureTooLarge",
          params: { limit: LIMIT },
          message: `The capture is larger than ${LIMIT} MB.`,
        });
      }
      if (problem === "notImage") {
        throw new Invalid({
          key: "acceptance.error.captureNotImage",
          message: "The capture must be a PNG or JPEG image.",
        });
      }
    }
    const { campaign, trial } = await herOpenTrial(ctx, input.projectId, input.trial);
    const key = trialKey(trial.number);
    const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const db = ctx.db.unscoped();
    // She writes in the campaign's space, where the team reads its returns.
    const scope = { organizationId: ctx.organizationId, spaceId: campaign.spaceId };
    const at = new Date();
    const row = await db.insert(acceptanceReturns, {
      ...scope,
      projectId: campaign.projectId,
      campaignId: campaign.id,
      title: trial.title,
      words: input.words,
      foundBy: userId,
      origin: "trial",
      trialId: trial.id,
      groupId: trial.groupId,
      featureIds: [...trial.featureIds],
    });
    if (input.capture) {
      await db.insert(acceptanceAttachments, {
        ...scope,
        projectId: campaign.projectId,
        returnId: row.id,
        type: input.capture.type,
        data: input.capture.data.replace(/\s+/g, ""),
      });
    }
    await db.update(
      acceptanceTrials,
      { organizationId: ctx.organizationId, id: trial.id },
      { state: "returned", playedAt: at, playedCommit: campaign.commit },
    );
    const names = userId ? await ctx.people.names([userId]) : new Map<string, string>();
    const client = (userId ? names.get(userId) : undefined)?.trim().split(/\s+/)[0] ?? "";
    const notified = await ctx.people.notify({
      to: { holding: "acceptance.read" },
      app: "acceptance",
      path: `/trial/${key}`,
      message: message("acceptance.notice.returned", {
        client,
        named: client === "" ? "no" : "yes",
        trial: key,
      }),
      detail: message("acceptance.notice.returnedDetail", { title: trial.title }),
    });
    await ctx.emit("acceptance.changed", {});
    return { trial: key, state: "returned" as const, at: at.toISOString(), notified };
  },
  log: ({ output }) => message("acceptance.log.returned", { trial: output.trial }),
});
