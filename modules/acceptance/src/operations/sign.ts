/**
 * The client's signature of the acceptance report (KO-1010, boards FinMarieEssaisFaits, FinMariePVSigner,
 * FinMariePVSigne): what she reads before signing, and her decision. Only she signs (`acceptance.sign`, a client
 * permission no agency role holds) and only as a person (`humanOnly`): no agent says yes for her. Like her trials, the
 * campaign lives in the project's space: every query names the organization of the call.
 */
import {
  Conflict,
  defineOperation,
  Invalid,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import {
  acceptanceCampaigns,
  acceptanceReports,
  acceptanceReturns,
  REPORT_DECISIONS,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { type ReportContent, reservesOf, SIGN_WORDS_MAX, titleOf } from "../domain/report.ts";
import { message } from "../messages.ts";
import { herCampaign } from "./client-trials.ts";
import { ContentOut } from "./report.ts";
import { queueVersionCheck } from "./version-check.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;
type Report = RowOf<typeof acceptanceReports>;

const Decision = z.enum(REPORT_DECISIONS);

/** The report of her campaign as it stands: the one sent to her, or the one she signed; none once withdrawn. */
async function herReport(ctx: OperationContext, campaign: Campaign): Promise<Report | undefined> {
  const [row] = await ctx.db.unscoped().select(acceptanceReports, {
    where: {
      organizationId: ctx.organizationId,
      campaignId: campaign.id,
      number: campaign.number,
      withdrawnAt: null,
    },
    orderBy: [{ column: "sentAt", direction: "desc" }],
    limit: 1,
  });
  return row;
}

const SignatureOut = z.object({
  decision: Decision,
  words: z.string(),
  at: z.string(),
});

export const readClientReport = defineOperation({
  id: "acceptance.clientReport",
  summary:
    "The acceptance report the client is asked to sign (KO-1010; Signer le procès-verbal), in her words: the version, her trials played and their days, what was fixed, what comes next, where the site goes live, its fingerprint (to sign exactly what she read) and, once she signed, her decision (accepted, reserves or refused), her words and when. Null before the team sends it, once it was withdrawn, and after she declined it (the campaign then goes on). Also whether she may sign (acceptance.sign). Never a scenario, a ticket nor a commit. The client's.",
  permission: "acceptance.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    report: z
      .object({
        campaign: z.string(),
        content: ContentOut.omit({ commit: true }),
        fingerprint: z.string(),
        sentAt: z.string(),
        signature: SignatureOut.nullable(),
      })
      .nullable(),
    canSign: z.boolean(),
  }),
  async run({ input, ctx }) {
    const [campaign, canSign] = await Promise.all([
      herCampaign(ctx, input.projectId),
      ctx.can("acceptance.sign"),
    ]);
    const report = campaign ? await herReport(ctx, campaign) : undefined;
    if (!campaign || !report) return { report: null, canSign: false };
    const { commit: _commit, ...content } = report.content as ReportContent;
    const signature =
      report.decision && report.signedAt
        ? {
            decision: report.decision as (typeof REPORT_DECISIONS)[number],
            words: report.words ?? "",
            at: report.signedAt.toISOString(),
          }
        : null;
    return {
      report: {
        campaign: campaignKey(campaign.number),
        content: content as z.input<typeof ContentOut>,
        fingerprint: report.fingerprint,
        sentAt: report.sentAt.toISOString(),
        signature,
      },
      canSign: canSign && campaign.state === "sent" && !signature,
    };
  },
});

/** Her reserves, or her refusal, as returns of the campaign: from the report's review, found by her. */
async function herReturns(
  ctx: OperationContext,
  campaign: Campaign,
  lines: readonly { title: string; words: string; class: "minor" | "to_classify" }[],
) {
  const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const made: { id: string; title: string }[] = [];
  for (const line of lines) {
    const row = await ctx.db.unscoped().insert(acceptanceReturns, {
      organizationId: ctx.organizationId,
      spaceId: campaign.spaceId,
      projectId: campaign.projectId,
      campaignId: campaign.id,
      title: line.title,
      words: line.words,
      foundBy: userId,
      origin: "review",
      featureIds: [],
      class: line.class,
      ...(line.class === "minor" ? { classifiedBy: userId, classifiedAt: new Date() } : {}),
    });
    made.push({ id: row.id, title: line.title });
  }
  return made;
}

/** The team told of her decision, in its bell; the signed report's copy by email to her and to the project's Owners. */
async function tellOfSignature(
  ctx: OperationContext,
  campaign: Campaign,
  report: Report,
  decision: (typeof REPORT_DECISIONS)[number],
) {
  const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const names = userId ? await ctx.people.names([userId]) : new Map<string, string>();
  const client = (userId ? names.get(userId) : undefined)?.trim().split(/\s+/)[0] ?? "";
  const params = {
    client,
    named: client === "" ? "no" : "yes",
    decision,
    version: campaign.version,
  };
  await ctx.people.notify({
    to: { holding: "acceptance.read" },
    app: "acceptance",
    path: "/report",
    message: message("acceptance.notice.signed", params),
    detail: message("acceptance.notice.signedDetail", params),
  });
  if (decision === "refused") return;
  const content = report.content as ReportContent;
  const mail = {
    subject: message("acceptance.mail.signedSubject", {
      project: content.project,
      version: campaign.version,
    }),
    body: message("acceptance.mail.signedBody", {
      project: content.project,
      version: campaign.version,
      decision,
      played: content.trials.played,
      commit: report.commit.slice(0, 7),
    }),
  };
  const readers = [...new Set([...(userId ? [userId] : []), ...(report.copyTo ?? [])])];
  for (const reader of readers) {
    await ctx.mail.send({
      to: { userId: reader },
      organizationId: ctx.organizationId,
      content: { template: "notice", ...mail },
    });
  }
}

