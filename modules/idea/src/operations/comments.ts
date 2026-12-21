import {
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
  RateLimited,
  type RowOf,
  z,
} from "@koklo/kit";
import { ideaComments } from "../db/tables.ts";
import {
  COMMENT_PAGES,
  COMMENT_RATE,
  COMMENT_SIDES,
  COMMENT_STATUSES,
  type CommentSide,
  cleanCommentBody,
  MAX_COMMENT_LENGTH,
  secondsUntilAllowed,
} from "../domain/comments.ts";
import { type IdeaPageId, pageMessageKey, routeOfPage } from "../domain/pages.ts";
import { message } from "../messages.ts";
import { latestVersion } from "./shared.ts";

type Comment = RowOf<typeof ideaComments>;

/** The number of messages the read gives at most (a project's idea holds a handful). */
const READ_LIMIT = 500;

const Body = z.string().max(MAX_COMMENT_LENGTH);

const CommentOut = z.object({
  id: z.uuid(),
  /** The comment that opens the thread, for a message inside it; null for the comment itself. */
  parentId: z.uuid().nullable(),
  page: z.string(),
  body: z.string(),
  side: z.enum(COMMENT_SIDES),
  status: z.enum(COMMENT_STATUSES),
  createdAt: z.string(),
  /** Written by the caller. */
  mine: z.boolean(),
  /** The author's display name, never an address; null when the person has no name or was erased. */
  author: z.string().nullable(),
});
export type CommentView = z.infer<typeof CommentOut>;

/**
 * The comments table across the spaces of the organization. The client side reads and writes rows that live in the
 * project's space, which her own spaces do not include: every query below names the organization and the project of
 * the call (checked by the platform before `run`) and, for a client, her own threads.
 */
const commentsOf = (ctx: OperationContext) => ctx.db.unscoped();

function projectOf(ctx: OperationContext): { organizationId: string; projectId: string } {
  if (ctx.projectId === null) throw new Error("The idea's comments are about a project.");
  return { organizationId: ctx.organizationId, projectId: ctx.projectId };
}

function personOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") {
    throw new Forbidden({ message: "Comments are written by people." });
  }
  return ctx.actor.userId;
}

/** The space the project lives in: a comment is a row of that space, so a call without one is a bug, not a case. */
function spaceOf(ctx: OperationContext): string {
  if (ctx.spaceId === null)
    throw new Error("The idea's comments are written in a project's space.");
  return ctx.spaceId;
}

/**
 * Refuses a person who wrote too much on this project lately (per person and project, KO-026's rules for notices). The
 * count and the insert that follows it are serialised by a lock per author and project, so two calls at once cannot
 * both read the same count and slip past the limit.
 */
async function checkRate(ctx: OperationContext, userId: string, side: CommentSide): Promise<void> {
  const { organizationId, projectId } = projectOf(ctx);
  const db = commentsOf(ctx);
  const rate = COMMENT_RATE[side];
  // Another call of hers on this project is being written: it is counted when it commits, so this one waits its turn.
  if (!(await db.tryLock(`idea-comments:${projectId}:${userId}`))) {
    throw new RateLimited({
      retryAfterSeconds: 1,
      key: "idea.error.commentRate",
      message: "Another comment of hers on this project is being written",
    });
  }
  const recent = await db.select(ideaComments, {
    where: { organizationId, projectId, authorId: userId, side },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: rate.dayLimit,
  });
  const wait = secondsUntilAllowed(
    recent.map((row) => row.createdAt),
    new Date(),
    rate,
  );
  if (wait > 0) {
    throw new RateLimited({
      retryAfterSeconds: wait,
      key: "idea.error.commentRate",
      message: "Too many comments on this project in a short time",
    });
  }
}

function bodyOf(raw: string): string {
  const body = cleanCommentBody(raw);
  if (body === "") {
    throw new Invalid({ key: "idea.error.commentEmpty", message: "The comment is empty" });
  }
  return body;
}

/** The comment that opens a thread, in the call's project; anything else is not found (another project included). */
async function threadRoot(ctx: OperationContext, id: string): Promise<Comment> {
  const { organizationId, projectId } = projectOf(ctx);
  const [row] = await commentsOf(ctx).select(ideaComments, {
    where: { id, organizationId, projectId },
    limit: 1,
  });
  if (!row) throw new NotFound();
  if (row.parentId === null) return row;
  const [root] = await commentsOf(ctx).select(ideaComments, {
    where: { id: row.parentId, organizationId, projectId },
    limit: 1,
  });
  if (!root) throw new NotFound();
  return root;
}

