/**
 * The campaign's returns as the team reads them (KO-1007, board FinRecetteRetours): what did not work, who found it, its
 * class and what follows (Koklo's proposal, the defect's ticket, where the change request was planned); one return with
 * its words; and a return the team adds while reviewing.
 */
import {
  Conflict,
  defineOperation,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import {
  acceptanceReturns,
  acceptanceTrials,
  RETURN_CLASSES,
  RETURN_ORIGINS,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import {
  CLASSES,
  followUpOf,
  nextVersionOf,
  RETURN_TITLE_MAX,
  searchReturns,
  type VersionFact,
} from "../domain/classes.ts";
import { trialKey } from "../domain/proposal.ts";
import { WORDS_MAX } from "../domain/returns.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { CampaignOut, campaignOut } from "./pages.ts";
import { actorId, campaignOf } from "./shared.ts";

type Campaign = Awaited<ReturnType<typeof campaignOf>>;
export type ReturnRow = RowOf<typeof acceptanceReturns>;

/** A defect's ticket as `tickets.defects` gives it. */
export interface DefectTicket {
  readonly key: string;
  readonly returnId: string;
  readonly state: string;
  readonly doneAt: string | null;
  readonly assignee: { readonly id: string; readonly name: string | null } | null;
}

/** The version's defects' tickets by return, asked of Tickets only when a return has one (no read otherwise). */
export async function defectsOf(
  ctx: OperationContext,
  projectId: string,
  version: string,
  rows: readonly ReturnRow[],
): Promise<Map<string, DefectTicket>> {
  if (!rows.some((row) => row.ticket)) return new Map();
  const { defects } = await ctx
    .call<{ defects: DefectTicket[] }>("tickets.defects", { projectId, version })
    .catch(() => ({ defects: [] as DefectTicket[] }));
  return new Map(defects.map((defect) => [defect.returnId, defect]));
}

/** The lowest unsigned version after the one tried, where a change request goes; null for "Later". */
export async function nextVersion(ctx: OperationContext, projectId: string, tried: string) {
  const { versions } = await ctx.call<{ versions: VersionFact[] }>("versions.list", { projectId });
  return nextVersionOf(versions, tried);
}

/** A return of the campaign by its id, or a refusal naming none (`acceptance.error.noReturn`). */
export async function returnOf(ctx: OperationContext, campaign: Campaign, id: string) {
  const [row] = await ctx.db.select(acceptanceReturns, {
    where: { campaignId: campaign.id, id },
    limit: 1,
  });
  if (!row) {
    throw new NotFound({
      key: "acceptance.error.noReturn",
      message: `No such return in ${campaignKey(campaign.number)}.`,
    });
  }
  return row;
}

const FollowUpOut = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("proposed"), class: z.enum(CLASSES) }),
  z.object({
    kind: z.literal("ticket"),
    key: z.string(),
    state: z.string(),
    assignee: z.string().nullable(),
    doneAt: z.string().nullable(),
  }),
  z.object({ kind: z.literal("planned"), version: z.string().nullable() }),
]);

export const ReturnItem = z.object({
  id: z.string(),
  title: z.string(),
  words: z.string(),
  class: z.enum(RETURN_CLASSES),
  origin: z.enum(RETURN_ORIGINS),
  /** Who found it (her first name; null for the CI or a former member), and where: a trial (`E-07`) or a scenario. */
  foundBy: z.string().nullable(),
  trial: z.string().nullable(),
  scenario: z.string().nullable(),
  group: z.object({ id: z.string(), title: z.string() }).nullable(),
  followUp: FollowUpOut,
  /** Closed: its defect's ticket is done, or the change request was planned. */
  closed: z.boolean(),
  at: z.string(),
});
export type ReturnItemRead = z.infer<typeof ReturnItem>;

/** The first word of a name (`Marie`), or null. */
const firstName = (name: string | undefined) => name?.trim().split(/\s+/)[0] || null;

