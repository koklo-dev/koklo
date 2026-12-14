import type { Notification } from "@koklo/contract";
import { coreNotifications, type Database } from "@koklo/db";
import type { Translate } from "@koklo/kit";
import { and, count, desc, eq, inArray, isNull, lt } from "drizzle-orm";

/** Whose bell: a person, in her active organization. */
export interface Recipient {
  readonly userId: string;
  readonly organizationId: string;
}

const mine = (to: Recipient) =>
  and(
    eq(coreNotifications.userId, to.userId),
    eq(coreNotifications.organizationId, to.organizationId),
  );

type Row = typeof coreNotifications.$inferSelect;

/**
 * A stored notification and its texts in the reader's language (KO-024): the row holds a key and parameters only, so
 * the same notification reads in French for one person and in English for another, and a key whose module was removed
 * since reads "Action in {module}".
 */
const viewOf =
  (t: Translate) =>
  (row: Row): Notification => {
    const message = { key: row.messageKey, params: row.messageParams };
    const detail = row.detailKey ? { key: row.detailKey, params: row.detailParams } : null;
    return {
      id: row.id,
      app: row.app,
      path: row.path,
      projectId: row.projectId,
      message,
      detail,
      text: t(message),
      detailText: detail ? t(detail) : null,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    };
  };

export async function unreadCount(db: Database, to: Recipient): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(coreNotifications)
    .where(and(mine(to), isNull(coreNotifications.readAt)));
  return row?.value ?? 0;
}

/**
 * Newest first, `limit` at a time; `before` is the `createdAt` of the last one already shown. `t` translates in the
 * reader's language (`ctx.t`).
 */
export async function listNotifications(
  db: Database,
  to: Recipient,
  page: { before?: string | undefined; limit: number },
  t: Translate,
): Promise<{ items: Notification[]; unread: number; hasMore: boolean }> {
  const rows = await db
    .select()
    .from(coreNotifications)
    .where(
      and(
        mine(to),
        page.before ? lt(coreNotifications.createdAt, new Date(page.before)) : undefined,
      ),
    )
    .orderBy(desc(coreNotifications.createdAt), desc(coreNotifications.id))
    .limit(page.limit + 1);
  return {
    items: rows.slice(0, page.limit).map(viewOf(t)),
    unread: await unreadCount(db, to),
    hasMore: rows.length > page.limit,
  };
}

/** Marks some of the person's notifications as read, or all of them; others' are never touched. */
export async function markRead(
  db: Database,
  to: Recipient,
  ids: readonly string[] | undefined,
): Promise<number> {
  await db
    .update(coreNotifications)
    .set({ readAt: new Date() })
    .where(
      and(
        mine(to),
        isNull(coreNotifications.readAt),
        ids ? inArray(coreNotifications.id, [...ids]) : undefined,
      ),
    );
  return unreadCount(db, to);
}
