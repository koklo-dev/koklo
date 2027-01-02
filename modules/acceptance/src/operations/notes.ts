/**
 * The release notes (KO-1008, board FinRecetteNotes): Koklo writes one plain sentence per group of the signed version
 * and what comes next; the team edits them by hand; they go with the report to the client, and Delivery (sprint 11)
 * reads them for her site's page.
 */
import {
  askKoklo,
  Conflict,
  defineOperation,
  Invalid,
  isKitError,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { NOTES_SCHEMA, notesInstructions } from "../agent/instructions.ts";
import { acceptanceCampaigns, acceptanceReleaseNotes, acceptanceReturns } from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import {
  AUDIENCE_MAX,
  audienceOf,
  joinTitles,
  laterTitles,
  NOTE_LINE_MAX,
  NOTES_AUTHORS,
  type NoteLine,
  type NotesAuthor,
  notesOf,
} from "../domain/notes.ts";
import { trialSources } from "../domain/proposal.ts";
import { message } from "../messages.ts";
import { clientOf } from "./client.ts";
import { VersionNumber } from "./overview.ts";
import { CampaignOut, campaignOut } from "./pages.ts";
import { nextVersion } from "./returns-list.ts";
import { actorId, campaignOf, signedGroups } from "./shared.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;
type NotesRow = RowOf<typeof acceptanceReleaseNotes>;

/** What comes next is one sentence, longer than a group's. */
export const LATER_MAX = 400;

/** Notes change while the campaign runs; once the report is sent they stay as the client received them. */
function refuseFrozen(campaign: Campaign) {
  if (campaign.state === "open") return;
  throw new Conflict({
    key: "acceptance.error.notesFrozen",
    params: { key: campaignKey(campaign.number) },
    message: `The report of ${campaignKey(campaign.number)} was sent: its release notes no longer change.`,
  });
}

/** The campaign's notes, if written. */
async function notesRowOf(ctx: OperationContext, campaign: Campaign) {
  const [row] = await ctx.db.select(acceptanceReleaseNotes, {
    where: { campaignId: campaign.id },
    limit: 1,
  });
  return row;
}

/** The team's words of an earlier campaign of the same version, which a new campaign starts from. */
async function teamNotesBefore(ctx: OperationContext, campaign: Campaign) {
  const earlier = await ctx.db.select(acceptanceCampaigns, {
    where: { projectId: campaign.projectId, version: campaign.version },
  });
  const ids = earlier.filter((row) => row.id !== campaign.id).map((row) => row.id);
  if (ids.length === 0) return undefined;
  const [row] = await ctx.db.select(acceptanceReleaseNotes, {
    where: { campaignId: ids, writtenBy: "team" },
    orderBy: [{ column: "editedAt", direction: "desc" }],
    limit: 1,
  });
  return row;
}

/**
 * What comes next, in the client's language: the change requests planned from her returns in the next version, then
 * that version's new features, joined in one sentence that names the version; null with no next version or nothing in
 * it.
 */
async function laterOf(ctx: OperationContext, campaign: Campaign) {
  const next = await nextVersion(ctx, campaign.projectId, campaign.version).catch(() => null);
  if (!next) return { later: null, laterVersion: null };
  const [returns, diff] = await Promise.all([
    ctx.db.select(acceptanceReturns, { where: { campaignId: campaign.id, class: "change" } }),
    ctx
      .call<{ changes: { title: string; change: string }[] }>("functional.diff", {
        projectId: campaign.projectId,
        from: campaign.version,
        to: next,
      })
      .catch(() => ({ changes: [] })),
  ]);
  const titles = laterTitles(
    returns.filter((row) => row.plannedIn === next).map((row) => row.title),
    diff.changes.filter((change) => change.change === "new").map((change) => change.title),
  );
  if (titles.length === 0) return { later: null, laterVersion: null };
  const joined = joinTitles(titles, ctx.t(message("acceptance.notes.and", {})));
  const later = ctx.t(
    message("acceptance.notes.laterLine", { titles: joined, count: titles.length, version: next }),
  );
  return { later: later.slice(0, LATER_MAX), laterVersion: next };
}

const GivenNotes = z.object({
  audience: z.string().trim().max(AUDIENCE_MAX).optional(),
  lines: z
    .array(z.object({ group: z.string().trim().min(1).max(100), text: z.string().max(1000) }))
    .max(100),
});

type Prepared =
  | { readonly keep: true }
  | {
      readonly keep: false;
      readonly lines: NoteLine[];
      readonly audience: string | null;
      readonly later: string | null;
      readonly laterVersion: string | null;
      readonly writtenBy: NotesAuthor;
      readonly editedBy: string | null;
    };

/** Koklo's lines and audience, or null without AI or when it failed (the rules then write every line). */
async function askNotes(ctx: OperationContext, campaign: Campaign, sources: string[]) {
  try {
    const outcome = await askKoklo(ctx, {
      module: "acceptance",
      instructions: notesInstructions,
      schema: NOTES_SCHEMA,
      request: "",
      sources,
    });
    const parsed = outcome.status === "draft" ? GivenNotes.safeParse(outcome.output) : null;
    return parsed?.success ? parsed.data : null;
  } catch (error) {
    ctx.log.warn("acceptance.writeNotes wrote the notes by the rules", {
      campaign: campaignKey(campaign.number),
      key: isKitError(error) ? error.messageKey : undefined,
    });
    return null;
  }
}

export const writeNotes = defineOperation({
  id: "acceptance.writeNotes",
  summary: `Koklo writes the release notes of the acceptance campaign of the version the app follows (KO-1008): one plain sentence per group of the signed version (${NOTE_LINE_MAX} characters at most, never a feature, ticket or scenario number: a line that fails is written from the group's description as the client signed it), whom they are for, and what comes next (the change requests planned from her returns and the next version's new features). On the screen and over MCP, Koklo writes them with the organization's AI, the rules without it; Koklo in its conversation (and a local agent) passes its own \`notes\`. Notes already written are kept unless \`rewrite\` is true, and a new campaign starts from the team's edited words of an earlier one. Refused before a campaign is open and once the report was sent (acceptance.error.notesFrozen). The agency's, not the Designer's (acceptance.manage).`,
  permission: "acceptance.manage",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    rewrite: z.boolean().optional(),
    notes: GivenNotes.optional(),
  }),
  output: z.object({
    written: z.boolean(),
    writtenBy: z.enum(NOTES_AUTHORS),
    lines: z.number().int(),
  }),
  // Koklo's model runs here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<Prepared> {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    if (!input.rewrite && !input.notes) {
      if (await notesRowOf(ctx, campaign)) return { keep: true };
      const team = await teamNotesBefore(ctx, campaign);
      if (team) {
        return {
          keep: false,
          lines: [...team.lines],
          audience: team.audience ?? null,
          later: team.later ?? null,
          laterVersion: team.laterVersion ?? null,
          writtenBy: "team",
          editedBy: team.editedBy ?? null,
        };
      }
    }
    const [groups, client] = await Promise.all([
      signedGroups(ctx, campaign.projectId, campaign.version),
      clientOf(ctx, campaign.projectId),
    ]);
    const given =
      input.notes ??
      (await askNotes(ctx, campaign, [...trialSources(groups), JSON.stringify({ client })]));
    const { lines, worded } = notesOf(groups, given?.lines ?? null);
    const later = await laterOf(ctx, campaign);
    return {
      keep: false,
      lines,
      audience: audienceOf(given?.audience),
      ...later,
      writtenBy: worded ? "koklo" : "rules",
      editedBy: null,
    };
  },
  async run({ input, ctx, prepared }) {
    const made = prepared as Prepared;
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    const row = await notesRowOf(ctx, campaign);
    if (made.keep && row) {
      return {
        written: false,
        writtenBy: row.writtenBy as NotesAuthor,
        lines: row.lines.length,
      };
    }
    if (made.keep) {
      // Removed meanwhile: nothing to keep, ask again.
      throw new Conflict({ key: "acceptance.error.notesChanged", message: "The notes changed." });
    }
    const values = {
      lines: made.lines,
      audience: made.audience,
      later: made.later,
      laterVersion: made.laterVersion,
      writtenBy: made.writtenBy,
      writtenAt: new Date(),
      editedBy: made.editedBy,
      editedAt: made.writtenBy === "team" ? new Date() : null,
    };
    if (row) await ctx.db.update(acceptanceReleaseNotes, { id: row.id }, values);
    else {
      await ctx.db.insert(acceptanceReleaseNotes, {
        projectId: campaign.projectId,
        campaignId: campaign.id,
        ...values,
      });
    }
    await ctx.emit("acceptance.changed", {});
    return { written: true, writtenBy: made.writtenBy, lines: made.lines.length };
  },
  log: ({ output }) =>
    output.written ? message("acceptance.log.notesWritten", { by: output.writtenBy }) : null,
});