/** The returns as the list and the pages give them: names, trial keys and tickets read once for them all. */
export async function returnItems(
  ctx: OperationContext,
  campaign: Campaign,
  rows: readonly ReturnRow[],
) {
  const trialIds = [...new Set(rows.flatMap((row) => (row.trialId ? [row.trialId] : [])))];
  const people = [...new Set(rows.flatMap((row) => (row.foundBy ? [row.foundBy] : [])))];
  const [trials, names, defects] = await Promise.all([
    trialIds.length > 0
      ? ctx.db.select(acceptanceTrials, { where: { campaignId: campaign.id, id: trialIds } })
      : Promise.resolve([]),
    people.length > 0 ? ctx.people.names(people) : Promise.resolve(new Map<string, string>()),
    defectsOf(ctx, campaign.projectId, campaign.version, rows),
  ]);
  const keyOf = new Map(trials.map((trial) => [trial.id, trialKey(trial.number)]));
  return rows.map((row) => {
    const defect = defects.get(row.id);
    const group = campaign.groups.find((candidate) => candidate.id === row.groupId);
    return {
      id: row.id,
      title: row.title,
      words: row.words,
      class: row.class as (typeof RETURN_CLASSES)[number],
      origin: row.origin as (typeof RETURN_ORIGINS)[number],
      foundBy: row.foundBy ? firstName(names.get(row.foundBy)) : null,
      trial: row.trialId ? (keyOf.get(row.trialId) ?? null) : null,
      scenario: row.scenarioId ?? null,
      group: row.groupId ? { id: row.groupId, title: group?.title ?? row.groupId } : null,
      followUp: followUpOf(
        {
          class: row.class,
          proposedClass: row.proposedClass ?? null,
          plannedIn: row.plannedIn ?? null,
        },
        row.ticket
          ? {
              key: row.ticket,
              state: defect?.state ?? "to_do",
              assignee: firstName(defect?.assignee?.name ?? undefined),
              doneAt: defect?.doneAt ?? row.closedAt?.toISOString() ?? null,
            }
          : null,
      ),
      closed: row.closedAt != null,
      at: row.createdAt.toISOString(),
    };
  });
}

const ReturnsOut = z.object({
  campaign: CampaignOut,
  /** The returns found by the search (all of them without one), newest first. */
  returns: z.array(ReturnItem),
  total: z.number().int(),
  /** The returns still open: to classify, or a defect whose ticket is not done. */
  open: z.number().int(),
  /** Whether the person adds a return (`acceptance.comment`) and classifies (`acceptance.manage`), the campaign open. */
  canAdd: z.boolean(),
  canClassify: z.boolean(),
});
export type ReturnsRead = z.infer<typeof ReturnsOut>;

export const readReturns = defineOperation({
  id: "acceptance.returns",
  summary:
    "The returns of the acceptance campaign of the version the app follows (KO-1007), newest first, found by `query` (title, words, trial key or ticket) when given: each with its title, words, class (to classify, blocking, minor, change), where it comes from (a trial of the client with its key E-07, a scenario, a review) and who found it (a first name), its group, and what follows: Koklo's proposal while it is to classify, its defect's ticket (TK-115, its state, who holds it, when it was done), or the version the change request went into (null for Later); how many are open (to classify, or a defect whose ticket is not done), and whether the person may add one (acceptance.addReturn) and classify (acceptance.classify). Refused before a campaign is open (acceptance.error.noCampaign). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    query: z.string().max(100).optional(),
  }),
  output: ReturnsOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const [rows, canComment, canManage] = await Promise.all([
      ctx.db.select(acceptanceReturns, {
        where: { campaignId: campaign.id },
        orderBy: [{ column: "createdAt", direction: "desc" }],
      }),
      ctx.can("acceptance.comment"),
      ctx.can("acceptance.manage"),
    ]);
    const items = await returnItems(ctx, campaign, rows);
    const found = searchReturns(
      items.map((item) => ({
        ...item,
        ticket: item.followUp.kind === "ticket" ? item.followUp.key : null,
      })),
      input.query ?? "",
    ).map(({ ticket: _ticket, ...item }) => item);
    const open = campaign.state === "open";
    return {
      campaign: campaignOut(campaign),
      returns: found,
      total: items.length,
      open: rows.filter((row) => row.closedAt == null).length,
      canAdd: canComment && open,
      canClassify: canManage && open,
    };
  },
});

