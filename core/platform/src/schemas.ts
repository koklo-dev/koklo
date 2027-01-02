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

/**
 * Where a project stands on its way (ADR 0002): the six stages of the journey, which the project desktop and the
 * organization's tiles name. It comes from the project's current version (`stageOfVersion`).
 */
export const PROJECT_STAGES = [
  "idea",
  "framing",
  "validation",
  "construction",
  "acceptance",
  "delivery",
] as const;
export const ProjectStage = z.enum(PROJECT_STAGES);
export type ProjectStage = z.infer<typeof ProjectStage>;

/** The number of the version every project starts with (ADR 0002). */
export const FIRST_VERSION = "0.1.0";

/** The colours a project's tile can take (boards FinOrg*); one is picked from the project's id, so a rename keeps it. */
const PROJECT_COLORS = ["#5b3fd9", "#0e7490", "#b45309", "#be185d", "#15803d", "#1d4ed8"] as const;

/** The colour of a project's tile, `#rrggbb`: always the same for the same project. */
export function projectColorOf(projectId: string): string {
  let hash = 0;
  for (const char of projectId) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? PROJECT_COLORS[0];
}

export const Project = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The agency's repository, told to the agency's roles only: null for the client side. */
  repoOwner: z.string().nullable(),
  repoName: z.string().nullable(),
  branch: z.string().nullable(),
  /** The idea in one sentence the person gave when she created the project; null when she gave none. */
  description: z.string().nullable(),
  /** The language Koklo writes the project's spec in (ADR 0007), a BCP 47 tag. */
  contentLocale: z.string(),
  /** The colour of the project's tile on the organization's desktop, `#rrggbb`. */
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  /**
   * The version the project works towards (`0.1.0`), and where it stands: told to the agency's roles, as the version the
   * person's desktop follows (KO-603: picked in the badge's menu, else the current one). The client side
   * sees no stage name, and no version number but the one handed to her to validate (KO-506: her badge reads "v0.1.0 · à
   * valider par vous"), so `stage` is null for her and `version` too while nothing waits for her (ux-rules, "Client
   * side").
   */
  version: z.string().nullable(),
  stage: ProjectStage.nullable(),
});
export type Project = z.infer<typeof Project>;

/**
 * What a Client space's desktop is made of, as the server tells it (KO-306): the spaces she reaches, the modules enabled
 * there and the projects shared with them, each with the stage it stands at and the person of the agency who shared it.
 * Nothing else: no member of the agency, no other project, no usage. `kind` is `team` for anyone who is not on the client
 * side, whose desktop is the organization's and needs none of this.
 */
export const ClientDesktop = z.object({
  kind: z.enum(["team", "client"]),
  /** The agency's name as the client reads it; null for the team. */
  agency: z.string().nullable(),
  spaces: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      /** The modules enabled in this space: the desktop shows the shared views of those only. */
      modules: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({
      id: z.uuid(),
      /** The space of hers the project is shared with: its modules are the ones that apply to the project. */
      spaceId: z.uuid(),
      /** Where the project stands on its way, the six stages she reads in her own words. */
      stage: ProjectStage,
      /**
       * A version was handed to her and is not back in the agency's framing (KO-507): the one waiting for her, one she
       * signed, or one she sent back with her changes. What she reads of a version (its spec, her validations) shows
       * from then on, even when the current version is back in framing or is the next one.
       */
      versionHanded: z.boolean(),
      /**
       * She signed the acceptance report of the current version (KO-1010): her badge reads "bientôt en ligne" until it
       * goes live (KO-1012). Absent means not yet.
       */
      accepted: z.boolean().optional(),
      /**
       * The version being prepared after one she signed (KO-608, board FinMarieCeQuiChangeBureau): its number, the
       * number of the last version she signed and whether that one is live (delivered). The one moment she is told a
       * number besides the version handed to her: "v0.2.0 · en préparation", "version 0.1.0 en ligne". Null for a first
       * version, and while no version after a signed one is open.
       */
      release: z.object({ version: z.string(), signed: z.string(), live: z.boolean() }).nullable(),
      /** When the idea was published (ISO 8601), once it was. */
      ideaPublishedAt: z.string().nullable(),
      /** The person who shared the project with her space: her contact at the agency. Her name only. */
      contact: z.object({ name: z.string() }).nullable(),
    }),
  ),
});
export type ClientDesktop = z.infer<typeof ClientDesktop>;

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
      /** When she joined it (ISO 8601): the desktop welcomes a new arrival for her first days (KO-303). */
      joinedAt: z.string(),
      /** When she last opened it (ISO 8601), null if never: the pick lists the most recent first. */
      lastOpenedAt: z.string().nullable(),
      /** Whether the organization has an AI key that works: Koklo, when opened, says it needs one otherwise (KO-104). */
      hasAiKey: z.boolean(),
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

