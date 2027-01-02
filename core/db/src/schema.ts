import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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

/** Where a version of a project stands (ADR 0003), the same list as `VERSION_STATES` of `@koklo/contract`. */
export const PROJECT_VERSION_STATES = [
  "ideas",
  "framing",
  "with_client",
  "changes_requested",
  "validated",
  "construction",
  "acceptance",
  "delivered",
] as const;
export type ProjectVersionState = (typeof PROJECT_VERSION_STATES)[number];

/**
 * A version of a project (ADR 0002, ADR 0003): a basket of spec elements with a number, unique in the project. Every
 * project has v0.1.0, in framing, from its creation: a trigger on `projects` inserts it (migration `project_versions`),
 * so no path that makes a project can forget it.
 */
/** Where the tag of a signed version stands on the spec repository (KO-606). */
export const VERSION_TAG_STATES = ["pending", "set", "failed"] as const;
export type VersionTagState = (typeof VERSION_TAG_STATES)[number];

export const projectVersions = pgTable(
  "project_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    major: integer("major").notNull(),
    minor: integer("minor").notNull(),
    patch: integer("patch").notNull(),
    title: text("title").notNull().default(""),
    goal: text("goal").notNull().default(""),
    state: text("state", { enum: PROJECT_VERSION_STATES }).notNull().default("ideas"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** When the client signed it (KO-605); null while unsigned. */
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    /** Who signed it (KO-605): the client; null while unsigned, or once that person is erased. */
    validatedBy: text("validated_by").references(() => users.id, { onDelete: "set null" }),
    /**
     * The fingerprint of the content the client signed (KO-605, ADR 0002): a SHA-256 over the fingerprints of the
     * elements copied to `version_entities`. The signature is bound to it, not to a commit. Null while unsigned.
     */
    fingerprint: text("fingerprint"),
    /**
     * The last spec change the tagged commit holds (KO-606): the signature's `content.yaml`, written before the next
     * version's changes are folded in. The sync cuts its commit there, so that commit holds what the client signed and
     * `spec-vX.Y.Z` goes on it. Null while unsigned.
     */
    tagChangeId: bigint("tag_change_id", { mode: "number" }),
    /** Where the tag `spec-vX.Y.Z` stands (KO-606): pending, set, or failed after its retries. Null while unsigned. */
    tagState: text("tag_state", { enum: VERSION_TAG_STATES }),
    /** The commit Koklo set the tag on, and when. */
    tagSha: text("tag_sha"),
    taggedAt: timestamp("tagged_at", { withTimezone: true }),
    /** Why the last attempt did not set it (GitHub unreachable, the name taken by hand…); null once set. */
    tagError: text("tag_error"),
    /**
     * A `spec-vX.Y.Z` tag of this number found on the repository that Koklo did not set (ADR 0002): reported on the
     * version's page, never imported. The commit it points to.
     */
    handTagSha: text("hand_tag_sha"),
    /**
     * When the client signed the acceptance report (KO-1010), and the commit her signature is tied to: the one the
     * `koklo/version` check turns green. Null until she accepts it.
     */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedCommit: text("accepted_commit"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("project_versions_number_key").on(t.projectId, t.major, t.minor, t.patch),
    check(
      "project_versions_number_check",
      sql`${t.major} >= 0 and ${t.minor} >= 0 and ${t.patch} >= 0`,
    ),
    check(
      "project_versions_tag_state_check",
      sql`${t.tagState} is null or ${t.tagState} in ('pending', 'set', 'failed')`,
    ),
    check(
      "project_versions_state_check",
      sql`${t.state} in ('ideas', 'framing', 'with_client', 'changes_requested', 'validated', 'construction', 'acceptance', 'delivered')`,
    ),
  ],
);

/** The deliverables of a version's framing folder, in the order of the boards. */
export const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
  "versions",
] as const;
export type Deliverable = (typeof DELIVERABLES)[number];
export const DELIVERABLE_STATES = ["open", "frozen", "dismissed"] as const;
export type DeliverableState = (typeof DELIVERABLE_STATES)[number];

/** What a version did with a deliverable: open (no row is the same), frozen for it, or set aside ("Not for this version"). */
export const versionDeliverables = pgTable(
  "version_deliverables",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => projectVersions.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    deliverable: text("deliverable", { enum: DELIVERABLES }).notNull(),
    state: text("state", { enum: DELIVERABLE_STATES }).notNull().default("open"),
    changedBy: text("changed_by").references(() => users.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
    /** The reason the person typed when she set the deliverable aside. */
    reason: text("reason"),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.deliverable] }),
    check(
      "version_deliverables_deliverable_check",
      sql`${t.deliverable} in ('functional', 'data', 'architecture', 'technical', 'security', 'design', 'quality', 'versions')`,
    ),
    check("version_deliverables_state_check", sql`${t.state} in ('open', 'frozen', 'dismissed')`),
  ],
);

