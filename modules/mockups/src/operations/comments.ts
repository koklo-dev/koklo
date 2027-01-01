/**
 * The words the client pins on a screen and the team's answers (KO-809, boards FinMaquettesAvis and FinMarieEcran): on
 * her screen page she touches an element of the mockup, or a point where no element is, and leaves a word
 * (`mockups.comment`); it stays there as a numbered pin. The team reads the threads in the Mockups app's Avis tab
 * (`mockups.comments`), answers (`mockups.reply`, she is told in her bell and reads the answer under her word) and marks
 * a thread resolved (`mockups.resolveComment`). She writes in her own space, the team in the project's: every query
 * names the organization, the project and the screen (as her change requests, KO-808).
 */
import {
  Conflict,
  defineOperation,
  Invalid,
  MAX_CLIENT_CHANGE_LENGTH,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { mockupsComments } from "../db/tables.ts";
import { type CommentRow, holdsKey, threadsOf } from "../domain/comments.ts";
import { sanitizeDocument } from "../domain/sanitize.ts";
import type { MockupData } from "../domain/save.ts";
import { SUPPORT_IDS, type SupportId } from "../domain/screens.ts";
import { DOCUMENT_KIND, documentKeyOf, MOCKUP_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import {
  cleanWords,
  clientOnly,
  herScreen,
  refuseStale,
  shownSupports,
  storedMockup,
  teamPath,
} from "./client.ts";
import { ScreenId } from "./drawings.ts";
import { clientScreenPath } from "./send.ts";

const Support = z.enum(SUPPORT_IDS);

/** An element's `data-k` as the format allows it. */
const ElementKey = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9_.:-]+$/);

/** A word or an answer as it is written: plain text, as her change requests. */
const Words = z.string().max(MAX_CLIENT_CHANGE_LENGTH).transform(cleanWords);

const emptyWords = () =>
  new Invalid({ key: "mockups.error.commentEmpty", message: "The word is empty." });

/** Whether the caller works on the project (the agency) rather than being its client. */
const isTeam = (ctx: OperationContext) => ctx.can("team.members");

/** Every row of the screen, the client's and the team's, whatever space wrote it. */
async function rowsOf(ctx: OperationContext, screenId: string) {
  if (!ctx.projectId) return [];
  return ctx.db.unscoped().select(mockupsComments, {
    where: { organizationId: ctx.organizationId, projectId: ctx.projectId, screen: screenId },
  });
}

type Row = RowOf<typeof mockupsComments>;

const asComment = (row: Row): CommentRow => ({
  id: row.id,
  revision: row.revision,
  kind: row.kind,
  support: row.support ?? null,
  elementKey: row.elementKey ?? null,
  point: row.point ?? null,
  authorId: row.authorId ?? null,
  text: row.text,
  parentId: row.parentId ?? null,
  resolvedAt: row.resolvedAt ?? null,
  resolvedBy: row.resolvedBy ?? null,
  createdAt: row.createdAt,
});

/** The current revision's documents, sanitized as they are shown, per support. */
async function currentDocuments(
  ctx: OperationContext,
  screenId: string,
  data: MockupData | null,
): Promise<Map<SupportId, string>> {
  const out = new Map<SupportId, string>();
  if (!data) return out;
  const keys = new Map(data.supports.map((support) => [documentKeyOf(screenId, support), support]));
  for (const item of await ctx.spec.list(DOCUMENT_KIND)) {
    const support = keys.get(item.key);
    if (!support) continue;
    const clean = sanitizeDocument(String(item.data.html ?? ""));
    if (clean.ok) out.set(support, clean.html);
  }
  return out;
}

const Said = z.object({
  id: z.uuid(),
  text: z.string(),
  at: z.string(),
  /** Who wrote it: a display name, null for a former member. */
  author: z.string().nullable(),
  /** Whether the caller wrote it. */
  mine: z.boolean(),
});

