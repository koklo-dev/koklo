/**
 * Classifying a return (KO-1007, board FinRecetteClasser): Koklo proposes a class once, a person of the team picks one.
 * A defect becomes a ticket of the version (`tickets.createDefect`), a change request goes into the next version, else
 * "Later" (`functional.planRequest`). Both other modules are called, never imported.
 */
import {
  askKoklo,
  Conflict,
  defineOperation,
  isKitError,
  type OperationContext,
  z,
} from "@koklo/kit";
import { CLASS_SCHEMA, classInstructions } from "../agent/instructions.ts";
import { acceptanceReturns, acceptanceScenarios, acceptanceTrials } from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import {
  CLASSES,
  LATER,
  lockedBecause,
  NOTE_MAX,
  proposalOf,
  REASON_MAX,
} from "../domain/classes.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { defectsOf, nextVersion, returnOf } from "./returns-list.ts";
import { actorId, campaignOf } from "./shared.ts";

type Campaign = Awaited<ReturnType<typeof campaignOf>>;

/** A campaign whose report was sent no longer changes (`acceptance.error.frozen`). */
function refuseFrozen(campaign: Campaign) {
  if (campaign.state === "open") return;
  throw new Conflict({
    key: "acceptance.error.frozen",
    params: { key: campaignKey(campaign.number) },
    message: `The report of ${campaignKey(campaign.number)} was sent: its returns no longer change.`,
  });
}

/** What Koklo reads to propose: the return's words, the trial's steps and expectations, the signed criteria it touches. */
async function classSources(
  ctx: OperationContext,
  campaign: Campaign,
  row: Awaited<ReturnType<typeof returnOf>>,
) {
  const [trials, scenarios] = await Promise.all([
    row.trialId
      ? ctx.db.select(acceptanceTrials, { where: { id: row.trialId }, limit: 1 })
      : Promise.resolve([]),
    row.featureIds.length > 0
      ? ctx.db.select(acceptanceScenarios, {
          where: { campaignId: campaign.id, featureId: [...row.featureIds] },
        })
      : Promise.resolve([]),
  ]);
  const trial = trials[0];
  return [
    JSON.stringify({
      return: { title: row.title, words: row.words },
      trial: trial ? { title: trial.title, steps: trial.steps, expected: trial.expected } : null,
      criteria: scenarios.map((scenario) => scenario.text),
    }).slice(0, 12_000),
  ];
}

const ProposalIn = z.object({
  class: z.enum(CLASSES),
  reason: z.string().trim().min(1).max(REASON_MAX),
});

interface Prepared {
  readonly proposal: { class: (typeof CLASSES)[number]; reason: string } | null;
}

export const proposeClass = defineOperation({
  id: "acceptance.proposeClass",
  summary:
    "Koklo proposes the class of a return of the acceptance campaign of the version the app follows (KO-1007; `return` is its id): blocking (a criterion of the signed version fails), minor (a flaw, no criterion fails) or change (not in the signed version: it goes into the next version), with why in one or two sentences, from the return's words, the trial and the signed criteria of its features. Asked once; asked again, it replaces the proposal. On the screen and over MCP, Koklo answers with the organization's AI; without AI (or when the model fails) no proposal is kept and the return reads to classify. Koklo in its conversation (and a local agent) passes its own `proposal`. A proposal only: a person classifies (acceptance.classify). Refused before a campaign is open, once the report was sent (acceptance.error.frozen) and for a return it does not hold (acceptance.error.noReturn). The agency's, not the Designer's (acceptance.manage).",
  permission: "acceptance.manage",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    return: z.uuid(),
    proposal: ProposalIn.optional(),
  }),
  output: z.object({
    id: z.string(),
    proposal: z.object({ class: z.enum(CLASSES), reason: z.string() }).nullable(),
  }),
  // Koklo's model runs here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<Prepared> {
    if (input.proposal) return { proposal: input.proposal };
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    const row = await returnOf(ctx, campaign, input.return);
    try {
      const outcome = await askKoklo(ctx, {
        module: "acceptance",
        instructions: classInstructions,
        schema: CLASS_SCHEMA,
        request: "",
        sources: await classSources(ctx, campaign, row),
      });
      return { proposal: outcome.status === "draft" ? proposalOf(outcome.output) : null };
    } catch (error) {
      ctx.log.warn("acceptance.proposeClass made no proposal", {
        key: isKitError(error) ? error.messageKey : undefined,
      });
      return { proposal: null };
    }
  },
  async run({ input, ctx, prepared }) {
    const { proposal } = prepared as Prepared;
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    const row = await returnOf(ctx, campaign, input.return);
    await ctx.db.update(
      acceptanceReturns,
      { id: row.id },
      {
        proposedClass: proposal?.class ?? null,
        proposedReason: proposal?.reason ?? null,
        proposedAt: new Date(),
      },
    );
    await ctx.emit("acceptance.changed", {});
    return { id: row.id, proposal };
  },
  log: ({ output }) =>
    output.proposal
      ? message("acceptance.log.classProposed", { class: output.proposal.class })
      : null,
});

