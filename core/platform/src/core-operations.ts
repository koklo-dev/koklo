/**
 * The core's own operations (ADR 0005): the person's bell and search ⌘K (KO-011), her language and time zone and the
 * organization's defaults (KO-022), a project's activity log (KO-024), and since KO-019 who is signed in, the
 * organization's projects, their sync with git and its conflicts. They are served through the same
 * operations registry as modules' operations, so the three doors reach them (`/rpc/notifications/list`, MCP tool
 * `notifications_list`, the agent's tool). This file declares what they take and give; the API implements `run`.
 */
import { formatRegionSchema, localeSchema, SLUG_MAX, slugSchema, timeZoneSchema } from "@koklo/kit";
import { oc } from "@orpc/contract";
import { z } from "zod";
import { Conflict, LlmProvider, Me, Project, ProjectInput, Role, SyncStatus } from "./schemas.ts";

/**
 * Permission of the core's personal operations: every member of the active organization holds it, whatever her
 * roles, because the operation only ever touches what is hers (her notifications) or asks other operations, which
 * check their own permissions (search ⌘K). The same as the API's `OWN_PERMISSION` (agent tokens, confirmations,
 * KO-004): it is not in the access policy, and the pre-call checks skip `can` for it.
 */
export const SELF_PERMISSION = "person.self";

