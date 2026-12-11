import { oc } from "@orpc/contract";
import { z } from "zod";

/** Version de l'API : la changer à chaque modification non rétrocompatible du contrat. */
export const CONTRACT_VERSION = "0.1.0";

const projectInput = z.object({ projectId: z.uuid() });
const entityData = z.record(z.string(), z.unknown());

export const EntitySyncState = z.enum(["synced", "pending", "conflict"]);

export const Entity = z.object({
  key: z.string(),
  kind: z.string(),
  version: z.number().int(),
  data: entityData,
  /** `synced` : dans le dernier commit ; `pending` : pas encore sur GitHub ; `conflict` : à résoudre. */
  sync: EntitySyncState,
  updatedAt: z.string(),
});
export type Entity = z.infer<typeof Entity>;

export const SyncStatus = z.object({
  status: z.enum(["idle", "pending", "syncing", "retrying", "blocked"]),
  pending: z.number().int(),
  conflicts: z.number().int(),
  committedSha: z.string().nullable(),
  lastError: z.string().nullable(),
  retryAt: z.string().nullable(),
  /** Dépôt et branche, pour le lien vers le commit. */
  repo: z.object({ owner: z.string(), name: z.string(), branch: z.string() }),
});
export type SyncStatus = z.infer<typeof SyncStatus>;

export const Conflict = z.object({
  id: z.uuid(),
  kind: z.string(),
  key: z.string(),
  fields: z.array(z.string()),
  ours: entityData.nullable(),
  theirs: entityData.nullable(),
  theirsSha: z.string(),
  createdAt: z.string(),
});
export type Conflict = z.infer<typeof Conflict>;

export const Project = z.object({
  id: z.uuid(),
  name: z.string(),
  repoOwner: z.string(),
  repoName: z.string(),
  branch: z.string(),
});
export type Project = z.infer<typeof Project>;

const writeErrors = {
  VERSION_CONFLICT: {
    status: 409,
    message: "Cet élément a été modifié entretemps.",
    data: z.object({ version: z.number().int(), data: entityData.nullable() }),
  },
  NOT_FOUND: { status: 404, message: "Élément introuvable." },
  ALREADY_EXISTS: { status: 409, message: "Un élément avec cet identifiant existe déjà." },
  INVALID: { status: 422, message: "Valeur invalide." },
} as const;

const written = z.object({
  key: z.string(),
  version: z.number().int(),
  changeId: z.number().int(),
});

export const contract = {
  projects: {
    list: oc.output(z.array(Project)),
    create: oc
      .input(
        z.object({
          name: z.string().min(1),
          repoOwner: z.string().min(1),
          repoName: z.string().min(1),
          branch: z.string().min(1).default("main"),
          specPath: z.string().nullable().default("spec"),
        }),
      )
      .output(Project),
  },
  spec: {
    list: oc
      .input(projectInput.extend({ kind: z.string() }))
      .output(z.object({ items: z.array(Entity), lastChangeId: z.number().int() })),
    create: oc
      .errors(writeErrors)
      .input(projectInput.extend({ kind: z.string(), data: entityData }))
      .output(written),
    update: oc
      .errors(writeErrors)
      .input(
        projectInput.extend({
          kind: z.string(),
          key: z.string(),
          baseVersion: z.number().int(),
          data: entityData,
        }),
      )
      .output(written),
    delete: oc
      .errors(writeErrors)
      .input(
        projectInput.extend({ kind: z.string(), key: z.string(), baseVersion: z.number().int() }),
      )
      .output(written),
  },
  sync: {
    status: oc.input(projectInput).output(SyncStatus),
    /** Relance tout de suite après une panne (bouton « Réessayer »). */
    retry: oc.input(projectInput).output(z.object({ queued: z.boolean() })),
  },
  conflicts: {
    list: oc.input(projectInput).output(z.array(Conflict)),
    resolve: oc
      .errors({ NOT_FOUND: { status: 404, message: "Conflit introuvable ou déjà résolu." } })
      .input(projectInput.extend({ conflictId: z.uuid(), choice: z.enum(["ours", "theirs"]) }))
      .output(z.object({ ok: z.literal(true) })),
  },
};

export type Contract = typeof contract;

/** Événements poussés par `GET /events` (SSE). `id` de l'événement = numéro de modification du journal. */
export type ServerEvent =
  | {
      type: "entity.changed";
      projectId: string;
      changeId: number;
      kind: string;
      key: string;
      version: number;
      deleted: boolean;
      origin: "koklo" | "git";
    }
  | ({ type: "sync.status"; projectId: string } & Omit<SyncStatus, "repo">)
  | { type: "conflict.created"; projectId: string; conflictId: string; kind: string; key: string };
