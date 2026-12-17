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
  /** `synced`: in the last commit; `pending`: not on GitHub yet; `conflict`: to be resolved. */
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
  /** Repository and branch, for the link to the commit. */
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

/** Roles of an organization. `owner` and `admin` manage the organization, its keys and GitHub. */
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
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      /** The picture of its mark, if it has one, and the colour of the mark (`#rrggbb`; null: the theme's ink). */
      logo: z.string().nullable(),
      logoColor: z.string().nullable(),
      role: Role,
      /** The organization's projects she may read: what the organization pick shows (KO-102). */
      projectCount: z.number().int(),
      /** When she last opened it (ISO 8601), null if never: the pick lists the most recent first. */
      lastOpenedAt: z.string().nullable(),
    }),
  ),
  activeOrganizationId: z.string().nullable(),
  /**
   * What she confirmed at onboarding or in Settings (ADR 0007); null for each until she does: the "Langue et heure"
   * step shows while the language or the time zone is null (KO-110).
   */
  preferences: z.object({
    locale: z.string().nullable(),
    timeZone: z.string().nullable(),
    /** Whether the time zone follows the browser; true until she turns it off. */
    timeZoneAutomatic: z.boolean(),
    formatRegion: z.string().nullable(),
  }),
});
export type Me = z.infer<typeof Me>;

/** Accepted AI providers (same list as `LLM_PROVIDER_IDS` of `@koklo/domain`, checked by the API). */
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
  /** Last four characters of the key; the key itself never comes out. */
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
