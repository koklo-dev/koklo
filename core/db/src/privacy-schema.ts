import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth-schema.ts";

/**
 * GDPR requests (KO-027): a person's export, an organization's export, a person's erasure. The operation writes the
 * request in its transaction; a job prepares it (`status` becomes `ready`) and, for an export, keeps the archive until
 * `expires_at`, when the daily retention job deletes the row. Erasing the person deletes her requests with her.
 */
export const PRIVACY_REQUEST_KINDS = ["person-export", "organization-export", "erasure"] as const;
export type PrivacyRequestKind = (typeof PRIVACY_REQUEST_KINDS)[number];

export const corePrivacyRequests = pgTable(
  "core_privacy_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: PRIVACY_REQUEST_KINDS }).notNull(),
    /** Whom it is for: the person exported or erased, or the Owner who asked for the organization's export. */
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The organization exported, or the one the request was made in. */
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    status: text("status", { enum: ["pending", "ready"] })
      .notNull()
      .default("pending"),
    /** The archive of an export: `{ "<folder>/<name>.json": content }`. */
    archive: jsonb("archive").$type<Record<string, unknown>>(),
    /** SHA-256 of the download link's token; the token itself is only in the email. */
    tokenHash: text("token_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readyAt: timestamp("ready_at", { withTimezone: true }),
  },
  (t) => [
    index("core_privacy_requests_user_idx").on(t.userId),
    index("core_privacy_requests_expires_idx").on(t.expiresAt),
    check(
      "core_privacy_requests_kind_check",
      sql`${t.kind} in ('person-export', 'organization-export', 'erasure')`,
    ),
    check("core_privacy_requests_status_check", sql`${t.status} in ('pending', 'ready')`),
  ],
);
