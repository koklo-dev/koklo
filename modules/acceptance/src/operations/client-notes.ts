/**
 * The release notes as the client reads them (KO-1008): once the report went to her, one sentence per group and what
 * comes next, never who wrote them. Delivery (sprint 11) shows them on her site's page.
 */
import { defineOperation, z } from "@koklo/kit";
import { acceptanceReleaseNotes } from "../db/tables.ts";
import { herCampaign } from "./client-trials.ts";

const ClientNotesOut = z.object({
  /** The version they describe (`0.1.0`); null before a campaign. */
  version: z.string().nullable(),
  /** Null until the team sent her the report the notes go with. */
  notes: z
    .object({
      lines: z.array(z.object({ title: z.string(), text: z.string() })),
      later: z.string().nullable(),
    })
    .nullable(),
});
export type ClientNotesRead = z.infer<typeof ClientNotesOut>;

export const readClientNotes = defineOperation({
  id: "acceptance.clientNotes",
  summary:
    "The release notes of the client's acceptance campaign, as she reads them (KO-1008): the version, one sentence per group (its title and sentence) and what comes next (null for nothing). Null notes until the team sends her the report they go with, and before a campaign (null version too). Never who wrote them. The client's only: the agency reads acceptance.notes.",
  permission: "acceptance.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: ClientNotesOut,
  async run({ input, ctx }) {
    const campaign = await herCampaign(ctx, input.projectId);
    if (!campaign) return { version: null, notes: null };
    if (campaign.state === "open") return { version: campaign.version, notes: null };
    const [row] = await ctx.db.unscoped().select(acceptanceReleaseNotes, {
      where: { organizationId: ctx.organizationId, campaignId: campaign.id },
      limit: 1,
    });
    if (!row) return { version: campaign.version, notes: null };
    return {
      version: campaign.version,
      notes: {
        lines: campaign.groups.flatMap((group) => {
          const line = row.lines.find((candidate) => candidate.group === group.id);
          return line ? [{ title: group.title, text: line.text }] : [];
        }),
        later: row.later ?? null,
      },
    };
  },
});
