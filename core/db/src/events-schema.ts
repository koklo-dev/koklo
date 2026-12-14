import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { coreSpaces } from "./access-schema.ts";
import { organizations, users } from "./auth-schema.ts";
import { projects } from "./schema.ts";

/**
 * Events and the activity log (KO-007). Neither table holds a rendered sentence: an event is a name and a payload, a
 * log entry is a message key and its parameters, rendered in the reader's language when read (ADR 0007, KO-024).
 */
export const ACTOR_KINDS = ["person", "agent", "app", "system"] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/** The doors of ADR 0005; `null` when the platform acts by itself (a subscription, a job). */
export const ACTIVITY_DOORS = ["screen", "mcp", "agent"] as const;
export type ActivityDoor = (typeof ACTIVITY_DOORS)[number];

/** Where it happened and who did it: the same columns on both tables. */
const context = () => ({
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  spaceId: uuid("space_id").references(() => coreSpaces.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  actorKind: text("actor_kind", { enum: ACTOR_KINDS }).notNull(),
  /** The person, or the person an agent or an app acts for. Erasing her keeps the entry, without her. */
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  /** The agent's or the app's id. */
  actorId: text("actor_id"),
  door: text("door", { enum: ACTIVITY_DOORS }),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Published module events, written in the transaction of the action that emitted them (an outbox): a rolled back
 * action leaves no event. The worker hands each event to its subscribers, then sets `dispatched_at`.
 */
export const coreEvents = pgTable(
  "core_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ...context(),
    /** `module.pastTense`, e.g. `idea.published`. */
    name: text("name").notNull(),
    payload: jsonb("payload").$type<unknown>().notNull(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  },
  (t) => [
    index("core_events_pending_idx").on(t.occurredAt).where(sql`${t.dispatchedAt} is null`),
    index("core_events_org_occurred_idx").on(t.organizationId, t.occurredAt),
    check(
      "core_events_actor_kind_check",
      sql`${t.actorKind} in ('person', 'agent', 'app', 'system')`,
    ),
    check("core_events_door_check", sql`${t.door} in ('screen', 'mcp', 'agent')`),
  ],
);

/** One entry per write operation: who, through which door, what (a message), when, on which project version. */
export const coreActivity = pgTable(
  "core_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ...context(),
    /** The operation that wrote, e.g. `idea.publish`. */
    operationId: text("operation_id").notNull(),
    /** `module.area.meaning`, from the module's catalog. */
    messageKey: text("message_key").notNull(),
    messageParams: jsonb("message_params")
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    /** The project version the action was about (`0.2.0`), when there is one (ADR 0002). */
    version: text("version"),
  },
  (t) => [
    index("core_activity_org_occurred_idx").on(t.organizationId, t.occurredAt),
    index("core_activity_project_occurred_idx").on(t.projectId, t.occurredAt),
    check(
      "core_activity_actor_kind_check",
      sql`${t.actorKind} in ('person', 'agent', 'app', 'system')`,
    ),
    check("core_activity_door_check", sql`${t.door} in ('screen', 'mcp', 'agent')`),
  ],
);