/**
 * A version handed to the client to validate (KO-506): who submitted it, when, the note written to her, the client it was
 * sent to, and the last time she was reminded (once a day at most). A version may be submitted again after a change she
 * asked for: the latest row is the one in force.
 */
export const versionSubmissions = pgTable(
  "version_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    versionId: uuid("version_id")
      .notNull()
      .references(() => projectVersions.id, { onDelete: "cascade" }),
    submittedBy: text("submitted_by").references(() => users.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    /** The note the person wrote to the client, sent in the email. */
    note: text("note").notNull().default(""),
    /** The client account the version was sent to. */
    clientId: text("client_id").references(() => users.id, { onDelete: "set null" }),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    reminders: integer("reminders").notNull().default(0),
  },
  (t) => [index("version_submissions_version_idx").on(t.versionId, t.submittedAt)],
);

/**
 * The version a person's desktop follows in a project (KO-603, ADR 0003): picked in the badge's menu, kept across
 * sessions. No row: the desktop follows the project's current version (the lowest unsigned), and moves on with it. A
 * deleted version takes its row with it, and the desktop is back on the current one.
 */
export const versionFollows = pgTable(
  "version_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    versionId: uuid("version_id")
      .notNull()
      .references(() => projectVersions.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.projectId] })],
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
    /** The version the element is planned for (ADR 0003); null: "Later". */
    plannedVersionId: uuid("planned_version_id").references(() => projectVersions.id, {
      onDelete: "set null",
    }),
    /** From this version on the element no longer exists; lower versions keep it. */
    retiredInVersionId: uuid("retired_in_version_id").references(() => projectVersions.id, {
      onDelete: "set null",
    }),
    /**
     * `planned_for` as the file of the last known commit wrote it (a version number, or `later`): the common base when a
     * push changes it. Null: the file carried none, which reads as the first version.
     */
    committedPlannedFor: text("committed_planned_for"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [
    uniqueIndex("spec_entities_project_kind_key").on(t.projectId, t.kind, t.key),
    uniqueIndex("spec_entities_project_path").on(t.projectId, t.path),
  ],
);

/**
 * Planned evolutions (ADR 0003, KO-604): the full content of an element as it will be in a later version, written without
 * touching the working copy (`spec_entities`, the element's base). One per element and version. The content of a version
 * applies the evolution of the highest version not above it (`resolveVersion`). Committed to git under
 * `versions/vX.Y.Z/evolutions/<path of the element>`.
 */
export const specEvolutions = pgTable(
  "spec_evolutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => specEntities.id, { onDelete: "cascade" }),
    /**
     * The version it is planned for. Null only for an evolution set aside when its version was deleted: the row stays
     * until the sync has removed its file.
     */
    versionId: uuid("version_id").references(() => projectVersions.id, { onDelete: "set null" }),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    /** Optimistic lock of the evolution itself: two edits of the same evolution never overwrite each other. */
    version: integer("version").notNull().default(1),
    /** The base's version (`spec_entities.version`) when the evolution was last written: it needs review once passed. */
    baseEntityVersion: integer("base_entity_version").notNull(),
    /** The path of its file in the last known commit (`versions/v0.2.0/evolutions/…`); null: never committed. */
    committedPath: text("committed_path"),
    committedBlobSha: text("committed_blob_sha"),
    /** Content of that blob: the common base of a three-way merge with a push. */
    committedData: jsonb("committed_data").$type<Record<string, unknown>>(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [
    uniqueIndex("spec_evolutions_entity_version").on(t.entityId, t.versionId),
    index("spec_evolutions_project").on(t.projectId),
  ],
);

/**
 * The content of a signed version (KO-605, ADR 0002 and 0003): each element of the version, in its state at that version
 * (its planned evolutions applied), copied when the client signed it, with the fingerprint of that content. A signed
 * version reads from here from then on: the working copy (`spec_entities`) moves on to the next version.
 */
export const versionEntities = pgTable(
  "version_entities",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => projectVersions.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** The element copied; null once the element itself is gone for good (the copy stays). */
    entityId: uuid("entity_id").references(() => specEntities.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    /** The path of its file when signed. */
    path: text("path").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    /** SHA-256 of the element's kind, key and data, in canonical JSON. */
    fingerprint: text("fingerprint").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.kind, t.key] }),
    index("version_entities_project").on(t.projectId),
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
    /**
     * The version whose evolution this change writes (ADR 0003, KO-604); null: the working copy (`spec_entities`). The
     * log, the batched commit and real time know which version a change touches.
     */
    targetVersionId: uuid("target_version_id").references(() => projectVersions.id, {
      onDelete: "set null",
    }),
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
    /** `planned_for` as the committed file writes it; absent for a file that carries none. */
    readonly plannedFor?: string | null;
    /** The element's path once committed, when this commit moves its file. */
    readonly path?: string;
    /** The file is this evolution's (KO-604), not the element's own: `path` is then where it is committed. */
    readonly evolutionId?: string;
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
