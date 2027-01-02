/**
 * The acceptance report (KO-1009, boards FinRecettePVPasPret, FinRecettePret): what the client signs, the four
 * conditions that make it ready, and sending it to her (it freezes the campaign on its commit) or taking it back before
 * she signs.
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
  acceptanceRuns,
  acceptanceScenarios,
  REPORT_DECISIONS,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { CONDITIONS, fingerprintOf, firstMissing, type ReportContent } from "../domain/report.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { CampaignOut, campaignOut } from "./pages.ts";
import { ownersOf, reportFacts, sentReport } from "./report-facts.ts";
import { takeRun } from "./results.ts";
import { actorId, campaignOf } from "./shared.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;

const Count = z.object({ passed: z.number().int(), total: z.number().int() });

/** What the client reads and signs (`Ce que Marie signe`), as stored when it was sent. */
export const ContentOut = z.object({
  project: z.string(),
  version: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  environment: z.string(),
  checks: Count,
  trials: z.object({ played: z.number().int(), total: z.number().int() }),
  returns: z.object({
    toFix: z.number().int(),
    fixed: z.number().int(),
    changes: z.number().int(),
    changesIn: z.string().nullable().default(null),
  }),
  fixed: z.array(z.string()),
  minor: z.array(z.string()),
  notes: z.object({
    lines: z.array(z.object({ title: z.string(), text: z.string() })),
    later: z.string().nullable(),
  }),
  signer: z.object({ name: z.string(), company: z.string().nullable() }).nullable(),
  commit: z.string(),
  /** Where the version goes live (the Technical deliverable's production address); null when unknown. */
  production: z.string().nullable().default(null),
});

const ConditionOut = z.discriminatedUnion("id", [
  z.object({
    id: z.literal("trials"),
    met: z.boolean(),
    played: z.number().int(),
    total: z.number().int(),
  }),
  z.object({
    id: z.literal("blocking"),
    met: z.boolean(),
    ticket: z.string().nullable(),
    state: z.string().nullable(),
    count: z.number().int(),
    toClassify: z.number().int(),
  }),
  z.object({
    id: z.literal("checks"),
    met: z.boolean(),
    passed: z.number().int(),
    total: z.number().int(),
  }),
  z.object({
    id: z.literal("notes"),
    met: z.boolean(),
    by: z.enum(["koklo", "rules", "team"]).nullable(),
  }),
]);

const ReportOut = z.object({
  campaign: CampaignOut,
  /** The content as it stands, or as it was sent once sent. */
  content: ContentOut,
  conditions: z.array(ConditionOut),
  ready: z.boolean(),
  /** When it was sent and by whom (a display name); null before it is sent or once withdrawn. */
  sent: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
  /** Her decision once she signed (KO-1010): accepted, with reserves (her words) or refused, when and by whom. */
  signature: z
    .object({
      decision: z.enum(REPORT_DECISIONS),
      words: z.string(),
      at: z.string(),
      by: z.string().nullable(),
    })
    .nullable(),
  /** A newer commit the CI reported on the test environment since the report was sent; null otherwise. */
  newerCommit: z.string().nullable(),
  /**
   * Whether Koklo can publish the release pull request's `koklo/version` check (KO-1011): false when the project's
   * repository is not linked to the GitHub App, or where no check run is ever published.
   */
  checkPublished: z.boolean(),
  /** Whether the person sends and withdraws it (`acceptance.manage`). */
  canManage: z.boolean(),
});
export type ReportRead = z.infer<typeof ReportOut>;

