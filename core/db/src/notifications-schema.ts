import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { coreSpaces } from "./access-schema.ts";
import { organizations, users } from "./auth-schema.ts";
import { projects } from "./schema.ts";

type StoredParams = Record<string, string | number | boolean>;

/**
 * What the bell lists (KO-011): one row per person told. Like the activity log, it holds no rendered sentence: a
 * message key and its parameters, rendered when read, in the reader's language and time zone (ADR 0007, KO-024).
 */
export const coreNotifications = pgTable(
  "core_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The person told. */
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id").references(() => coreSpaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    /** The app a click opens (`sync`, `tickets`), and the path inside its window. */
    app: text("app").notNull(),
    path: text("path"),
    /** The title: `module.area.meaning` from the module's catalog. */
    messageKey: text("message_key").notNull(),
    messageParams: jsonb("message_params").$type<StoredParams>().notNull().default({}),
    /** The line under the title ("Tickets › Sprint 2 · à relire"), when there is one. */
    detailKey: text("detail_key"),
    detailParams: jsonb("detail_params").$type<StoredParams>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    index("core_notifications_person_created_idx").on(t.userId, t.organizationId, t.createdAt),
    index("core_notifications_unread_idx")
      .on(t.userId, t.organizationId)
      .where(sql`${t.readAt} is null`),
  ],
);
