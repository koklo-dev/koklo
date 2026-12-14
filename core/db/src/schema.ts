import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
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
import { organizations } from "./auth-schema.ts";

/**
 * Projet : un dépôt de spec sur GitHub, une branche suivie. La base fait foi pour l'édition (ADR 0001) ;
 * le dépôt est une copie synchronisée par le worker.
 */
export const projects = pgTable("projects", {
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
  /** Dossier de la spec dans le dépôt (`null` : racine). */
  specPath: text("spec_path"),
  installationId: bigint("installation_id", { mode: "number" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Un élément de la spec (fonctionnalité, table, composant…). `data` est validé par le schéma zod du genre ;
 * `version` augmente à chaque écriture et sert de verrou optimiste par élément.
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
    /** Chemin du fichier dans la spec, stable même si le titre change. */
    path: text("path").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    version: integer("version").notNull().default(1),
    /** SHA du blob git du fichier tel qu'il est dans le dernier commit connu (`null` : jamais commité). */
    committedBlobSha: text("committed_blob_sha"),
    /** Contenu de ce blob : la base commune d'une fusion à trois voies. */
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
 * Journal : une ligne par modification, dans l'ordre (`id` croissant). Il sert à la fois au commit groupé, au rejeu
 * du temps réel (`Last-Event-ID`) et à l'historique.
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
    /** `koklo` : écrit dans Koklo ; `git` : importé d'un push fait hors de Koklo. */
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

/** État de la synchronisation d'un projet avec sa branche GitHub. */
export const projectSync = pgTable("project_sync", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  committedSha: text("committed_sha"),
  /** Dernière modification du journal présente dans git. */
  committedChangeId: bigint("committed_change_id", { mode: "number" }).notNull().default(0),
  status: text("status", { enum: SYNC_STATUSES }).notNull().default("idle"),
  lastError: text("last_error"),
  attempts: integer("attempts").notNull().default(0),
  retryAt: timestamp("retry_at", { withTimezone: true }),
  /**
   * Commit en cours d'écriture : posé AVANT l'appel à GitHub. Si le worker s'arrête après la création du commit mais
   * avant d'avoir noté le résultat, la tâche suivante reconnaît son commit (trailer `Koklo-Changes`) et le finalise.
   */
  inflight: jsonb("inflight").$type<InflightCommit | null>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Un élément modifié à la fois dans Koklo et hors de Koklo, sur les mêmes champs. */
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