export const CommentsOut = z.object({
  screen: z.string(),
  /** The current revision; null while the screen is not drawn. */
  revision: z.number().int().nullable(),
  /**
   * The pinned words, numbered in the order they were written ("point 1"), each with its answers, oldest first.
   * `current`: it shows on the current revision (pinned on it, or on an element the current revision still draws);
   * else it stays on its revision, listed `Sur une version précédente`.
   */
  threads: z.array(
    Said.extend({
      number: z.number().int(),
      revision: z.number().int(),
      support: Support,
      /** The element's `data-k`, or null for a point. */
      element: z.string().nullable(),
      /** Where on the support's page, in its own px, when no element is there. */
      point: z.object({ x: z.number(), y: z.number() }).nullable(),
      current: z.boolean(),
      resolved: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
      replies: z.array(Said),
    }),
  ),
  /** The caller may pin a word now: the client, on a screen that waits for her opinion. */
  canPin: z.boolean(),
  /** The caller may answer and resolve: the team, with design.write. */
  canAnswer: z.boolean(),
});
export type CommentsRead = z.infer<typeof CommentsOut>;

export const listComments = defineOperation({
  id: "mockups.comments",
  summary:
    'Reads the words the client pinned on a screen\'s mockup and the team\'s answers (KO-809, the Mockups app\'s Avis tab, and under her words on her screen page): each thread is numbered in the order the words were written ("point 1"), pinned on a revision, a support (phone, desktop, tablet) and an element (its data-k) or a point of the page in its own px, with its author, when, whether it is resolved and by whom, and its answers oldest first. current says whether it shows on the current revision: pinned on it, or on an element the current revision still draws on that support; the others stay on their revision ("Sur une version précédente"). canPin: the caller may pin a word now (mockups.comment, the client while the screen waits for her); canAnswer: the caller may answer (mockups.reply) and resolve (mockups.resolveComment), the team. The changes the client asked are read with mockups.mockup. The client reads only a screen sent to her.',
  permission: "design.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), screenId: ScreenId }),
  output: CommentsOut,
  async run({ input, ctx }) {
    const team = await isTeam(ctx);
    let canPin = false;
    let data: MockupData | null;
    if (team) {
      const stored = (await ctx.spec.list(MOCKUP_KIND)).find((item) => item.key === input.screenId);
      data = stored ? (stored.data as unknown as MockupData) : null;
    } else {
      const { read, screen } = await herScreen(ctx, input.screenId);
      data = (await storedMockup(ctx, input.screenId)).data;
      canPin = read.canValidate && screen.state === "to_validate";
    }
    const canAnswer = team && (await ctx.can("design.write"));
    const [rows, documents] = await Promise.all([
      rowsOf(ctx, input.screenId),
      currentDocuments(ctx, input.screenId, data),
    ]);
    const threads = threadsOf(rows.map(asComment), data?.revision ?? null, documents);
    const people = [
      ...new Set(
        threads.flatMap((thread) => [
          ...(thread.root.authorId ? [thread.root.authorId] : []),
          ...(thread.root.resolvedBy ? [thread.root.resolvedBy] : []),
          ...thread.replies.flatMap((reply) => (reply.authorId ? [reply.authorId] : [])),
        ]),
      ),
    ];
    const names = people.length > 0 ? await ctx.people.names(people) : new Map<string, string>();
    const caller = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const said = (row: CommentRow) => ({
      id: row.id,
      text: row.text,
      at: row.createdAt.toISOString(),
      author: (row.authorId && names.get(row.authorId)) || null,
      mine: row.authorId !== null && row.authorId === caller,
    });
    return {
      screen: input.screenId,
      revision: data?.revision ?? null,
      threads: threads.flatMap((thread) => {
        const support = Support.safeParse(thread.root.support);
        if (!support.success) return [];
        const { root } = thread;
        return [
          {
            ...said(root),
            number: thread.number,
            revision: root.revision,
            support: support.data,
            element: root.elementKey,
            point: root.point ? { x: root.point.x, y: root.point.y } : null,
            current: thread.current,
            resolved: root.resolvedAt
              ? {
                  at: root.resolvedAt.toISOString(),
                  by: (root.resolvedBy && names.get(root.resolvedBy)) || null,
                }
              : null,
            replies: thread.replies.map(said),
          },
        ];
      }),
      canPin,
      canAnswer,
    };
  },
});

