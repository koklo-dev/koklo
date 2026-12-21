import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth-schema.ts";

/**
 * Organization › spaces › teams (ADR 0006). The core's tables are prefixed `core_`, like a module's tables are
 * prefixed with the module id.
 */
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const organizationId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/** A space groups people, modules and data that belong together; it is made from a template (`product`, `client`). */
export const coreSpaces = pgTable(
  "core_spaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: organizationId(),
    template: text("template").notNull(),
    /** `null`: the space shows its template's name, in the reader's language. */
    name: text("name"),
    /**
     * A Client space made for one person who has no company (KO-304): never named after her, never the default space of
     * its template and never taken for a company, so nobody else lands in it.
     */
    solo: boolean("solo").notNull().default(false),
    leadId: text("lead_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("core_spaces_org_template_idx").on(t.organizationId, t.template, t.createdAt)],
);

/** An optional sub-group of a space, to assign and filter; it never grants permissions. */
export const coreTeams = pgTable(
  "core_teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: organizationId(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => coreSpaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("core_teams_space_name_idx").on(t.spaceId, t.name)],
);

export const coreTeamMembers = pgTable(
  "core_team_members",
  {
    teamId: uuid("team_id")
      .notNull()
      .references(() => coreTeams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] })],
);

export const GRANT_SCOPES = ["organization", "space", "project"] as const;
export type GrantScopeColumn = (typeof GRANT_SCOPES)[number];

/**
 * A person holds a role on a scope. `scope_id` is the organization's, the space's or the project's id; there is no
 * foreign key on it (three possible targets), so deleting a space or a project removes its grants in the platform.
 */
export const coreRoleGrants = pgTable(
  "core_role_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: organizationId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scope: text("scope", { enum: GRANT_SCOPES }).notNull(),
    scopeId: text("scope_id").notNull(),
    role: text("role").notNull(),
    grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("core_role_grants_unique_idx").on(t.userId, t.scope, t.scopeId, t.role),
    index("core_role_grants_org_user_idx").on(t.organizationId, t.userId),
    index("core_role_grants_scope_idx").on(t.scope, t.scopeId),
    check("core_role_grants_scope_check", sql`${t.scope} in ('organization', 'space', 'project')`),
    check(
      "core_role_grants_organization_scope_check",
      sql`${t.scope} <> 'organization' or ${t.scopeId} = ${t.organizationId}`,
    ),
  ],
);

/** The modules enabled in a space: a permission only takes effect where its module is enabled. */
export const coreSpaceModules = pgTable(
  "core_space_modules",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => coreSpaces.id, { onDelete: "cascade" }),
    moduleId: text("module_id").notNull(),
    organizationId: organizationId(),
    enabledBy: text("enabled_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.spaceId, t.moduleId] })],
);

/**
 * A resource of one space exposed to another (a project shared with Salon Lumière's Client space). `view` names the
 * shared view the target space gets, today the modules' client view.
 */
export const coreShares = pgTable(
  "core_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: organizationId(),
    resourceKind: text("resource_kind").notNull(),
    resourceId: text("resource_id").notNull(),
    fromSpaceId: uuid("from_space_id")
      .notNull()
      .references(() => coreSpaces.id, { onDelete: "cascade" }),
    toSpaceId: uuid("to_space_id")
      .notNull()
      .references(() => coreSpaces.id, { onDelete: "cascade" }),
    view: text("view").notNull().default("client"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("core_shares_resource_target_idx").on(t.resourceKind, t.resourceId, t.toSpaceId),
    index("core_shares_target_idx").on(t.toSpaceId),
    check("core_shares_other_space_check", sql`${t.fromSpaceId} <> ${t.toSpaceId}`),
  ],
);
