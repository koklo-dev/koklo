import { oc } from "@orpc/contract";
import { z } from "zod";

/** Version de l'API : la changer à chaque modification non rétrocompatible du contrat. */
export const CONTRACT_VERSION = "0.2.0";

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

const messageRef = z.object({
  key: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

/** A notification as stored (KO-011): a message key and its parameters, rendered by the screen (KO-024). */
export const Notification = z.object({
  id: z.uuid(),
  /** The app a click opens, and the path inside its window. */
  app: z.string(),
  path: z.string().nullable(),
  projectId: z.uuid().nullable(),
  message: messageRef,
  detail: messageRef.nullable(),
  createdAt: z.string(),
  read: z.boolean(),
});
export type Notification = z.infer<typeof Notification>;

/** One result of search ⌘K, from a module's `search` operation (same shape as the Kit's `searchResult`). */
export const SearchItem = z.object({
  id: z.string(),
  title: z.string(),
  detail: messageRef.nullable(),
  app: z.string(),
  path: z.string(),
});
export type SearchItem = z.infer<typeof SearchItem>;

/** The results of one module, shown as one group. */
export const SearchGroup = z.object({ module: z.string(), items: z.array(SearchItem) });
export type SearchGroup = z.infer<typeof SearchGroup>;

const managerErrors = {
  FORBIDDEN: { status: 403, message: "Réservé au propriétaire et aux admins de l'organisation." },
} as const;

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
  me: {
    get: oc.output(Me),
  },
  settings: {
    llm: {
      list: oc.output(z.array(LlmCredential)),
      set: oc
        .errors({
          ...managerErrors,
          ENCRYPTION_UNAVAILABLE: {
            status: 503,
            message: "Chiffrement non configuré sur le serveur (KOKLO_ENCRYPTION_KEY).",
          },
          INVALID: { status: 422, message: "Valeur invalide." },
        })
        .input(
          z.object({
            provider: LlmProvider,
            apiKey: z.string().trim().min(8).max(500),
            defaultModel: z.string().trim().min(1).max(200).nullable().default(null),
            baseUrl: z.url().nullable().default(null),
          }),
        )
        .output(LlmCredential),
      remove: oc
        .errors(managerErrors)
        .input(z.object({ provider: LlmProvider }))
        .output(z.object({ ok: z.literal(true) })),
    },
  },
  github: {
    /** `configured` : l'application GitHub est installée côté serveur ; `local` : dépôts git locaux (développement). */
    status: oc.output(
      z.object({
        mode: z.enum(["github", "local"]),
        configured: z.boolean(),
        installations: z.array(GithubInstallation),
      }),
    ),
    /** Adresse d'installation de l'application GitHub, avec un état signé lié à la personne et à l'organisation. */
    installUrl: oc
      .errors({
        ...managerErrors,
        NOT_CONFIGURED: { status: 503, message: "Application GitHub non configurée." },
      })
      .output(z.object({ url: z.string() })),
    repos: oc
      .errors({ NOT_FOUND: { status: 404, message: "Installation introuvable." } })
      .input(z.object({ installationId: z.number().int() }))
      .output(z.array(GithubRepo)),
  },
  projects: {
    list: oc.output(z.array(Project)),
    create: oc
      .errors({
        ...managerErrors,
        INSTALLATION_REQUIRED: {
          status: 422,
          message: "Choisissez un dépôt d'une installation de l'application GitHub.",
        },
      })
      .input(
        z.object({
          name: z.string().min(1),
          /** Installation qui donne accès au dépôt ; facultative seulement avec des dépôts git locaux. */
          installationId: z.number().int().nullable().default(null),
          repoOwnerKind: z.enum(["organization", "user"]).default("organization"),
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
  notifications: {
    /** The person's notifications in the active organization, newest first, in batches ("Plus ancien"). */
    list: oc
      .input(
        z.object({
          /** `createdAt` of the last one shown, to load older ones. */
          before: z.iso.datetime({ offset: true }).optional(),
          limit: z.number().int().min(1).max(50).default(20),
        }),
      )
      .output(
        z.object({ items: z.array(Notification), unread: z.number().int(), hasMore: z.boolean() }),
      ),
    /** Marks the given notifications as read, or all of them ("Tout marquer comme lu"). */
    markRead: oc
      .input(z.object({ ids: z.array(z.uuid()).min(1).max(100).optional() }))
      .output(z.object({ unread: z.number().int() })),
  },
  search: {
    /** Search ⌘K: one group per module whose `search` operation the person may call. */
    query: oc
      .input(
        z.object({
          query: z.string().trim().min(1).max(200),
          projectId: z.uuid().nullable().default(null),
        }),
      )
      .output(z.object({ groups: z.array(SearchGroup) })),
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
  | { type: "conflict.created"; projectId: string; conflictId: string; kind: string; key: string }
  /** A new notification for the person signed in (KO-011): the screen reloads the bell and may show a banner. */
  | { type: "notification.created"; notificationId: string };
