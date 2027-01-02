import { definePrivacy } from "@koklo/kit";
import {
  acceptanceAttachments,
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceReleaseNotes,
  acceptanceReports,
  acceptanceReturns,
  acceptanceRuns,
  acceptanceScenarios,
  acceptanceTrials,
} from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the campaigns she opened, the proposals she asked Koklo for, the
 * scenarios whose result she recorded, the runs her token reported and the returns she found (KO-1003), with the
 * captures she joined to them (KO-1006), the returns she classified (KO-1007) and the release notes she edited
 * (KO-1008), the acceptance reports she sent (KO-1009), and those she signed (KO-1010). All are the project's work: exported with her, kept without her name when she is erased. The trials are the client's tasks, tied to no person.
 */
export const privacy = definePrivacy({
  async exportPerson({ person, ctx }) {
    const [opened, asked, recorded, reported, found, classified, edited, sent, signed] =
      await Promise.all([
        ctx.db.select(acceptanceCampaigns, { where: { openedBy: person.userId } }),
        ctx.db.select(acceptanceProposals, { where: { createdBy: person.userId } }),
        ctx.db.select(acceptanceScenarios, { where: { recordedBy: person.userId } }),
        ctx.db.select(acceptanceRuns, { where: { reportedBy: person.userId } }),
        ctx.db.select(acceptanceReturns, { where: { foundBy: person.userId } }),
        ctx.db.select(acceptanceReturns, { where: { classifiedBy: person.userId } }),
        ctx.db.select(acceptanceReleaseNotes, { where: { editedBy: person.userId } }),
        ctx.db.select(acceptanceReports, { where: { sentBy: person.userId } }),
        ctx.db.select(acceptanceReports, { where: { signedBy: person.userId } }),
      ]);
    const captures =
      found.length > 0
        ? await ctx.db.select(acceptanceAttachments, {
            where: { returnId: found.map((row) => row.id) },
          })
        : [];
    return {
      ...(opened.length > 0 ? { acceptanceCampaigns: opened } : {}),
      ...(asked.length > 0 ? { acceptanceProposals: asked } : {}),
      ...(recorded.length > 0 ? { acceptanceScenarios: recorded } : {}),
      ...(reported.length > 0 ? { acceptanceRuns: reported } : {}),
      ...(found.length > 0 ? { acceptanceReturns: found } : {}),
      ...(classified.length > 0 ? { acceptanceReturnsClassified: classified } : {}),
      ...(captures.length > 0 ? { acceptanceAttachments: captures } : {}),
      ...(edited.length > 0 ? { acceptanceReleaseNotes: edited } : {}),
      ...(sent.length > 0 ? { acceptanceReports: sent } : {}),
      ...(signed.length > 0 ? { acceptanceReportsSigned: signed } : {}),
    };
  },
  async erasePerson({ person, ctx }) {
    await ctx.db.update(acceptanceCampaigns, { openedBy: person.userId }, { openedBy: null });
    await ctx.db.update(acceptanceProposals, { createdBy: person.userId }, { createdBy: null });
    await ctx.db.update(acceptanceScenarios, { recordedBy: person.userId }, { recordedBy: null });
    await ctx.db.update(acceptanceRuns, { reportedBy: person.userId }, { reportedBy: null });
    await ctx.db.update(acceptanceReturns, { foundBy: person.userId }, { foundBy: null });
    await ctx.db.update(acceptanceReturns, { classifiedBy: person.userId }, { classifiedBy: null });
    await ctx.db.update(acceptanceReleaseNotes, { editedBy: person.userId }, { editedBy: null });
    await ctx.db.update(acceptanceReports, { sentBy: person.userId }, { sentBy: null });
    // Her decision stays the project's record, without her name; she no longer gets the signed report's copy.
    await ctx.db.update(acceptanceReports, { signedBy: person.userId }, { signedBy: null });
    for (const report of await ctx.db.select(acceptanceReports)) {
      const copyTo = report.copyTo ?? [];
      if (!copyTo.includes(person.userId)) continue;
      await ctx.db.update(
        acceptanceReports,
        { id: report.id },
        { copyTo: copyTo.filter((id) => id !== person.userId) },
      );
    }
  },
  async exportOrganization({ ctx }) {
    const [campaigns, proposals, scenarios, trials, runs, returns, attachments, notes, reports] =
      await Promise.all([
        ctx.db.select(acceptanceCampaigns),
        ctx.db.select(acceptanceProposals),
        ctx.db.select(acceptanceScenarios),
        ctx.db.select(acceptanceTrials),
        ctx.db.select(acceptanceRuns),
        ctx.db.select(acceptanceReturns),
        ctx.db.select(acceptanceAttachments),
        ctx.db.select(acceptanceReleaseNotes),
        ctx.db.select(acceptanceReports),
      ]);
    return {
      ...(campaigns.length > 0 ? { acceptanceCampaigns: campaigns } : {}),
      ...(proposals.length > 0 ? { acceptanceProposals: proposals } : {}),
      ...(scenarios.length > 0 ? { acceptanceScenarios: scenarios } : {}),
      ...(trials.length > 0 ? { acceptanceTrials: trials } : {}),
      ...(runs.length > 0 ? { acceptanceRuns: runs } : {}),
      ...(returns.length > 0 ? { acceptanceReturns: returns } : {}),
      ...(attachments.length > 0 ? { acceptanceAttachments: attachments } : {}),
      ...(notes.length > 0 ? { acceptanceReleaseNotes: notes } : {}),
      ...(reports.length > 0 ? { acceptanceReports: reports } : {}),
    };
  },
});
