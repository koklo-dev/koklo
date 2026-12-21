import { defineTable, person, type TableRef, text, uuid } from "@koklo/kit";
import { COMMENT_SIDES, COMMENT_STATUSES } from "../domain/comments.ts";

/**
 * The client's comments on the published idea, and the answers to them (KO-307). A row is one message: a comment on a
 * page, or a message in the thread under it (`parentId` names the comment that opens the thread). Rows live in the
 * project's space; the client side reaches them only through the idea's operations, which filter by project and by
 * author, never through a space she does not belong to.
 */
export const ideaComments = defineTable(
  "idea_comments",
  {
    projectId: uuid(),
    /** The idea page the comment is about (`pour-qui`): one of the pages the client side reads. */
    page: text(),
    /** Who wrote it; null once the person was erased (shown as a former member). */
    authorId: person().optional(),
    /** Which side wrote it: `client` or `team`. Decided by the operation used, never by the input. */
    side: text(),
    /** Plain text, as written. It is never read as HTML. */
    body: text(),
    /**
     * Where the thread stands, kept on the comment that opens it: `open` (the team has not answered since the client's
     * last message) or `answered` (it has: her turn). The messages of a thread carry the state they were written in.
     */
    status: text(),
    /** The comment that opens the thread, for a message inside it; null for the comment itself. */
    parentId: uuid()
      .optional()
      .references((): TableRef => ideaComments),
  },
  {
    indexes: [
      { columns: ["projectId", "createdAt"] },
      { columns: ["authorId", "projectId", "createdAt"] },
      // The threads of a project: the answers under a comment.
      { columns: ["organizationId", "projectId", "parentId"] },
    ],
    // Only the two sides and the two states exist (the constants of `domain/comments.ts`).
    checks: [
      { column: "side", oneOf: COMMENT_SIDES },
      { column: "status", oneOf: COMMENT_STATUSES },
    ],
  },
);
