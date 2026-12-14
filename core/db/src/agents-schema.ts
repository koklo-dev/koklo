import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { coreSpaces } from "./access-schema.ts";
import { organizations, users } from "./auth-schema.ts";
import { projects } from "./schema.ts";

/**
 * Personal agent tokens (KO-004): a local agent (Claude Code, Codex, Cursor) connects to the MCP door with one. A token
 * acts for its person in one organization, with that person's permissions and never more, optionally in one space
 * only. Only a hash is stored: the token itself is shown once, when it is created.
 */
export const coreAgentTokens = pgTable(
  "core_agent_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** `null`: every space the person reaches; otherwise this space only. */
    spaceId: uuid("space_id").references(() => coreSpaces.id, { onDelete: "cascade" }),
    /** Given by the person, to recognize the agent ("Claude Code on my laptop"). */
    name: text("name").notNull(),
    /** SHA-256 of the token, hex. */
    tokenHash: text("token_hash").notNull().unique(),
    /** The first characters of the token, to recognize it in a list without revealing it. */
    tokenPrefix: text("token_prefix").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("core_agent_tokens_org_user_idx").on(t.organizationId, t.userId)],
);

export const CONFIRMATION_STATUSES = ["pending", "approved", "denied", "done", "failed"] as const;
export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/**
 * An irreversible operation an agent asked for, waiting for its person's decision in Koklo (ADR 0005). Once approved,
 * the agent's next identical call runs it, once: the row then moves to `done` (or `failed`).
 */
export const coreAgentConfirmations = pgTable(
  "core_agent_confirmations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenId: uuid("token_id")
      .notNull()
      .references(() => coreAgentTokens.id, { onDelete: "cascade" }),
    operationId: text("operation_id").notNull(),
    /** The parsed input, shown to the person when deciding. */
    input: jsonb("input").$type<unknown>().notNull(),
    /** SHA-256 of the input in canonical form: the retry must ask for exactly the same thing. */
    inputHash: text("input_hash").notNull(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    status: text("status", { enum: CONFIRMATION_STATUSES }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** A request nobody decided on, or an approval the agent did not use, lapses then. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** When the agent ran the approved operation, or heard of the refusal. */
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    index("core_agent_confirmations_lookup_idx").on(t.tokenId, t.operationId, t.inputHash),
    index("core_agent_confirmations_person_idx").on(t.organizationId, t.userId, t.status),
    check(
      "core_agent_confirmations_status_check",
      sql`${t.status} in ('pending', 'approved', 'denied', 'done', 'failed')`,
    ),
  ],
);
