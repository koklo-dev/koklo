/**
 * The shapes the screen and the API share for the core's and the temporary modules' operations (KO-019): projects,
 * spec entities, sync status, conflicts, the signed-in person, AI keys and the GitHub app.
 */
import { z } from "zod";

export const ProjectInput = z.object({ projectId: z.uuid() });
export const EntityData = z.record(z.string(), z.unknown());

export const EntitySyncState = z.enum(["synced", "pending", "conflict"]);

export const Entity = z.object({
  key: z.string(),
  kind: z.string(),
  version: z.number().int(),
  data: EntityData,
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
  ours: EntityData.nullable(),
  theirs: EntityData.nullable(),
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

/** Rôles d'une organisation. Gèrent l'organisation, ses clés et GitHub : `owner` et `admin`. */
export const ROLES = ["owner", "admin", "dev", "designer", "client", "business"] as const;
export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

export const Me = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullable(),
  }),
  organizations: z.array(
    z.object({ id: z.string(), name: z.string(), slug: z.string(), role: Role }),
  ),
  activeOrganizationId: z.string().nullable(),
});
export type Me = z.infer<typeof Me>;

/** Fournisseurs d'IA acceptés (même liste que `LLM_PROVIDER_IDS` de `@koklo/domain`, vérifiée par l'API). */
export const LLM_PROVIDERS = [
  "anthropic",
  "openai",
  "google",
  "mistral",
  "openrouter",
  "openai_compatible",
] as const;
export const LlmProvider = z.enum(LLM_PROVIDERS);
export type LlmProvider = z.infer<typeof LlmProvider>;

export const LlmCredential = z.object({
  provider: LlmProvider,
  /** Quatre derniers caractères de la clé ; la clé elle-même ne ressort jamais. */
  hint: z.string(),
  defaultModel: z.string().nullable(),
  baseUrl: z.string().nullable(),
  invalidated: z.boolean(),
  updatedAt: z.string(),
});
export type LlmCredential = z.infer<typeof LlmCredential>;

export const GithubInstallation = z.object({
  installationId: z.number().int(),
  accountLogin: z.string(),
  accountType: z.enum(["Organization", "User"]),
});
export type GithubInstallation = z.infer<typeof GithubInstallation>;

export const GithubRepo = z.object({
  owner: z.string(),
  ownerKind: z.enum(["organization", "user"]),
  name: z.string(),
  defaultBranch: z.string(),
  private: z.boolean(),
});
export type GithubRepo = z.infer<typeof GithubRepo>;

/** Events pushed by `GET /events` (SSE). The event `id` is the change number of the log. */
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
  | { type: "conflict.created"; projectId: string; conflictId: string; kind: string; key: string }
  /** A new notification for the person signed in (KO-011): the screen reloads the bell and may show a banner. */
  | { type: "notification.created"; notificationId: string };
