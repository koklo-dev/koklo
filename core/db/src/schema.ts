import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { coreSpaces } from "./access-schema.ts";
import { invitations, organizations, users } from "./auth-schema.ts";

/**
 * Project: a spec repository on GitHub, a followed branch. The database is the source of truth for editing (ADR 0001);
 * the repository is a copy synchronized by the worker.
 */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The space the project belongs to (the organization's Product space at first, ADR 0006). */
    spaceId: uuid("space_id")
      .notNull()
      .references(() => coreSpaces.id),
    name: text("name").notNull(),
    repoOwner: text("repo_owner").notNull(),
    repoOwnerKind: text("repo_owner_kind", { enum: ["organization", "user"] })
      .notNull()
      .default("organization"),
    repoName: text("repo_name").notNull(),
    branch: text("branch").notNull().default("main"),
    /** Folder of the spec in the repository (`null`: root). */
    specPath: text("spec_path"),
    installationId: bigint("installation_id", { mode: "number" }),
    /** The idea in one sentence, as the person typed it when she created the project (KO-106); null when she left it out. */
    description: text("description"),
    /**
     * The language Koklo writes the spec in, a BCP 47 tag (ADR 0007): the organization's default language when the
     * project is created, whatever each reader's interface language. Changed over MCP (`projects.setContentLanguage`).
     */
    contentLocale: text("content_locale").notNull().default("en"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Two projects never share a repository, whatever the case (GitHub names are case-insensitive): concurrent creations
    // that pick the same name meet this index and the loser takes the next free one (KO-106).
    uniqueIndex("projects_repository_key").on(
      sql`lower(${t.repoOwner})`,
      sql`lower(${t.repoName})`,
    ),
  ],
);

/** Where one step of a project's creation stands (KO-106). */
export const CREATION_STEP_STATES = ["waiting", "running", "done", "failed"] as const;
export type CreationStepState = (typeof CREATION_STEP_STATES)[number];

/**
 * How a project is being made (KO-106): the worker creates (or reaches) its repository, then lays down the initial spec,
 * each step recorded here so that a failure flags only that step and a retry takes up where it stopped. The project
 * itself already exists: nothing the person typed is lost when GitHub is down.
 */
export const projectCreations = pgTable("project_creations", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  /** `create`: Koklo makes the repository; `link`: the person's existing one. */
  mode: text("mode", { enum: ["create", "link"] }).notNull(),
  repository: text("repository", { enum: CREATION_STEP_STATES }).notNull().default("waiting"),
  spec: text("spec", { enum: CREATION_STEP_STATES }).notNull().default("waiting"),
  /** The repository was created by this job: a retry never creates it twice, nor adopts a stranger's. */
  repositoryCreated: boolean("repository_created").notNull().default(false),
  /** Why the failed step failed, a code (never the provider's message): `unavailable`, `refused`, `missing`... */
  failure: text("failure"),
  attempts: integer("attempts").notNull().default(0),
  /** The client the person named in the form (KO-106); the invitation itself is KO-304. */
  clientName: text("client_name"),
  clientEmail: text("client_email"),
  /** Her company, when the person named it: the Client space the invitation uses (KO-304); none gives her a space of her own. */
  clientCompany: text("client_company"),
  /** The person who created the project: the contributor of its first idea page. */
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What an invitation to a project adds to Better Auth's row (KO-304): the project it is for, and the name and company the
 * person typed (parameters, never messages). The invitation's `role` is `client` (validates) or `business` (the Viewer
 * role, reads). A row without a line here is an invitation to the team. When the line goes (the project is deleted, the
 * space is removed) a trigger cancels the invitation, so a project invitation never turns into a team invitation.
 */
