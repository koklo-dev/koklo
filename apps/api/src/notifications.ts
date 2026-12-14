import type { Notification } from "@koklo/contract";
import { coreNotifications, type Database } from "@koklo/db";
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

const viewOf = (row: Row): Notification => ({
  id: row.id,
  app: row.app,
  path: row.path,
  projectId: row.projectId,
  message: { key: row.messageKey, params: row.messageParams },
  detail: row.detailKey ? { key: row.detailKey, params: row.detailParams } : null,
  createdAt: row.createdAt.toISOString(),
  read: row.readAt !== null,
});

export async function unreadCount(db: Database, to: Recipient): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(coreNotifications)
    .where(and(mine(to), isNull(coreNotifications.readAt)));
  return row?.value ?? 0;
}

/** Newest first, `limit` at a time; `before` is the `createdAt` of the last one already shown. */
export async function listNotifications(
  db: Database,
  to: Recipient,
  page: { before?: string | undefined; limit: number },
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
    items: rows.slice(0, page.limit).map(viewOf),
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
