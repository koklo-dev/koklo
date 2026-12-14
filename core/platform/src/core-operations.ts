/**
 * The core's own operations (ADR 0005): the person's bell and search ⌘K (KO-011), her language and time zone and the
 * organization's defaults (KO-022), a project's activity log (KO-024). They are served through the same
 * operations registry as modules' operations, so the three doors reach them (`/rpc/notifications/list`, MCP tool
 * `notifications_list`, the agent's tool). This file declares what they take and give; the API implements `run`.
 */
import { formatRegionSchema, localeSchema, timeZoneSchema } from "@koklo/kit";
import { oc } from "@orpc/contract";
import { z } from "zod";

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

/** A person's saved language, format region and time zone (ADR 0007). */
export const PersonPreferences = z.object({
  locale: z.string(),
  formatRegion: z.string().nullable(),
  timeZone: z.string(),
});
export type PersonPreferences = z.infer<typeof PersonPreferences>;

/** The organization's defaults, for its people who have not chosen yet. */
export const OrganizationDefaults = z.object({
  defaultLocale: z.string(),
  defaultTimeZone: z.string(),
});
export type OrganizationDefaults = z.infer<typeof OrganizationDefaults>;

/** What a core operation is, without its `run`: the API adds it (`defineOperation({ ...spec, run })`). */
export interface CoreOperationSpec<Input extends z.ZodType, Output extends z.ZodType> {
  readonly id: string;
  readonly summary: string;
  readonly permission:
    | typeof SELF_PERMISSION
    | typeof ORGANIZATION_MANAGE_PERMISSION
    | typeof PROJECT_READ_PERMISSION;
  readonly effect: "read" | "write";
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
      "Saves the signed-in person's interface language (BCP 47, e.g. fr-FR), IANA time zone (e.g. Africa/Lome) and optional format region (e.g. FR); used everywhere from then on.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({
      locale: localeSchema,
      timeZone: timeZoneSchema,
      /** Formats of another region ("English, formats: France"); null removes it, absent keeps it. */
      formatRegion: formatRegionSchema.nullable().optional(),
    }),
    output: PersonPreferences,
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
  },
  organization: {
    setDefaults: contractOf(coreOperationSpecs.organizationSetDefaults),
  },
};
export type CoreOperationsContract = typeof coreOperationsContract;