/** Why a key was not accepted: a closed list, each with one plain sentence for the person (KO-104). */
export const AI_KEY_REFUSALS = [
  "refused",
  "quota",
  "rate_limited",
  "model_not_found",
  "timeout",
  "unreachable",
  "invalid",
] as const;
export const AiKeyRefusal = z.enum(AI_KEY_REFUSALS);
export type AiKeyRefusal = z.infer<typeof AiKeyRefusal>;

/** A model name as the providers write it: letters, digits and `. _ : -`, at most one `/` (never a path). */
export const AiModelName = z
  .string()
  .trim()
  .regex(/^(?!.*\.\.)[A-Za-z0-9._:-]{1,128}(?:\/[A-Za-z0-9._:-]{1,128})?$/);

/**
 * What trying a key tells: it wrote the test sentence with that model, or it did not and the person reads why in a
 * plain sentence in her language (`message`; the provider's own words are never passed on).
 */
export const AiKeyCheck = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), model: z.string(), sentence: z.string() }),
  z.object({ ok: z.literal(false), reason: AiKeyRefusal, message: z.string() }),
]);
export type AiKeyCheck = z.infer<typeof AiKeyCheck>;

/** What saving a key gives: the stored key (last four characters only) once it was checked, or why it was not saved. */
export const AiKeySaved = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    model: z.string(),
    sentence: z.string(),
    credential: LlmCredential,
  }),
  z.object({ ok: z.literal(false), reason: AiKeyRefusal, message: z.string() }),
]);
export type AiKeySaved = z.infer<typeof AiKeySaved>;

export const GithubInstallation = z.object({
  installationId: z.number().int(),
  accountLogin: z.string(),
  accountType: z.enum(["Organization", "User"]),
  /** When GitHub refused the installation's access (ISO 8601): Settings offers to renew it (KO-105). */
  tokenExpiredAt: z.string().nullable(),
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
      /** The change writes the element's evolution for this version (KO-604): `version` is then the evolution's. */
      targetVersionId?: string;
    }
  | ({ type: "sync.status"; projectId: string } & Omit<SyncStatus, "repo">)
  | { type: "conflict.created"; projectId: string; conflictId: string; kind: string; key: string }
  /** A deliverable's state changed (KO-407): what shows the framing or the Functional spec reads again. */
  | { type: "framing.changed"; projectId: string }
  /** A new notification for the person signed in (KO-011): the screen reloads the bell and may show a banner. */
  | { type: "notification.created"; notificationId: string }
  /**
   * A module emitted an event about the project (KO-007), as a notice without its payload: the screen reads again what
   * it shows of that module only (KO-804: a drawing's steps arrive live; KO-1280).
   */
  | {
      type: "module.event";
      eventId: string;
      name: string;
      /** The module that emitted it, `tickets` for `tickets.changed`. */
      module: string;
      organizationId: string;
      spaceId: string | null;
      projectId: string | null;
    };
