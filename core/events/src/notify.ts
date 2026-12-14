import { coreNotifications, type Executor } from "@koklo/db";
import type { MessageRef } from "@koklo/kit";
import { sql } from "drizzle-orm";

/** `pg_notify` channel of new notifications, relayed by the API to the person's open screens (banner, bell). */
export const NOTIFICATIONS_CHANNEL = "koklo_notifications";

/** What goes through `pg_notify`: ids only; the screen reads the notification it is allowed to read. */
export interface NotificationNotice {
  readonly type: "notification.created";
  readonly notificationId: string;
  readonly userId: string;
  readonly organizationId: string;
}

export interface NewNotification {
  readonly organizationId: string;
  /** The person told. */
  readonly userId: string;
  readonly spaceId?: string | null;
  readonly projectId?: string | null;
  /** The app a click opens, and the path inside its window. */
  readonly app: string;
  readonly path?: string | null;
  /** The title, a message key of the module and its parameters: never a rendered sentence (KO-024). */
  readonly message: MessageRef;
  readonly detail?: MessageRef;
  readonly createdAt?: Date;
  readonly readAt?: Date | null;
}

/**
 * Tells a person something (KO-011): one row in `core_notifications`, then a notice for her open screens. Run it in
 * the action's transaction: a rolled back action tells nobody, and the notice leaves only on commit.
 */
export async function notifyPerson(db: Executor, notification: NewNotification): Promise<string> {
  const [row] = await db
    .insert(coreNotifications)
    .values({
      organizationId: notification.organizationId,
      userId: notification.userId,
      spaceId: notification.spaceId ?? null,
      projectId: notification.projectId ?? null,
      app: notification.app,
      path: notification.path ?? null,
      messageKey: notification.message.key,
      messageParams: { ...notification.message.params },
      detailKey: notification.detail?.key ?? null,
      detailParams: { ...notification.detail?.params },
      ...(notification.createdAt ? { createdAt: notification.createdAt } : {}),
      readAt: notification.readAt ?? null,
    })
    .returning({ id: coreNotifications.id });
  if (!row) throw new Error("Notification not stored");
  const notice: NotificationNotice = {
    type: "notification.created",
    notificationId: row.id,
    userId: notification.userId,
    organizationId: notification.organizationId,
  };
  await db.execute(sql`select pg_notify(${NOTIFICATIONS_CHANNEL}, ${JSON.stringify(notice)})`);
  return row.id;
}