/** The commit of the campaign's latest run when it is not the campaign's own. */
async function newerCommitOf(ctx: OperationContext, campaign: Campaign) {
  const [run] = await ctx.db.select(acceptanceRuns, {
    where: { campaignId: campaign.id },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  return run && run.commit !== campaign.commit ? run : null;
}

export const readReport = defineOperation({
  id: "acceptance.report",
  summary: `The acceptance report of the campaign of the version the app follows (KO-1009): what the client signs (the project and version, the days and the test environment, the checks passed out of all, her trials played, the defects to fix and fixed, the change requests, the minor defects still open, the release notes, who signs and the commit), the four conditions that make it ready in this order (${CONDITIONS.join(", ")}: her trials all played, no blocking defect open nor any return to classify, every scenario passed, the release notes written) each with its value, whether it is ready, when it was sent and by whom, a newer commit the CI reported since, whether the koklo/version check of the release pull request can be published (the repository linked to the GitHub App), and whether the person sends it (acceptance.manage). Once sent, the content is the one she received. Refused before a campaign is open. The agency's.`,
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: ReportOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const [facts, sent, newer, canManage, checkPublished] = await Promise.all([
      reportFacts(ctx, campaign),
      sentReport(ctx, campaign),
      newerCommitOf(ctx, campaign),
      ctx.can("acceptance.manage"),
      ctx.checks ? ctx.checks.available() : Promise.resolve(false),
    ]);
    const people = [sent?.sentBy, sent?.signedBy].filter((id): id is string => Boolean(id));
    const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
    return {
      campaign: campaignOut(campaign),
      content: (sent ? sent.content : facts.content) as z.input<typeof ContentOut>,
      conditions: facts.conditions,
      ready: facts.ready,
      sent: sent
        ? {
            at: sent.sentAt.toISOString(),
            by: sent.sentBy ? (names.get(sent.sentBy) ?? null) : null,
          }
        : null,
      signature:
        sent?.decision && sent.signedAt
          ? {
              decision: sent.decision as (typeof REPORT_DECISIONS)[number],
              words: sent.words ?? "",
              at: sent.signedAt.toISOString(),
              by: sent.signedBy ? (names.get(sent.signedBy) ?? null) : null,
            }
          : null,
      newerCommit: campaign.state === "sent" ? (newer?.commit ?? null) : null,
      checkPublished,
      canManage,
    };
  },
});

/** The client's people told the report waits for her signature: in their bell, and by email when their address is known. */
async function tellClient(ctx: OperationContext, campaign: Campaign) {
  const params = { version: campaign.version };
  const notified = await ctx.people.notify({
    to: { holding: "acceptance.sign" },
    app: "acceptance",
    path: "/",
    message: message("acceptance.notice.reportReady", params),
    detail: message("acceptance.notice.reportReadyDetail", params),
  });
  try {
    const { clients } = await ctx.call<{
      clients: { email: string; state: string; role: string | null }[];
    }>("projects.people", { projectId: campaign.projectId });
    for (const client of clients) {
      if (client.state !== "joined" || client.role === "business") continue;
      await ctx.mail.send({
        to: { email: client.email },
        organizationId: ctx.organizationId,
        content: {
          template: "notice",
          subject: message("acceptance.mail.reportSubject", params),
          body: message("acceptance.mail.reportBody", params),
        },
      });
    }
  } catch {
    // Someone who may not read the project's people (a local agent with fewer rights): her bell tells her.
  }
  return notified;
}

export const sendReport = defineOperation({
  id: "acceptance.sendReport",
  summary:
    "Sends the acceptance report of the campaign of the version the app follows to the client (KO-1009; Envoyer le procès-verbal): the campaign is frozen on its commit (a newer run is kept, not taken), the content she reads is stored with its fingerprint, and she is told in her bell and by email that it waits for her signature: it cannot be taken back (only withdrawn), so over MCP it waits for its person's confirmation in Koklo. Refused while it is not ready (acceptance.error.notReady, naming the first condition missing: trials, blocking, checks or notes) and once it was sent (acceptance.error.reportSent). The agency's, not the Designer's (acceptance.manage).",
  permission: "acceptance.manage",
  effect: "irreversible",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: z.object({
    campaign: z.string(),
    commit: z.string(),
    fingerprint: z.string(),
    notified: z.number().int(),
  }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const key = campaignKey(campaign.number);
    // Two people sending at once: one sends, the other is refused as sent.
    if (campaign.state !== "open" || !(await ctx.db.tryLock(`acceptance.report:${campaign.id}`))) {
      throw new Conflict({
        key: "acceptance.error.reportSent",
        params: { key },
        message: `The report of ${key} was already sent.`,
      });
    }
    const facts = await reportFacts(ctx, campaign);
    const missing = firstMissing(facts.conditions);
    if (missing) {
      throw new Invalid({
        key: "acceptance.error.notReady",
        params: { condition: missing },
        message: `The report of ${key} is not ready: ${missing} is missing.`,
      });
    }
    const content: ReportContent = facts.content;
    const fingerprint = await fingerprintOf(content);
    const at = new Date();
    await ctx.db.insert(acceptanceReports, {
      projectId: campaign.projectId,
      campaignId: campaign.id,
      number: campaign.number,
      commit: campaign.commit,
      content,
      fingerprint,
      sentBy: actorId(ctx),
      sentAt: at,
      copyTo: await ownersOf(ctx, campaign.projectId),
    });
    await ctx.db.update(acceptanceCampaigns, { id: campaign.id }, { state: "sent", frozenAt: at });
    const notified = await tellClient(ctx, campaign);
    await ctx.emit("acceptance.changed", {});
    return { campaign: key, commit: campaign.commit, fingerprint, notified };
  },
  log: ({ output }) =>
    message("acceptance.log.reportSent", {
      campaign: output.campaign,
      commit: output.commit.slice(0, 7),
    }),
});

export const withdrawReport = defineOperation({
  id: "acceptance.withdrawReport",
  summary:
    "Takes back the acceptance report sent to the client before she signs it (KO-1009; a newer commit to try, a late defect): her signature is no longer offered, and the campaign opens again and follows the commits, taking the latest run the CI reported since. Refused when no report waits for her signature (acceptance.error.notSent). The agency's, not the Designer's (acceptance.manage).",
  permission: "acceptance.manage",
  effect: "write",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: z.object({ campaign: z.string(), commit: z.string() }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const key = campaignKey(campaign.number);
    const sent = campaign.state === "sent" ? await sentReport(ctx, campaign) : undefined;
    if (!sent) {
      throw new Conflict({
        key: "acceptance.error.notSent",
        params: { key },
        message: `No report of ${key} waits for the client's signature.`,
      });
    }
    await ctx.db.update(acceptanceReports, { id: sent.id }, { withdrawnAt: new Date() });
    await ctx.db.update(
      acceptanceCampaigns,
      { id: campaign.id },
      { state: "open", frozenAt: null },
    );
    const newer = await newerCommitOf(ctx, campaign);
    if (newer) {
      const scenarios = await ctx.db.select(acceptanceScenarios, {
        where: { campaignId: campaign.id },
      });
      await takeRun(ctx, campaign, scenarios, newer);
    }
    await ctx.emit("acceptance.changed", {});
    return { campaign: key, commit: newer?.commit ?? campaign.commit };
  },
  log: ({ output }) => message("acceptance.log.reportWithdrawn", { campaign: output.campaign }),
});
