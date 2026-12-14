import { coreNotifications, type Database } from "@koklo/db";
import { getTableColumns } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOTIFICATIONS_CHANNEL, type NotificationNotice, notifyPerson } from "../src/index.ts";
import { freshDatabase, type Seed, seed, TEST_URL } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let at: Seed;
let listener: pg.Client;
const notices: NotificationNotice[] = [];

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  at = await seed(db);
  listener = new pg.Client({ connectionString: TEST_URL });
  await listener.connect();
  listener.on("notification", (message) => {
    if (message.channel === NOTIFICATIONS_CHANNEL && message.payload) {
      notices.push(JSON.parse(message.payload) as NotificationNotice);
    }
  });
  await listener.query(`listen ${NOTIFICATIONS_CHANNEL}`);
});

afterAll(async () => {
  await listener.end();
  await pool.end();
});

beforeEach(async () => {
  await db.delete(coreNotifications);
  notices.length = 0;
});

const waitForNotices = async (count: number) => {
  for (let i = 0; i < 50 && notices.length < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

describe("notifyPerson (KO-011)", () => {
  it("stores the message key and its parameters, unread, and tells the person's screens", async () => {
    const id = await notifyPerson(db, {
      organizationId: at.organizationId,
      userId: at.userId,
      projectId: at.projectId,
      app: "sync",
      message: { key: "web.notification.syncConflict", params: { item: "F-003" } },
      detail: { key: "web.notification.detail.sync" },
    });
    const [row] = await db.select().from(coreNotifications);
    expect(row).toMatchObject({
      id,
      userId: at.userId,
      app: "sync",
      messageKey: "web.notification.syncConflict",
      messageParams: { item: "F-003" },
      detailKey: "web.notification.detail.sync",
      detailParams: {},
      readAt: null,
    });
    await waitForNotices(1);
    expect(notices).toEqual([
      {
        type: "notification.created",
        notificationId: id,
        userId: at.userId,
        organizationId: at.organizationId,
      },
    ]);
  });

  it("tells nobody when the action rolls back", async () => {
    await expect(
      db.transaction(async (tx) => {
        await notifyPerson(tx, {
          organizationId: at.organizationId,
          userId: at.userId,
          app: "sync",
          message: { key: "web.notification.syncConflict", params: { item: "F-003" } },
        });
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await db.select().from(coreNotifications)).toEqual([]);
    expect(notices).toEqual([]);
  });

  it("has no column holding a rendered sentence (KO-024)", () => {
    const columns = Object.values(getTableColumns(coreNotifications)).map((column) => column.name);
    expect(columns).toEqual([
      "id",
      "organization_id",
      "user_id",
      "space_id",
      "project_id",
      "app",
      "path",
      "message_key",
      "message_params",
      "detail_key",
      "detail_params",
      "created_at",
      "read_at",
    ]);
  });
});