/** One return with what its classification needs: Koklo's proposal, the note, the next version, the right to classify. */
export const ReturnOutParts = z.object({
  return: ReturnItem.extend({
    /** Koklo's proposal: its class and reason; null before it was asked or when no AI could answer. */
    proposal: z.object({ class: z.enum(CLASSES), reason: z.string() }).nullable(),
    /** Whether Koklo was asked already (no proposal then means no AI answered: the card reads "À classer"). */
    proposed: z.boolean(),
    note: z.string().nullable(),
  }),
  /** The version a change request goes into; null for Later. */
  nextVersion: z.string().nullable(),
  canClassify: z.boolean(),
});
export type ClassificationRead = z.infer<typeof ReturnOutParts>;

const ReturnOut = ReturnOutParts.extend({ campaign: CampaignOut });
export type ReturnRead = z.infer<typeof ReturnOut>;

/** One return with Koklo's proposal and the team's note, as its page and the trial's page read it. */
export async function returnDetail(ctx: OperationContext, campaign: Campaign, row: ReturnRow) {
  const [[item], next, canManage] = await Promise.all([
    returnItems(ctx, campaign, [row]),
    nextVersion(ctx, campaign.projectId, campaign.version),
    ctx.can("acceptance.manage"),
  ]);
  return {
    return: {
      ...(item as ReturnItemRead),
      proposal:
        row.proposedClass && row.proposedReason
          ? {
              class: row.proposedClass as (typeof CLASSES)[number],
              reason: row.proposedReason,
            }
          : null,
      proposed: row.proposedAt != null,
      note: row.clientNote ?? null,
    },
    nextVersion: next,
    canClassify: canManage && campaign.state === "open",
  };
}

export const readReturn = defineOperation({
  id: "acceptance.return",
  summary:
    "One return of the acceptance campaign of the version the app follows (KO-1007; `return` is its id, from acceptance.returns): as acceptance.returns gives it, with Koklo's proposal (class and reason; null before it was asked, or when no AI answered: `proposed` says which), the team's note to the client, the version a change request would go into now (null for Later) and whether the person may classify it. Refused before a campaign is open (acceptance.error.noCampaign) and for a return it does not hold (acceptance.error.noReturn). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional(), return: z.uuid() }),
  output: ReturnOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const row = await returnOf(ctx, campaign, input.return);
    return { campaign: campaignOut(campaign), ...(await returnDetail(ctx, campaign, row)) };
  },
});

export const addReturn = defineOperation({
  id: "acceptance.addReturn",
  summary: `Adds a return a member of the team found while reviewing the version tried (KO-1007; Ajouter un retour): its title (${RETURN_TITLE_MAX} characters at most), what was seen (${WORDS_MAX} characters at most, optional) and the group it is about (its folder, as acceptance.overview lists the groups). It waits to be classified (acceptance.classify). Refused before a campaign is open (acceptance.error.noCampaign), once the report was sent (acceptance.error.frozen) and for a group the campaign does not try (acceptance.error.noGroup). Every agency role (acceptance.comment), the Designer included.`,
  permission: "acceptance.comment",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    title: z.string().trim().min(1).max(RETURN_TITLE_MAX),
    words: z.string().trim().max(WORDS_MAX).default(""),
    group: z.string().trim().min(1).max(100),
  }),
  output: z.object({ id: z.string(), title: z.string() }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    if (campaign.state !== "open") {
      throw new Conflict({
        key: "acceptance.error.frozen",
        params: { key: campaignKey(campaign.number) },
        message: `The report of ${campaignKey(campaign.number)} was sent: its returns no longer change.`,
      });
    }
    const group = campaign.groups.find((candidate) => candidate.id === input.group);
    if (!group) {
      throw new NotFound({
        key: "acceptance.error.noGroup",
        params: { key: campaignKey(campaign.number), group: input.group },
        message: `The campaign tries no group ${input.group}.`,
      });
    }
    const row = await ctx.db.insert(acceptanceReturns, {
      projectId: campaign.projectId,
      campaignId: campaign.id,
      title: input.title,
      words: input.words,
      foundBy: actorId(ctx),
      origin: "review",
      groupId: group.id,
      featureIds: (group.features ?? []).map((feature) => feature.id),
    });
    await ctx.emit("acceptance.changed", {});
    return { id: row.id, title: row.title };
  },
  log: ({ output }) => message("acceptance.log.returnAdded", { title: output.title }),
});
