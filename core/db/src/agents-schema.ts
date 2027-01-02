import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { coreSpaces } from "./access-schema.ts";
import { organizations, users } from "./auth-schema.ts";
import { projects } from "./schema.ts";

/** The products an agent token is for (KO-909); `other` for any agent Koklo does not name. */
export const AGENT_CLIENTS = ["claude-code", "codex", "cursor", "other"] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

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
    /** The agent's product (KO-909): `claude-code`, `codex`, `cursor` or `other`. */
    client: text("client", { enum: AGENT_CLIENTS }).notNull().default("other"),
    /** The machine it runs on, as its person names it ("MacBook Pro de Moussa"); null when not told. */
    machine: text("machine"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Paused (KO-909): the MCP door refuses the token until it is resumed; its rights and history stay. */
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    /** Who paused it: its person, or the organization's Owner or Admin. Erasing her keeps the pause, without her. */
    pausedBy: text("paused_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("core_agent_tokens_org_user_idx").on(t.organizationId, t.userId),
    check(
      "core_agent_tokens_client_check",
      sql`${t.client} in ('claude-code', 'codex', 'cursor', 'other')`,
    ),
  ],
);

export const CONFIRMATION_STATUSES = ["pending", "approved", "denied", "done", "failed"] as const;
export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/** The agent that asked: a local agent over MCP, with its token (KO-004), or the Koklo agent (KO-005). */
export const CONFIRMATION_DOORS = ["mcp", "agent"] as const;
export type ConfirmationDoor = (typeof CONFIRMATION_DOORS)[number];

/**
 * An irreversible operation an agent asked for, waiting for its person's decision in Koklo (ADR 0005). Once approved,
 * the agent's next identical call runs it, once: the row then moves to `done` (or `failed`). A local agent's request
 * carries its token; the Koklo agent's has none, and its conversation shows it as a confirmation card.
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
    /** `mcp`: a local agent, with `tokenId`; `agent`: the Koklo agent, without a token. */
    door: text("door", { enum: CONFIRMATION_DOORS }).notNull().default("mcp"),
    tokenId: uuid("token_id").references(() => coreAgentTokens.id, { onDelete: "cascade" }),
    operationId: text("operation_id").notNull(),
    /** The parsed input, shown to the person when deciding. */
    input: jsonb("input").$type<unknown>().notNull(),
    /** SHA-256 of the input in canonical form: the retry must ask for exactly the same thing. */
    inputHash: text("input_hash").notNull(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    /**
     * The Koklo conversation that asked (door `agent`): an approval belongs to it alone. Null for a local agent's request
     * and for a conversation-less call. No foreign key: the request outlives nothing it needs from the conversation.
     */
    conversationId: uuid("conversation_id"),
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
    check(
      "core_agent_confirmations_door_check",
      sql`(${t.door} = 'mcp' and ${t.tokenId} is not null) or (${t.door} = 'agent' and ${t.tokenId} is null)`,
    ),
  ],
);

export const AGENT_MESSAGE_ROLES = ["user", "assistant"] as const;
export type AgentMessageRole = (typeof AGENT_MESSAGE_ROLES)[number];

/**
 * A conversation with the Koklo agent (KO-204), one per project and per person: what a person says to Koklo in a project is
 * not read by the project's other members. The AI spending of the organization stays in `core_ai_usage` (KO-026).
 */
export const coreAgentConversations = pgTable(
  "core_agent_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The project's space, kept here so a conversation can be scoped without a join. */
    spaceId: uuid("space_id")
      .notNull()
      .references(() => coreSpaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title"),
    /** Where the person was at the last turn (open app, page, version): the conversation list's second line. */
    context: jsonb("context").$type<unknown>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("core_agent_conversations_person_idx").on(t.projectId, t.userId, t.updatedAt)],
);

/**
 * One message of a conversation. A message that held an AI key is never stored as written: `redacted` is true and
 * `content` says only that it was removed (ADR 0012).
 */
export const coreAgentMessages = pgTable(
  "core_agent_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Position in the database, assigned in insert order: the deterministic order of a conversation. */
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => coreAgentConversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: AGENT_MESSAGE_ROLES }).notNull(),
    content: text("content").notNull(),
    /** The structured proposal of an assistant message (items, questions, leftOut), when it made one. */
    proposal: jsonb("proposal").$type<unknown>(),
    /**
     * The parts of an assistant message as the conversation shows them (text, the operations Koklo called with their
     * results, confirmation cards), in order; null for a plain text message.
     */
    parts: jsonb("parts").$type<unknown>(),
    redacted: boolean("redacted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("core_agent_messages_conversation_idx").on(t.conversationId, t.seq),
    check("core_agent_messages_role_check", sql`${t.role} in ('user', 'assistant')`),
  ],
);