export const classify = defineOperation({
  id: "acceptance.classify",
  summary: `Classifies a return of the acceptance campaign of the version the app follows (KO-1007; \`return\` is its id): \`blocking\` (a criterion of the signed version fails: the acceptance report waits for its fix) or \`minor\` (a flaw that blocks nothing) make its ticket in the version's last sprint (tickets.createDefect, TK-115), and the return closes once that ticket is done (the client's trial then goes back to replay); \`change\` (not in the signed version) plans it in the next unsigned version, else in Later (functional.planRequest), as asked by the client during her trials, and closes it: it blocks nothing. \`note\` is the team's word to the client (${NOTE_MAX} characters at most), shown under her return. The class may change between blocking and minor while the ticket is to do; a defect with a ticket does not become a change request and a planned change request does not come back (acceptance.error.classLocked). Refused before a campaign is open, once the report was sent (acceptance.error.frozen) and for a return it does not hold (acceptance.error.noReturn). The agency's, not the Designer's (acceptance.manage).`,
  permission: "acceptance.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    return: z.uuid(),
    class: z.enum(CLASSES),
    note: z.string().trim().max(NOTE_MAX).optional(),
  }),
  output: z.object({
    id: z.string(),
    title: z.string(),
    class: z.enum(CLASSES),
    /** The defect's ticket (`TK-115`); null for a change request. */
    ticket: z.string().nullable(),
    /** Where the change request went (`0.2.0`; `later`); null for a defect. */
    plannedIn: z.string().nullable(),
  }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    const row = await returnOf(ctx, campaign, input.return);
    const defect = (await defectsOf(ctx, campaign.projectId, campaign.version, [row])).get(row.id);
    const locked = lockedBecause(
      {
        class: row.class,
        ticket: row.ticket ?? null,
        ticketState: defect?.state ?? null,
        plannedIn: row.plannedIn ?? null,
      },
      input.class,
    );
    if (locked) {
      throw new Conflict({
        key: "acceptance.error.classLocked",
        params: { reason: locked, ticket: row.ticket ?? "" },
        message:
          locked === "planned"
            ? "The change request was planned: its class no longer changes."
            : `${row.ticket} exists: the return stays a defect.`,
      });
    }
    const note = input.note === undefined ? (row.clientNote ?? null) : input.note || null;
    let ticket: string | null = row.ticket ?? null;
    let plannedIn: string | null = row.plannedIn ?? null;
    let closedAt = row.closedAt ?? null;
    if (input.class === "change") {
      if (!plannedIn) {
        const group = row.groupId ?? campaign.groups[0]?.id ?? "";
        const next = await nextVersion(ctx, campaign.projectId, campaign.version);
        await ctx.call("functional.planRequest", {
          projectId: campaign.projectId,
          version: campaign.version,
          group,
          text: row.words.trim() || row.title,
          by: row.origin === "trial" ? (row.foundBy ?? null) : null,
          ...(note ? { answer: note } : {}),
          planIn: next,
        });
        plannedIn = next ?? LATER;
      }
      closedAt ??= new Date();
    } else {
      const made = await ctx.call<{ key: string }>("tickets.createDefect", {
        projectId: campaign.projectId,
        version: campaign.version,
        returnId: row.id,
        title: row.title,
        defect: input.class,
        features: [...row.featureIds],
      });
      ticket = made.key;
    }
    await ctx.db.update(
      acceptanceReturns,
      { id: row.id },
      {
        class: input.class,
        ticket,
        plannedIn,
        closedAt,
        clientNote: note,
        classifiedBy: actorId(ctx),
        classifiedAt: new Date(),
      },
    );
    await ctx.emit("acceptance.changed", {});
    return { id: row.id, title: row.title, class: input.class, ticket, plannedIn };
  },
  log: ({ output }) =>
    message("acceptance.log.classified", {
      title: output.title,
      class: output.class,
      ticket: output.ticket ?? "",
    }),
});