const pageKey = (page: string) => pageMessageKey(page as IdeaPageId);

export const commentIdea = defineOperation({
  id: "idea.comment",
  summary:
    "Writes a comment to the team on a page of the published idea (the need, who it is for, the goals), or a follow-up in a thread the caller opened. It goes to the team as a whole, never to a named person, and tells them in their bell. Only the client side can write it, in her own words: nobody of the agency, and no agent of an agency member, can write it for her. Plain text up to 2000 characters, at most 5 every 10 minutes and 30 a day on a project. Refused while the idea is not published.",
  permission: "idea.comment",
  input: z.object({
    projectId: z.uuid(),
    page: z.enum(COMMENT_PAGES),
    // Cleaned as the input is read, so the card that asks for her click shows the very text that is posted.
    body: Body.transform(cleanCommentBody),
    /** The caller's own comment, to continue its thread. */
    inReplyTo: z.uuid().optional(),
  }),
  output: z.object({ id: z.uuid(), status: z.enum(COMMENT_STATUSES), createdAt: z.string() }),
  // It tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  async run({ input, ctx }) {
    const userId = personOf(ctx);
    // The agency never speaks as the client, whatever grants a person holds besides.
    if (await ctx.can("idea.write")) {
      throw new Forbidden({ key: "idea.error.clientOnly", message: "Comments are the client's" });
    }
    const body = bodyOf(input.body);
    const frozen = await latestVersion(ctx);
    if (!frozen) {
      throw new Conflict({ key: "idea.error.notPublished", message: "The idea is not published" });
    }
    if (!frozen.pages.some((page) => page.id === input.page)) {
      throw new Invalid({ key: "idea.error.pageNotShared", message: "This page is not shared" });
    }
    const { organizationId, projectId } = projectOf(ctx);
    let root: Comment | undefined;
    if (input.inReplyTo) {
      root = await threadRoot(ctx, input.inReplyTo);
      if (root.authorId !== userId || root.side !== "client" || root.page !== input.page) {
        throw new NotFound();
      }
    }
    await checkRate(ctx, userId, "client");
    const db = commentsOf(ctx);
    const row = await db.insert(ideaComments, {
      organizationId,
      spaceId: spaceOf(ctx),
      projectId,
      page: input.page,
      authorId: userId,
      side: "client",
      body,
      status: "open",
      ...(root ? { parentId: root.id } : {}),
    });
    if (root)
      await db.update(ideaComments, { id: root.id, organizationId, projectId }, { status: "open" });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    await ctx.people.notify({
      to: { holding: "idea.write" },
      app: "idea",
      path: routeOfPage(input.page),
      message: message("idea.notification.commented", {
        person,
        named: person === "" ? "no" : "yes",
        page: pageKey(input.page),
      }),
      detail: message("idea.notification.commentedDetail", { page: pageKey(input.page) }),
    });
    return { id: row.id, status: "open" as const, createdAt: row.createdAt.toISOString() };
  },
  log: ({ input }) => message("idea.log.commented", { page: pageKey(input.page) }),
});

export const replyComment = defineOperation({
  id: "idea.replyComment",
  summary:
    "Answers a client's comment on the idea. The answer is signed with the display name of the person who writes it (never an address) and is shown to the client in her thread; she is told in her bell. Any message of the thread can be named: the answer goes to the thread. Plain text up to 2000 characters, at most 20 every 10 minutes and 200 a day on a project.",
  permission: "idea.write",
  input: z.object({ projectId: z.uuid(), commentId: z.uuid(), body: Body }),
  output: z.object({ id: z.uuid(), status: z.enum(COMMENT_STATUSES), createdAt: z.string() }),
  // It tells the client: from an agent, a person confirms it first.
  effect: "irreversible",
  async run({ input, ctx }) {
    const userId = personOf(ctx);
    const body = bodyOf(input.body);
    const root = await threadRoot(ctx, input.commentId);
    if (root.side !== "client") throw new NotFound();
    await checkRate(ctx, userId, "team");
    const { organizationId, projectId } = projectOf(ctx);
    const db = commentsOf(ctx);
    const row = await db.insert(ideaComments, {
      organizationId,
      spaceId: root.spaceId,
      projectId,
      page: root.page,
      authorId: userId,
      side: "team",
      body,
      status: "answered",
      parentId: root.id,
    });
    await db.update(
      ideaComments,
      { id: root.id, organizationId, projectId },
      { status: "answered" },
    );
    if (root.authorId) {
      const names = await ctx.people.names([userId]);
      await ctx.people.notify({
        // She is told only while she still reads the project (unshared, she is not).
        to: { holding: "idea.read", userIds: [root.authorId] },
        app: "idea",
        path: routeOfPage(root.page as IdeaPageId),
        message: message("idea.notification.answered", {
          person: names.get(userId) ?? "",
          named: names.has(userId) ? "yes" : "no",
          page: pageKey(root.page),
        }),
        detail: message("idea.notification.answeredDetail", { page: pageKey(root.page) }),
      });
    }
    return { id: row.id, status: "answered" as const, createdAt: row.createdAt.toISOString() };
  },
  log: ({ output }) => message("idea.log.replied", { status: output.status }),
});