export const pinComment = defineOperation({
  id: "mockups.comment",
  summary:
    'The client pins a word on a screen the team sent her (KO-809, her screen page in "Votre projet" › "Les écrans"): on the revision she reads, on one of the supports she validates on, on an element of its page (its data-k, when she touched one) or on a point of the page in its own px (where no element is), in her own words (plain text up to 2000 characters). It stays there as a numbered pin; the team reads it in the Mockups app\'s Avis tab (mockups.comments) and is told in their bell. The screen stays with her: validating it or asking for a change are mockups.validate and mockups.requestChange. Only the client side pins, in her own name. Refused for a screen that no longer waits for her, a support or an element the revision does not draw, an empty word, or when the revision she read is no longer the current one.',
  permission: "design.validate",
  effect: "write",
  input: z
    .object({
      projectId: z.uuid(),
      screenId: ScreenId,
      /** The revision she read (`mockups.clientScreen`): a newer one refuses the word. */
      revision: z.number().int().min(1),
      support: Support,
      element: ElementKey.optional(),
      point: z
        .object({ x: z.number().min(0).max(10_000), y: z.number().min(0).max(100_000) })
        .optional(),
      text: Words,
    })
    .refine((value) => (value.element === undefined) !== (value.point === undefined), {
      message: "A word is pinned on an element or on a point, one of them.",
    }),
  output: z.object({ id: z.uuid(), number: z.number().int(), at: z.string() }),
  async run({ input, ctx }) {
    const userId = await clientOnly(ctx, "Pinning a word on a screen");
    if (input.text === "") throw emptyWords();
    const { read, screen } = await herScreen(ctx, input.screenId);
    if (!read.canValidate || screen.state !== "to_validate") {
      throw new Conflict({
        key: "mockups.error.commentClosed",
        message: `${input.screenId} no longer waits for the client's opinion.`,
      });
    }
    const { data } = await storedMockup(ctx, input.screenId);
    refuseStale(data, input.revision);
    if (!shownSupports(data, read.validatesOn).includes(input.support)) {
      throw new Invalid({
        key: "mockups.error.noSupport",
        message: `${input.screenId} is not shown to the client on ${input.support}.`,
      });
    }
    if (input.element !== undefined) {
      const html = (await currentDocuments(ctx, input.screenId, data)).get(input.support);
      if (!html || !holdsKey(html, input.element)) {
        throw new Invalid({
          key: "mockups.error.noElement",
          params: { element: input.element, id: input.screenId },
          message: `No element ${input.element} on ${input.support}.`,
        });
      }
    }
    if (ctx.spaceId === null) throw new Error("A word is written in the caller's space.");
    const before = (await rowsOf(ctx, input.screenId)).filter(
      (row) => row.kind === "word" && !row.parentId,
    ).length;
    const row = await ctx.db.unscoped().insert(mockupsComments, {
      organizationId: ctx.organizationId,
      spaceId: ctx.spaceId,
      projectId: input.projectId,
      screen: input.screenId,
      revision: data.revision,
      kind: "word",
      support: input.support,
      elementKey: input.element ?? null,
      point: input.point ?? null,
      authorId: userId,
      text: input.text,
    });
    await ctx.emit("mockups.commentsChanged", {
      screen: input.screenId,
      comment: row.id,
      change: "pinned",
    });
    const person = (await ctx.people.names([userId])).get(userId)?.split(/\s+/)[0] ?? "";
    await ctx.people.notify({
      to: { holding: "design.write" },
      app: "mockups",
      path: teamPath(input.screenId),
      message: message("mockups.notice.commented", {
        person,
        named: person === "" ? "no" : "yes",
        title: screen.title,
      }),
      detail: message("mockups.notice.commentedDetail", { screen: input.screenId }),
    });
    return { id: row.id, number: before + 1, at: row.createdAt.toISOString() };
  },
  log: ({ input }) => message("mockups.log.commented", { screen: input.screenId }),
});

/** A pinned word of the project (not an answer, not a change request), or why not. */
async function threadRoot(ctx: OperationContext, id: string): Promise<Row> {
  const [row] = await ctx.db.unscoped().select(mockupsComments, {
    where: { organizationId: ctx.organizationId, projectId: ctx.projectId ?? "", id },
  });
  if (!row || row.kind !== "word" || row.parentId) {
    throw new NotFound({
      key: "mockups.error.noComment",
      message: `No word ${id} on this project.`,
    });
  }
  return row;
}