export const editNotes = defineOperation({
  id: "acceptance.editNotes",
  summary: `The team edits the release notes of the acceptance campaign of the version the app follows by hand (KO-1008; Modifier): one sentence per group of the campaign (\`lines\`, each group once, ${NOTE_LINE_MAX} characters at most), and what comes next (\`later\`, ${LATER_MAX} characters at most; null or empty for nothing). The notes then read "revues par" the editor, and Koklo rewrites them only when asked (acceptance.writeNotes with \`rewrite\`). Refused before a campaign is open, once the report was sent (acceptance.error.notesFrozen) and when the lines do not name each group once (acceptance.error.notesGroups). The agency's, not the Designer's (acceptance.manage).`,
  permission: "acceptance.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    lines: z
      .array(
        z.object({
          group: z.string().trim().min(1).max(100),
          text: z.string().trim().min(1).max(NOTE_LINE_MAX),
        }),
      )
      .max(100),
    later: z.string().trim().max(LATER_MAX).nullable().optional(),
  }),
  output: z.object({ lines: z.number().int(), writtenBy: z.literal("team") }),
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    refuseFrozen(campaign);
    const ids = campaign.groups.map((group) => group.id);
    const named = input.lines.map((line) => line.group);
    if (named.length !== ids.length || ids.some((id) => !named.includes(id))) {
      throw new Invalid({
        key: "acceptance.error.notesGroups",
        params: { count: ids.length },
        message: `The notes hold one line for each of the ${ids.length} groups, each once.`,
      });
    }
    const lines = ids.map((id) => ({
      group: id,
      text: input.lines.find((line) => line.group === id)?.text ?? "",
    }));
    const row = await notesRowOf(ctx, campaign);
    const later = input.later ? input.later : null;
    const values = {
      lines,
      later,
      writtenBy: "team",
      editedBy: actorId(ctx),
      editedAt: new Date(),
    };
    if (row) {
      await ctx.db.update(acceptanceReleaseNotes, { id: row.id }, values);
    } else {
      await ctx.db.insert(acceptanceReleaseNotes, {
        projectId: campaign.projectId,
        campaignId: campaign.id,
        laterVersion: null,
        writtenAt: new Date(),
        ...values,
      });
    }
    await ctx.emit("acceptance.changed", {});
    return { lines: lines.length, writtenBy: "team" as const };
  },
  log: ({ output }) => message("acceptance.log.notesEdited", { count: output.lines }),
});

