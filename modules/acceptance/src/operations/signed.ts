import { defineOperation, z } from "@koklo/kit";
import { acceptanceReports } from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { latestCampaign, VersionNumber } from "./overview.ts";

/**
 * The acceptance report the client signed for a version (sprint 11, the first step of a go-live): the campaign, the
 * commit her signature is tied to, her decision (without reserve, or with reserves) and when; null while she has not
 * accepted it. Delivery reads it; the Acceptance keeps the report.
 */
export const readSigned = defineOperation({
  id: "acceptance.signed",
  summary:
    "The acceptance report the client accepted for a version (sprint 11): the campaign (R-1), the commit her signature is tied to, her decision (accepted, or reserves) and when she signed, with her name when the reader may see it; null while she has not accepted one (not sent yet, waiting for her, declined or withdrawn). `version` names it, such as 0.1.0. The agency's: the Delivery app reads it for the first step of the go-live.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: z.object({
    signed: z
      .object({
        campaign: z.string(),
        commit: z.string(),
        decision: z.enum(["accepted", "reserves"]),
        at: z.string(),
        signer: z.string().nullable(),
      })
      .nullable(),
  }),
  async run({ input, ctx }) {
    const campaign = await latestCampaign(ctx, input.projectId, input.version);
    if (!campaign || campaign.state !== "signed") return { signed: null };
    const reports = await ctx.db.select(acceptanceReports, {
      where: { campaignId: campaign.id, withdrawnAt: null },
      orderBy: [{ column: "sentAt", direction: "desc" }],
    });
    const report = reports.find(
      (row) => (row.decision === "accepted" || row.decision === "reserves") && row.signedAt,
    );
    if (!report?.signedAt) return { signed: null };
    const names = report.signedBy
      ? await ctx.people.names([report.signedBy])
      : new Map<string, string>();
    return {
      signed: {
        campaign: campaignKey(campaign.number),
        commit: report.commit,
        decision: report.decision as "accepted" | "reserves",
        at: report.signedAt.toISOString(),
        signer: report.signedBy ? (names.get(report.signedBy) ?? null) : null,
      },
    };
  },
});