const messageRef = z.object({
  key: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

/**
 * A notification (KO-011): stored as a message key and its parameters, never a sentence; `text` and `detailText` are
 * the same rendered when read, in the reader's language, for agents and MCP clients (KO-024).
 */
export const Notification = z.object({
  id: z.uuid(),
  /** The app a click opens, and the path inside its window. */
  app: z.string(),
  path: z.string().nullable(),
  projectId: z.uuid().nullable(),
  message: messageRef,
  detail: messageRef.nullable(),
  text: z.string(),
  detailText: z.string().nullable(),
  createdAt: z.string(),
  read: z.boolean(),
});
export type Notification = z.infer<typeof Notification>;

/**
 * One entry of the activity log (KO-007): who, through which door, what, when. Stored as a message key and its
 * parameters; `author`, `text` and `when` are rendered when read, in the reader's language and time zone (KO-024). An
 * entry whose module was removed since reads "Action in {module}", never an error.
 */
export const ActivityEntry = z.object({
  id: z.uuid(),
  /** The operation that wrote, e.g. `idea.publish`. */
  operationId: z.string(),
  door: z.enum(["screen", "mcp", "agent"]).nullable(),
  /** The project version the action was about, when there is one. */
  version: z.string().nullable(),
  message: messageRef,
  /** "Awa", "Awa, through their agent" or "Koklo". */
  author: z.string(),
  /** "Awa waved", in the reader's language. */
  text: z.string(),
  occurredAt: z.string(),
  /** `occurredAt` in the reader's locale and time zone. */
  when: z.string(),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;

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

const unread = z.object({ unread: z.number().int() });

/** Owner and Admin hold it (`organization.*`); roles held inside a space never do (ADR 0006). */
export const ORGANIZATION_MANAGE_PERMISSION = "organization.manage";

/** Whoever may read a project may read its activity log (a core permission, checked on the input's `projectId`). */
export const PROJECT_READ_PERMISSION = "project.read";

/** Whoever writes in a project may retry its sync and settle its conflicts (developers, designers, Owner, Admin). */
export const PROJECT_WRITE_PERMISSION = "project.write";

/** Creating a project is managing the organization's projects: Owner and Admin (ADR 0006). */
export const PROJECT_MANAGE_PERMISSION = "project.manage";

/** Export everything the organization holds (KO-027): its Owner only, never an Admin or a space role. */
export const ORGANIZATION_EXPORT_PERMISSION = "organization.export";

/** Erase a member's account (KO-027): its Owner only. A person may always erase her own account. */
export const ORGANIZATION_ERASE_PERMISSION = "organization.erase";

/**
 * Seeing an organization one belongs to: held by every member, whatever the role, and checked on the organization the
 * call is about, not on the active one (a person picks among the organizations she is in, KO-102).
 */
export const TEAM_READ_PERMISSION = "team.read";

/**
 * Seeing who works in the spaces one reaches (KO-105, the Team widget): held by the agency's roles (Owner, Admin,
 * Developer, Designer), not by the client side, whose `*.read` does not match it.
 */
export const TEAM_MEMBERS_PERMISSION = "team.members";

/** A GDPR request just made (KO-027): a job prepares it; an export's link arrives by email. */
export const PrivacyRequest = z.object({
  requestId: z.uuid(),
  status: z.enum(["pending", "ready"]),
});
export type PrivacyRequest = z.infer<typeof PrivacyRequest>;

/** A person's saved language, format region and time zone (ADR 0007). */
export const PersonPreferences = z.object({
  locale: z.string(),
  formatRegion: z.string().nullable(),
  timeZone: z.string(),
  timeZoneAutomatic: z.boolean(),
});
export type PersonPreferences = z.infer<typeof PersonPreferences>;

/** The organization's defaults, for its people who have not chosen yet. */
export const OrganizationDefaults = z.object({
  defaultLocale: z.string(),
  defaultTimeZone: z.string(),
});
export type OrganizationDefaults = z.infer<typeof OrganizationDefaults>;

/** The colour of an organization's mark, `#rrggbb`: taken from its logo, or the theme's ink when it has none. */
export const LogoColor = z.string().regex(/^#[0-9a-f]{6}$/i);

/** A logo kept in the organization's own row: a small PNG, JPEG or WebP picture as a data URL (the screen shrinks it). */
export const LOGO_MAX_LENGTH = 80_000;
export const OrganizationLogo = z
  .string()
  .max(LOGO_MAX_LENGTH)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/);

/** The organization created: what the screen needs to go on (the person is its Owner, it is her active one). */
export const CreatedOrganization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  defaultLocale: z.string(),
  defaultTimeZone: z.string(),
});
export type CreatedOrganization = z.infer<typeof CreatedOrganization>;

/** An address checked: free, taken (or reserved) with another one suggested, or not an address at all. */
export const SlugCheck = z.object({
  slug: z.string(),
  status: z.enum(["free", "taken", "invalid"]),
  /** A free address close to the one typed, when it is taken. */
  suggestion: z.string().max(SLUG_MAX).nullable(),
});
export type SlugCheck = z.infer<typeof SlugCheck>;

/** A person of the organization as the Team widget shows her: name and role, no more. */
export const TeamPerson = z.object({ id: z.string(), name: z.string(), role: Role });
export type TeamPerson = z.infer<typeof TeamPerson>;

/** How many people the organization holds and who they are (KO-105). */
export const TeamSummary = z.object({
  /** The agency's people: every member that is not on the client side. */
  count: z.number().int(),
  /** The first of them, the Owner first, then by arrival; at most 6, enough for the faces on the desktop. */
  people: z.array(TeamPerson).max(6),
  /** The client side's people (clients and business people), by arrival; at most 6. */
  clients: z.array(TeamPerson).max(6),
  clientCount: z.number().int(),
});
export type TeamSummary = z.infer<typeof TeamSummary>;

/** What Koklo used this month on the organization's key (KO-105). */
export const MonthlyUsage = z.object({
  /** The UTC month the figures are about: `2026-12`. */
  month: z.string(),
  /** Input and output tokens together. */
  tokens: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  calls: z.number().int(),
  costMicroUsd: z.number().int(),
  /** The instance's monthly ceiling in micro-dollars (`KOKLO_AI_MONTHLY_BUDGET_USD`); null: none. */
  capMicroUsd: z.number().int().nullable(),
  /** The provider of the organization's working key; null: no key, or the provider refused it. */
  keyProvider: LlmProvider.nullable(),
  /** Tokens the organization planned for the month; null until it can set an allowance (follow-up KO-1202). */
  plannedTokens: z.number().int().nullable(),
  /** The project that used most, with its share in percent; null until usage is attributed to projects (KO-1202). */
  leadingProject: z
    .object({ name: z.string(), share: z.number().int().min(0).max(100) })
    .nullable(),
});
export type MonthlyUsage = z.infer<typeof MonthlyUsage>;

/** What a core operation is, without its `run`: the API adds it (`defineOperation({ ...spec, run })`). */
export interface CoreOperationSpec<Input extends z.ZodType, Output extends z.ZodType> {
  readonly id: string;
  readonly summary: string;
  readonly permission:
    | typeof SELF_PERMISSION
    | typeof ORGANIZATION_MANAGE_PERMISSION
    | typeof PROJECT_READ_PERMISSION
    | typeof PROJECT_WRITE_PERMISSION
    | typeof PROJECT_MANAGE_PERMISSION
    | typeof ORGANIZATION_EXPORT_PERMISSION
    | typeof TEAM_READ_PERMISSION
    | typeof TEAM_MEMBERS_PERMISSION;
  readonly effect: "read" | "write" | "irreversible";
  readonly input: Input;
  readonly output: Output;
}

const spec = <const Id extends string, Input extends z.ZodType, Output extends z.ZodType>(
  value: CoreOperationSpec<Input, Output> & { readonly id: Id },
) => value;

export const coreOperationSpecs = {
  notificationsList: spec({
    id: "notifications.list",
    summary:
      "Lists the signed-in person's notifications in her active organization, newest first, a batch at a time.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({
      /** `createdAt` of the last one shown, to load older ones ("Plus ancien"). */
      before: z.iso.datetime({ offset: true }).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    output: z.object({
      items: z.array(Notification),
      unread: z.number().int(),
      hasMore: z.boolean(),
    }),
  }),
  notificationsMarkRead: spec({
    id: "notifications.markRead",
    summary:
      "Marks some of the signed-in person's notifications as read; returns how many stay unread.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({ ids: z.array(z.uuid()).min(1).max(100) }),
    output: unread,
  }),
  notificationsMarkAllRead: spec({
    id: "notifications.markAllRead",
    summary:
      "Marks all of the signed-in person's notifications in her active organization as read.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({}),
    output: unread,
  }),
  activityList: spec({
    id: "activity.list",
    summary:
      "Lists a project's activity log, newest first: who did what, through which door and when, written in the reader's language and time zone.",
    permission: PROJECT_READ_PERMISSION,
    effect: "read",
    input: z.object({
      projectId: z.uuid(),
      /** `occurredAt` of the last entry shown, to load older ones. */
      before: z.iso.datetime({ offset: true }).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    output: z.object({ items: z.array(ActivityEntry), hasMore: z.boolean() }),
  }),
  searchQuery: spec({
    id: "search.query",
    summary:
      "Searches every enabled module the person may search (search ⌘K), one group of results per module.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({
      query: z.string().trim().min(1).max(200),
      /** The project open on the desktop; `null` on the organization's desktop. */
      projectId: z.uuid().nullable().default(null),
    }),
    output: z.object({ groups: z.array(SearchGroup) }),
  }),
  accountSetPreferences: spec({
    id: "account.setPreferences",
    summary:
      "Saves the signed-in person's interface language (BCP 47, e.g. fr-FR), IANA time zone (e.g. Africa/Lome), whether the time zone follows the browser (timeZoneAutomatic, default true) and optional format region (e.g. FR); used everywhere from then on.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({
      locale: localeSchema,
      timeZone: timeZoneSchema,
      /** Formats of another region ("English, formats: France"); null removes it, absent keeps it. */
      formatRegion: formatRegionSchema.nullable().optional(),
      /**
       * True (the default when absent) follows the browser's time zone, the chosen one serving where no browser tells;
       * false keeps the chosen zone even when the browser moves.
       */
      timeZoneAutomatic: z.boolean().optional(),
    }),
    output: PersonPreferences,
  }),
  accountExportData: spec({
    id: "account.exportData",
    summary:
      "Asks for a copy of everything Koklo holds about the signed-in person (an archive of JSON files, one folder per module); a job prepares it and a download link arrives by email.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({}).default({}),
    output: PrivacyRequest,
  }),
  accountErase: spec({
    id: "account.erase",
    summary:
      "Erases a person's account and personal data, irreversibly: the signed-in person's own, or, for the organization's Owner, a member's who belongs to no other organization. `confirmation` must be the account's email address. Past actions stay, by a former member.",
    permission: SELF_PERMISSION,
    effect: "irreversible",
    input: z.object({
      /** The person to erase; the signed-in person when left out. */
      userId: z.string().min(1).optional(),
      /** The email address of the account to erase, typed by the person who confirms. */
      confirmation: z.string().trim().min(1),
    }),
    output: PrivacyRequest,
  }),
  organizationExport: spec({
    id: "organization.export",
    summary:
      "Asks for an export of everything the active organization holds (an archive of JSON files, one folder per module), for its Owner; a job prepares it and a download link arrives by email.",
    permission: ORGANIZATION_EXPORT_PERMISSION,
    effect: "write",
    input: z.object({}).default({}),
    output: PrivacyRequest,
  }),
  organizationSetDefaults: spec({
    id: "organization.setDefaults",
    summary:
      "Sets the active organization's default language (BCP 47) and IANA time zone, used for its people who have not chosen theirs and for organization-wide deadlines.",
    permission: ORGANIZATION_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({ defaultLocale: localeSchema, defaultTimeZone: timeZoneSchema }),
    output: OrganizationDefaults,
  }),
  meGet: spec({
    id: "me.get",
    summary:
      "Tells who is signed in: the person, the organizations she belongs to with her role in each, and the active one.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: Me,
  }),
  teamSetActiveOrganization: spec({
    id: "team.setActiveOrganization",
    summary:
      "Picks the organization the signed-in person works in, among those she belongs to; it stays the active one until she picks another (the screen asks after each sign-in when she is in several).",
    permission: TEAM_READ_PERMISSION,
    effect: "write",
    input: z.object({ organizationId: z.string().min(1) }),
    output: z.object({ activeOrganizationId: z.string() }),
  }),
  teamCreateOrganization: spec({
    id: "team.createOrganization",
    summary:
      "Creates the organization of a signed-in person who has none yet: she becomes its Owner, its language for projects (default_locale) is the one given, its time zone is hers, and its Product space is created with her as lead. The address (slug) must be free: check it with team.checkSlug.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({
      name: z.string().trim().min(1).max(80),
      slug: slugSchema,
      /** The language of the organization's new projects (BCP 47): hers when left out. */
      defaultLocale: localeSchema.optional(),
      logo: OrganizationLogo.optional(),
      logoColor: LogoColor.optional(),
    }),
    output: CreatedOrganization,
  }),
  teamCheckSlug: spec({
    id: "team.checkSlug",
    summary:
      "Tells whether an organization address (lowercase letters, digits and hyphens, 2 to 40 characters) is free, and suggests another one when it is taken.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({ slug: z.string().max(100) }),
    output: SlugCheck,
  }),
  teamSummary: spec({
    id: "team.summary",
    summary:
      "Tells who is in the active organization: how many people the agency has, the first of them with their roles (the Owner first), and the client side apart. For the agency's own people, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: TeamSummary,
  }),
  agentMonthlyUsage: spec({
    id: "agent.monthlyUsage",
    summary:
      "Tells what Koklo's agent used this month (UTC) on the organization's AI key: calls, tokens, metered cost, the monthly ceiling if the instance sets one, and the provider of the working key.",
    permission: ORGANIZATION_MANAGE_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: MonthlyUsage,
  }),
  projectsList: spec({
    id: "projects.list",
    summary:
      "Lists the projects of the active organization the person may read, oldest first, with their repository.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: z.array(Project),
  }),
  projectsCreate: spec({
    id: "projects.create",
    summary:
      "Creates a project in the organization's Product space, kept in step with a git repository and branch; with the GitHub app, the repository must belong to one of its installations.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({
      name: z.string().min(1),
      /** The installation that gives access to the repository; optional only with local git repositories. */
      installationId: z.number().int().nullable().default(null),
      repoOwnerKind: z.enum(["organization", "user"]).default("organization"),
      repoOwner: z.string().min(1),
      repoName: z.string().min(1),
      branch: z.string().min(1).default("main"),
      specPath: z.string().nullable().default("spec"),
    }),
    output: Project,
  }),
  syncStatus: spec({
    id: "sync.status",
    summary:
      "Gives the state of a project's sync with its git repository: pending changes, conflicts, last commit, last error.",
    permission: PROJECT_READ_PERMISSION,
    effect: "read",
    input: ProjectInput,
    output: SyncStatus,
  }),
  syncRetry: spec({
    id: "sync.retry",
    summary: "Asks for a project's sync with its git repository to run now, after a failure.",
    permission: PROJECT_WRITE_PERMISSION,
    effect: "write",
    input: ProjectInput,
    output: z.object({ queued: z.boolean() }),
  }),
  conflictsList: spec({
    id: "conflicts.list",
    summary:
      "Lists a project's unresolved conflicts: spec items changed both in Koklo and in git, field by field, newest first.",
    permission: PROJECT_READ_PERMISSION,
    effect: "read",
    input: ProjectInput,
    output: z.array(Conflict),
  }),
  conflictsResolve: spec({
    id: "conflicts.resolve",
    summary:
      "Settles a conflict: `ours` sends Koklo's value to git, `theirs` replaces it with git's value.",
    permission: PROJECT_WRITE_PERMISSION,
    effect: "write",
    input: ProjectInput.extend({ conflictId: z.uuid(), choice: z.enum(["ours", "theirs"]) }),
    output: z.object({ ok: z.literal(true) }),
  }),
} as const;