const NotesOut = z.object({
  lines: z.array(z.object({ group: z.string(), title: z.string(), text: z.string() })),
  /** Whom they are for (`Marie et l’équipe du salon`); null when Koklo did not say it. */
  audience: z.string().nullable(),
  later: z.string().nullable(),
  writtenBy: z.enum(NOTES_AUTHORS),
  /** The team member who edited them last (a display name), and when; null before an edit or once erased. */
  editedBy: z.string().nullable(),
  editedAt: z.string().nullable(),
  writtenAt: z.string(),
});

/** The notes as the pages read them: each line with its group's title, in the campaign's order. */
function notesOut(campaign: Campaign, row: NotesRow, editor: string | null) {
  return {
    lines: campaign.groups.flatMap((group) => {
      const line = row.lines.find((candidate) => candidate.group === group.id);
      return line ? [{ group: group.id, title: group.title, text: line.text }] : [];
    }),
    audience: row.audience ?? null,
    later: row.later ?? null,
    writtenBy: row.writtenBy as NotesAuthor,
    editedBy: editor,
    editedAt: row.editedAt?.toISOString() ?? null,
    writtenAt: row.writtenAt.toISOString(),
  };
}

const ReadNotesOut = z.object({
  campaign: CampaignOut,
  /** The client's first name (`Marie`), for whom they are when Koklo did not say it. */
  client: z.string().nullable(),
  notes: NotesOut.nullable(),
  /** Whether the person writes and edits them (`acceptance.manage`), the campaign open. */
  canEdit: z.boolean(),
});
export type NotesRead = z.infer<typeof ReadNotesOut>;

export const readNotes = defineOperation({
  id: "acceptance.notes",
  summary:
    "The release notes of the acceptance campaign of the version the app follows (KO-1008): one sentence per group (its id, title and sentence, in the campaign's order), whom they are for, what comes next (null for nothing), who wrote them (koklo, rules, or team once edited) and the team member who edited them last; null before they are written (acceptance.writeNotes). Whether the person may write and edit them. Refused before a campaign is open (acceptance.error.noCampaign). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: ReadNotesOut,
  async run({ input, ctx }) {
    const campaign = await campaignOf(ctx, input.projectId, input.versionId);
    const [row, client, canManage] = await Promise.all([
      notesRowOf(ctx, campaign),
      clientOf(ctx, campaign.projectId),
      ctx.can("acceptance.manage"),
    ]);
    const names = row?.editedBy
      ? await ctx.people.names([row.editedBy])
      : new Map<string, string>();
    const editor = row?.editedBy ? (names.get(row.editedBy) ?? null) : null;
    return {
      campaign: campaignOut(campaign),
      client,
      notes: row ? notesOut(campaign, row, editor) : null,
      canEdit: canManage && campaign.state === "open",
    };
  },
});