export const sign = defineOperation({
  id: "acceptance.sign",
  summary:
    "The client signs the acceptance report the team sent her (KO-1010), exactly as she read it (`fingerprint`, from acceptance.clientReport): `accepted` (the version may go live), `reserves` (it may go live; her words, one reserve per line, ten at most, become minor defects to fix after) or `refused` (not yet: her words become a return the team classifies, and the campaign goes on as the next one, R-2, with the same scenarios and trials and their results). Once accepted, with or without reserves, the campaign is signed on the report's commit and the version is marked accepted (versions.markAccepted); the team is told, and a copy of the report leaves by email to her and to the project's Owners. Refused when no report waits for her signature (it was withdrawn: acceptance.error.reportWithdrawn), when it changed since she read it (acceptance.error.reportChanged) and, for reserves or refused, without her words (acceptance.error.signWords). Her own decision: never an agent's, on any door (humanOnly). The client's.",
  permission: "acceptance.sign",
  effect: "irreversible",
  humanOnly: true,
  input: z.object({
    projectId: z.uuid(),
    fingerprint: z
      .string()
      .trim()
      .regex(/^[0-9a-f]{64}$/i)
      .transform((value) => value.toLowerCase()),
    decision: Decision,
    words: z.string().trim().max(SIGN_WORDS_MAX).default(""),
  }),
  output: z.object({
    campaign: z.string(),
    decision: Decision,
    commit: z.string(),
    at: z.string(),
    /** The minor defects her reserves became, or the return her refusal became. */
    returns: z.number().int(),
    /** The campaign that goes on after a refusal (`R-2`); null once signed. */
    next: z.string().nullable(),
  }),
  async run({ input, ctx }) {
    const campaign = await herCampaign(ctx, input.projectId);
    const report =
      campaign?.state === "sent" && (await ctx.db.tryLock(`acceptance.report:${campaign.id}`))
        ? await herReport(ctx, campaign)
        : undefined;
    if (!campaign || !report || report.decision) {
      throw new Conflict({
        key: "acceptance.error.reportWithdrawn",
        message: "No acceptance report waits for your signature: the team took it back.",
      });
    }
    if (report.fingerprint !== input.fingerprint) {
      throw new Conflict({
        key: "acceptance.error.reportChanged",
        message: "The acceptance report changed since you read it. Read it again before signing.",
      });
    }
    if (input.decision !== "accepted" && input.words === "") {
      throw new Invalid({
        key: "acceptance.error.signWords",
        params: { decision: input.decision },
        message: "Say in a few words what is left to fix.",
      });
    }
    const key = campaignKey(campaign.number);
    const at = new Date();
    const userId = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const db = ctx.db.unscoped();
    const where = { organizationId: ctx.organizationId };
    await db.update(
      acceptanceReports,
      { ...where, id: report.id },
      {
        decision: input.decision,
        words: input.decision === "accepted" ? null : input.words,
        signedBy: userId,
        signedAt: at,
      },
    );
    let returns: { id: string; title: string }[] = [];
    let next: string | null = null;
    if (input.decision === "refused") {
      returns = await herReturns(ctx, campaign, [
        { title: titleOf(input.words), words: input.words, class: "to_classify" },
      ]);
      // The campaign goes on as the next one, on the same row: same scenarios and trials, results kept. Open at once,
      // so that the team classifies her return and fixes it.
      next = campaignKey(campaign.number + 1);
      await db.update(
        acceptanceCampaigns,
        { ...where, id: campaign.id },
        { number: campaign.number + 1, state: "open", frozenAt: null },
      );
    } else {
      if (input.decision === "reserves") {
        returns = await herReturns(
          ctx,
          campaign,
          reservesOf(input.words).map((line) => ({
            title: line,
            words: line,
            class: "minor" as const,
          })),
        );
      }
      await db.update(acceptanceCampaigns, { ...where, id: campaign.id }, { state: "signed" });
      await ctx.call("versions.markAccepted", {
        projectId: campaign.projectId,
        version: campaign.version,
        commit: report.commit,
      });
      // The release pull request's `koklo/version` turns green on the commit she accepted (KO-1011).
      await queueVersionCheck(ctx, campaign.projectId, campaign.repository, report.commit);
      if (returns.length > 0) {
        // Her reserves become minor defects: the Tickets module makes their tickets (she may not manage tickets).
        await ctx.emit("acceptance.reservesSigned", {
          projectId: campaign.projectId,
          version: campaign.version,
          reserves: returns.map((row) => ({ returnId: row.id, title: row.title })),
        });
      }
    }
    await tellOfSignature(ctx, campaign, report, input.decision);
    await ctx.emit("acceptance.changed", {});
    return {
      campaign: key,
      decision: input.decision,
      commit: report.commit,
      at: at.toISOString(),
      returns: returns.length,
      next,
    };
  },
  log: ({ output }) =>
    message("acceptance.log.signed", {
      campaign: output.campaign,
      decision: output.decision,
      commit: output.commit.slice(0, 7),
    }),
});
