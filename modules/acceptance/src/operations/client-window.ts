/**
 * What her desktop and her `Avancement` read of the acceptance (KO-1012, board FinMarieEssais): the campaign's days,
 * her trials played out of all and about how long each takes, the note on the test version, and whether the report waits
 * for her signature or she signed it. A small read of her own campaign, in the project's space like her trials.
 */
import { defineOperation, z } from "@koklo/kit";
import { isTrialPlayed } from "../domain/report.ts";
import { herCampaign, herTrials } from "./client-trials.ts";

export const ClientWindowOut = z.object({
  /** Her campaign; null before the team opened one. */
  campaign: z
    .object({
      /** Its first and last days, calendar dates (`du 25 févr. au 3 mars`). */
      startsOn: z.string(),
      endsOn: z.string(),
      /** `open` while she plays, `sent` once the report waits for her signature, `signed` once she signed it. */
      state: z.enum(["open", "sent", "signed", "refused"]),
      /** Her trials played out of all (`7 essais sur 12`). */
      played: z.number().int(),
      total: z.number().int(),
      /** About how long a trial takes, in minutes (`3 minutes chacun environ`); 0 without trials. */
      minutes: z.number().int(),
      /** The note she reads on the test version (`Avec de fausses données, remise à zéro chaque nuit.`). */
      note: z.string(),
    })
    .nullable(),
});
export type ClientWindowRead = z.infer<typeof ClientWindowOut>;

export const readClientWindow = defineOperation({
  id: "acceptance.clientWindow",
  summary:
    "What the client's desktop and her Avancement read of her acceptance campaign (KO-1012): its first and last days, its state (open while she plays, sent once the report waits for her signature, signed), her trials played out of all, about how many minutes a trial takes, and the note she reads on the test version. Null campaign before the team opened one. Never a scenario, a ticket nor a commit. The client's only.",
  permission: "acceptance.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: ClientWindowOut,
  async run({ input, ctx }) {
    const campaign = await herCampaign(ctx, input.projectId);
    if (!campaign) return { campaign: null };
    const trials = await herTrials(ctx, campaign);
    const minutes =
      trials.length === 0
        ? 0
        : Math.round(trials.reduce((sum, trial) => sum + trial.minutes, 0) / trials.length);
    return {
      campaign: {
        startsOn: campaign.startsOn,
        endsOn: campaign.endsOn,
        state: campaign.state as "open" | "sent" | "signed" | "refused",
        played: trials.filter((trial) => isTrialPlayed(trial.state)).length,
        total: trials.length,
        minutes,
        note: campaign.environmentNote,
      },
    };
  },
});