/** Oldest first, the order a thread is read in. */
const oldestFirst = (a: Comment, b: Comment) =>
  a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

const NEWEST_FIRST = [
  { column: "createdAt", direction: "desc" },
  { column: "id", direction: "desc" },
] as const;

/**
 * The comments the actor may see: all for the team, only her own threads for a client. A project that holds more than
 * `READ_LIMIT` messages gives the newest ones (the old ones are the ones to drop), shown oldest first.
 */
async function visibleComments(
  ctx: OperationContext,
  canReply: boolean,
  page: { page?: string },
): Promise<Comment[]> {
  const { organizationId, projectId } = projectOf(ctx);
  const db = commentsOf(ctx);
  if (canReply) {
    const rows = await db.select(ideaComments, {
      where: { organizationId, projectId, ...page },
      orderBy: [...NEWEST_FIRST],
      limit: READ_LIMIT,
    });
    return rows.sort(oldestFirst);
  }
  // The client side: her own threads, and nothing else of the project's.
  const roots = await db.select(ideaComments, {
    where: {
      organizationId,
      projectId,
      authorId: personOf(ctx),
      side: "client",
      parentId: null,
      ...page,
    },
    orderBy: [...NEWEST_FIRST],
    limit: READ_LIMIT,
  });
  const answers =
    roots.length === 0
      ? []
      : await db.select(ideaComments, {
          where: { organizationId, projectId, parentId: roots.map((root) => root.id) },
          orderBy: [...NEWEST_FIRST],
          limit: READ_LIMIT,
        });
  return [...roots, ...answers].sort(oldestFirst);
}

export const listComments = defineOperation({
  id: "idea.comments",
  summary:
    "Gives the comments on the project's idea, oldest first, with their answers. The team sees every comment; the client side sees only her own comments and the answers in her threads, each answer signed with its author's display name (never an address). Also says whether the caller can comment (the client) or answer (the team), and the agency's name.",
  permission: "idea.read",
  input: z.object({ projectId: z.uuid(), page: z.enum(COMMENT_PAGES).optional() }),
  output: z.object({
    comments: z.array(CommentOut),
    /** The agency's name, for "L'équipe d'… reçoit votre demande". */
    agency: z.string(),
    canComment: z.boolean(),
    canReply: z.boolean(),
  }),
  effect: "read",
  async run({ input, ctx }) {
    const [canReply, canCommentHere, frozen] = await Promise.all([
      ctx.can("idea.write"),
      ctx.can("idea.comment"),
      latestVersion(ctx),
    ]);
    const page = input.page ? { page: input.page } : {};
    const rows = await visibleComments(ctx, canReply, page);
    const [names, agency] = await Promise.all([
      ctx.people.names(rows.flatMap((row) => (row.authorId ? [row.authorId] : []))),
      ctx.people.organizationName(),
    ]);
    const me = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    return {
      comments: rows.map((row) => ({
        id: row.id,
        parentId: row.parentId,
        page: row.page,
        body: row.body,
        side: row.side as CommentSide,
        status: row.status as "open" | "answered",
        createdAt: row.createdAt.toISOString(),
        mine: row.authorId !== null && row.authorId === me,
        author: row.authorId ? (names.get(row.authorId) ?? null) : null,
      })),
      agency,
      canComment: canCommentHere && frozen !== undefined,
      canReply,
    };
  },
});