export const projectClientInvitations = pgTable(
  "project_client_invitations",
  {
    invitationId: text("invitation_id")
      .primaryKey()
      .references(() => invitations.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The company whose Client space she joins; null when none was given (a space of her own, named by her address). */
    company: text("company"),
    /**
     * The Client space she joins, resolved when the invitation is sent and used when she accepts (the company's name is
     * not looked up again). The project is shared with it only at acceptance. Null for a row written before KO-304 closed.
     */
    clientSpaceId: uuid("client_space_id").references(() => coreSpaces.id, { onDelete: "cascade" }),
  },
  (t) => [index("project_client_invitations_project_idx").on(t.projectId)],
);

/**
 * An item of the spec (feature, table, component…). `data` is validated by the kind's zod schema;
 * `version` increases on each write and serves as an optimistic lock per item.
 */
export const specEntities = pgTable(
  "spec_entities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    /** Path of the file in the spec, stable even if the title changes. */
    path: text("path").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    version: integer("version").notNull().default(1),
    /** SHA of the file's git blob as it is in the last known commit (`null`: never committed). */
    committedBlobSha: text("committed_blob_sha"),
    /** Content of that blob: the common base of a three-way merge. */
    committedData: jsonb("committed_data").$type<Record<string, unknown>>(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [
    uniqueIndex("spec_entities_project_kind_key").on(t.projectId, t.kind, t.key),
    uniqueIndex("spec_entities_project_path").on(t.projectId, t.path),
  ],
);

export const CHANGE_SYNC_STATES = ["pending", "committed", "conflict", "imported"] as const;
export type ChangeSyncState = (typeof CHANGE_SYNC_STATES)[number];

/**
 * Log: one row per change, in order (increasing `id`). It serves at once the grouped commit, the replay
 * of real time (`Last-Event-ID`) and the history.
 */
export const specChanges = pgTable(
  "spec_changes",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => specEntities.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    op: text("op", { enum: ["upsert", "delete"] }).notNull(),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    version: integer("version").notNull(),
    authorId: text("author_id").notNull(),
    authorName: text("author_name").notNull(),
    authorEmail: text("author_email").notNull(),
    /** `koklo`: written in Koklo; `git`: imported from a push made outside Koklo. */
    origin: text("origin", { enum: ["koklo", "git"] })
      .notNull()
      .default("koklo"),
    sync: text("sync", { enum: CHANGE_SYNC_STATES }).notNull().default("pending"),
    commitSha: text("commit_sha"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("spec_changes_pending").on(t.projectId, t.id).where(sql`${t.sync} = 'pending'`),
    index("spec_changes_project").on(t.projectId, t.id),
  ],
);

export const SYNC_STATUSES = ["idle", "pending", "syncing", "retrying", "blocked"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export type InflightCommit = {
  readonly fromChangeId: number;
  readonly toChangeId: number;
  readonly baseSha: string;
  readonly files: readonly {
    readonly entityId: string;
    readonly blobSha: string | null;
    readonly data: Record<string, unknown> | null;
  }[];
};

/** State of a project's synchronization with its GitHub branch. */
export const projectSync = pgTable("project_sync", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  committedSha: text("committed_sha"),
  /** Last log change present in git. */
  committedChangeId: bigint("committed_change_id", { mode: "number" }).notNull().default(0),
  status: text("status", { enum: SYNC_STATUSES }).notNull().default("idle"),
  lastError: text("last_error"),
  attempts: integer("attempts").notNull().default(0),
  retryAt: timestamp("retry_at", { withTimezone: true }),
  /**
   * Commit being written: set BEFORE the call to GitHub. If the worker stops after creating the commit but
   * before recording the result, the next job recognizes its commit (`Koklo-Changes` trailer) and finalizes it.
   */
  inflight: jsonb("inflight").$type<InflightCommit | null>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** An item changed both in Koklo and outside Koklo, on the same fields. */
export const syncConflicts = pgTable(
  "sync_conflicts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => specEntities.id, { onDelete: "cascade" }),
    base: jsonb("base").$type<Record<string, unknown> | null>(),
    ours: jsonb("ours").$type<Record<string, unknown> | null>(),
    theirs: jsonb("theirs").$type<Record<string, unknown> | null>(),
    theirsSha: text("theirs_sha").notNull(),
    fields: jsonb("fields").$type<string[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolution: text("resolution", { enum: ["ours", "theirs"] }),
  },
  (t) => [index("sync_conflicts_open").on(t.projectId).where(sql`${t.resolvedAt} is null`)],
);