const contractOf = <Input extends z.ZodType, Output extends z.ZodType>(
  value: CoreOperationSpec<Input, Output>,
) => oc.input(value.input).output(value.output);

/** The screen door of the core's operations, keyed like their routes (`/rpc/notifications/list`). */
export const coreOperationsContract = {
  notifications: {
    list: contractOf(coreOperationSpecs.notificationsList),
    markRead: contractOf(coreOperationSpecs.notificationsMarkRead),
    markAllRead: contractOf(coreOperationSpecs.notificationsMarkAllRead),
  },
  activity: {
    list: contractOf(coreOperationSpecs.activityList),
  },
  search: {
    query: contractOf(coreOperationSpecs.searchQuery),
  },
  account: {
    setPreferences: contractOf(coreOperationSpecs.accountSetPreferences),
    exportData: contractOf(coreOperationSpecs.accountExportData),
    erase: contractOf(coreOperationSpecs.accountErase),
  },
  organization: {
    setDefaults: contractOf(coreOperationSpecs.organizationSetDefaults),
    export: contractOf(coreOperationSpecs.organizationExport),
  },
  me: {
    get: contractOf(coreOperationSpecs.meGet),
  },
  team: {
    setActiveOrganization: contractOf(coreOperationSpecs.teamSetActiveOrganization),
    createOrganization: contractOf(coreOperationSpecs.teamCreateOrganization),
    checkSlug: contractOf(coreOperationSpecs.teamCheckSlug),
    summary: contractOf(coreOperationSpecs.teamSummary),
  },
  agent: {
    monthlyUsage: contractOf(coreOperationSpecs.agentMonthlyUsage),
  },
  projects: {
    list: contractOf(coreOperationSpecs.projectsList),
    create: contractOf(coreOperationSpecs.projectsCreate),
  },
  sync: {
    status: contractOf(coreOperationSpecs.syncStatus),
    retry: contractOf(coreOperationSpecs.syncRetry),
  },
  conflicts: {
    list: contractOf(coreOperationSpecs.conflictsList),
    resolve: contractOf(coreOperationSpecs.conflictsResolve),
  },
};
export type CoreOperationsContract = typeof coreOperationsContract;