/** The screen's title as the Design names it, for her bell; the id when it cannot be read. */
async function titleOf(ctx: OperationContext, screenId: string): Promise<string> {
  try {
    const read = await ctx.call<{ screens: readonly { id: string; title: string }[] }>(
      "design.screens",
      { projectId: ctx.projectId },
    );
    return read.screens.find((screen) => screen.id === screenId)?.title ?? screenId;
  } catch {
    return screenId;
  }
}

export const replyComment = defineOperation({
  id: "mockups.reply",
  summary:
    "The team answers a word the client pinned on a screen (KO-809, \"Répondre\" in the Mockups app's Avis tab), in plain text up to 2000 characters: the answer joins the word's thread (mockups.comments), the client reads it under her word on her screen page and is told in her bell. The agency's, with design.write. Refused for a word that does not exist on the project (an answer or a change request is not a word) or an empty answer.",
  permission: "design.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), commentId: z.uuid(), text: Words }),
  output: z.object({ id: z.uuid(), at: z.string(), screen: z.string() }),
  async run({ input, ctx }) {
    if (input.text === "") throw emptyWords();
    const root = await threadRoot(ctx, input.commentId);
    if (ctx.spaceId === null) throw new Error("An answer is written in the caller's space.");
    const row = await ctx.db.unscoped().insert(mockupsComments, {
      organizationId: ctx.organizationId,
      spaceId: ctx.spaceId,
      projectId: input.projectId,
      screen: root.screen,
      revision: root.revision,
      kind: "word",
      support: root.support ?? null,
      authorId: ctx.actor.kind === "system" ? null : ctx.actor.userId,
      text: input.text,
      parentId: root.id,
    });
    await ctx.emit("mockups.commentsChanged", {
      screen: root.screen,
      comment: root.id,
      change: "replied",
    });
    if (root.authorId) {
      const by = ctx.actor.kind === "system" ? null : ctx.actor.userId;
      const person = by ? ((await ctx.people.names([by])).get(by)?.split(/\s+/)[0] ?? "") : "";
      // Only the client side holds design.validate: she is told, and only her, about her own word.
      await ctx.people.notify({
        to: { holding: "design.validate", userIds: [root.authorId] },
        app: "idea",
        path: clientScreenPath(root.screen),
        message: message("mockups.notice.replied", {
          person,
          named: person === "" ? "no" : "yes",
          title: await titleOf(ctx, root.screen),
        }),
        detail: message("mockups.notice.sentDetail", {}),
      });
    }
    return { id: row.id, at: row.createdAt.toISOString(), screen: root.screen };
  },
  log: ({ output }) => message("mockups.log.replied", { screen: output.screen }),
});

export const resolveComment = defineOperation({
  id: "mockups.resolveComment",
  summary:
    "The team marks a thread of the client's pinned words resolved, or open again (KO-809, the Mockups app's Avis tab): a resolved thread stays listed with who resolved it and when, and its pin shows greyed. The agency's, with design.write. Refused for a word that does not exist on the project.",
  permission: "design.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    commentId: z.uuid(),
    /** False opens it again. */
    resolved: z.boolean().default(true),
  }),
  output: z.object({
    id: z.uuid(),
    screen: z.string(),
    resolved: z.boolean(),
    changed: z.boolean(),
  }),
  async run({ input, ctx }) {
    const root = await threadRoot(ctx, input.commentId);
    if (Boolean(root.resolvedAt) === input.resolved) {
      return { id: root.id, screen: root.screen, resolved: input.resolved, changed: false };
    }
    await ctx.db.unscoped().update(
      mockupsComments,
      { organizationId: ctx.organizationId, projectId: root.projectId, id: root.id },
      input.resolved
        ? {
            resolvedAt: new Date(),
            resolvedBy: ctx.actor.kind === "system" ? null : ctx.actor.userId,
          }
        : { resolvedAt: null, resolvedBy: null },
    );
    await ctx.emit("mockups.commentsChanged", {
      screen: root.screen,
      comment: root.id,
      change: input.resolved ? "resolved" : "reopened",
    });
    return { id: root.id, screen: root.screen, resolved: input.resolved, changed: true };
  },
  log: ({ output }) =>
    output.changed
      ? message(output.resolved ? "mockups.log.resolved" : "mockups.log.reopened", {
          screen: output.screen,
        })
      : null,
});
