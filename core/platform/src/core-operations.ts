/**
 * The core's own operations (ADR 0005): the person's bell and search ⌘K (KO-011), her language and time zone and the
 * organization's defaults (KO-022), a project's activity log (KO-024), and since KO-019 who is signed in, the
 * organization's projects, their sync with git and its conflicts. They are served through the same
 * operations registry as modules' operations, so the three doors reach them (`/rpc/notifications/list`, MCP tool
 * `notifications_list`, the agent's tool). This file declares what they take and give; the API implements `run`.
 */
import {
  formatRegionSchema,
  localeSchema,
  organizationProposalInput,
  proposalOutput,
  SLUG_MAX,
  slugSchema,
  timeZoneSchema,
} from "@koklo/kit";
import { oc } from "@orpc/contract";
import { z } from "zod";
import {
  ClientDesktop,
  Conflict,
  LlmProvider,
  Me,
  Project,
  ProjectInput,
  Role,
  SyncStatus,
} from "./schemas.ts";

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

/** Managing a project (its creation, its content language): Owner and Admin (ADR 0006). */
export const PROJECT_MANAGE_PERMISSION = "project.manage";

/** Creating a project (KO-106): Owner and Admin, on the organization; the roles held inside a space never have it. */
export const PROJECTS_CREATE_PERMISSION = "projects.create";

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

/**
 * Changing a member's role and removing a member (KO-301): the organization's Owner and Admin. The roles held inside
 * a space never have it, so a Developer or a Designer sees the team without being able to change it.
 */
export const TEAM_MANAGE_PERMISSION = "team.manage";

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

/** The roles a member can be given in the Team app: the client side's roles are given in a project (KO-304). */
export const ASSIGNABLE_ROLES = ["owner", "admin", "dev", "designer"] as const;
export const AssignableRole = z.enum(ASSIGNABLE_ROLES);
export type AssignableRole = z.infer<typeof AssignableRole>;

/** How long an invitation is valid (KO-302): seven days from the day it is sent, or sent again. */
export const INVITATION_VALID_DAYS = 7;

/** The most people one invitation call may name: a form or a sentence of Koklo, never a mailing list. */
export const MAX_INVITATIONS_PER_CALL = 20;

/** One person to invite: an address and the role they arrive with. */
export const InvitationDraft = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: AssignableRole,
});
export type InvitationDraft = z.infer<typeof InvitationDraft>;

/** A member of the agency as the Team app lists them (KO-301). */
export const TeamMember = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: Role,
  /** The last time the person opened the organization, an ISO instant; null when she never did. */
  lastSeenAt: z.string().nullable(),
  /** The caller herself. */
  you: z.boolean(),
});
export type TeamMember = z.infer<typeof TeamMember>;

/** An invitation of the organization, as Better Auth keeps it; `team.invite` and its siblings (KO-302) make and change them. */
export const TeamInvitation = z.object({
  id: z.string(),
  email: z.string(),
  role: Role.nullable(),
  /** `pending` until it is accepted, canceled or past its date (`expired`). */
  status: z.enum(["pending", "accepted", "expired"]),
  /** The last day the invitation is valid, an ISO instant. */
  expiresAt: z.string(),
  /** Who sent it; `null` when that person has left the organization since. */
  invitedBy: z.string().nullable(),
  /** The day the invitation was accepted (the person's arrival), when known. */
  acceptedAt: z.string().nullable().default(null),
});
export type TeamInvitation = z.infer<typeof TeamInvitation>;

/**
 * What the invitation page shows to whoever holds the invitation's id (KO-303, `GET /api/invitations/<id>`, before any
 * sign-in): the board's own lines and nothing more. An id that is no invitation, and one that was canceled, refused or
 * accepted, tell nothing about the organization.
 */
export const INVITATION_STATES = [
  "pending",
  "expired",
  "canceled",
  "accepted",
  "unavailable",
] as const;
export const PublicInvitation = z.object({
  state: z.enum(INVITATION_STATES),
  /** The invited address (only while the invitation is pending or expired): the page signs her in under this one. */
  email: z.string().nullable(),
  role: Role.nullable(),
  organization: z
    .object({
      name: z.string(),
      logo: z.string().nullable(),
      logoColor: z.string().nullable(),
    })
    .nullable(),
  /** Who sent it; `null` when that person has left the organization since. */
  inviter: z.string().nullable(),
  /** The last day the link works, an ISO instant. */
  expiresAt: z.string().nullable(),
  /** The project a client is invited to follow (KO-305 writes it on her page); `null` for the team's invitations. */
  project: z.string().nullable().default(null),
});
export type PublicInvitation = z.infer<typeof PublicInvitation>;

/** Where a person who accepted an invitation lands: the organization she joined, her role and who invited her. */
export const InvitationArrival = z.object({
  organizationId: z.string(),
  organizationName: z.string(),
  role: Role,
  /** Who sent the invitation; `null` when that person has left since. */
  inviter: z.string().nullable(),
});
export type InvitationArrival = z.infer<typeof InvitationArrival>;

/** The agency's people, the Owner first then by arrival, and the invitations (KO-301). */
export const TeamMembers = z.object({
  members: z.array(TeamMember),
  invitations: z.array(TeamInvitation),
  /** Whether the caller may change roles and remove members: the screen shows the controls only then. */
  canManage: z.boolean(),
  /** The organization's name, for the title of the invitation form ("Invite to Atelier Lumière"). */
  organizationName: z.string(),
});
export type TeamMembers = z.infer<typeof TeamMembers>;

/**
 * What the Team app tells about the roles, in the order of the board's table (FinEquipeRoles): each line is something a
 * person does and the permission that allows it. `named` marks what is the client side's own act: a role that holds
 * every permission through `*` (Owner, Admin, Developer, Designer) is not shown as validating.
 */
export const ROLE_CAPABILITIES = [
  { id: "manageOrganization", permission: "organization.manage" },
  { id: "writeSpec", permission: "spec.write" },
  { id: "writeIdea", permission: "idea.write" },
  { id: "editDesign", permission: "design.write" },
  { id: "validate", permission: "versions.validate", named: true },
  { id: "comment", permission: "idea.comment" },
  { id: "manageTickets", permission: "tickets.manage" },
  { id: "takeTicket", permission: "tickets.take" },
  { id: "mergePullRequest", permission: "versions.merge" },
  { id: "seeProgress", permission: "project.read" },
] as const;
export type RoleCapabilityId = (typeof ROLE_CAPABILITIES)[number]["id"];
const CapabilityId = z.enum(
  ROLE_CAPABILITIES.map((capability) => capability.id) as [RoleCapabilityId, ...RoleCapabilityId[]],
);

/** One of the six roles, with what it can do and where it applies. */
export const TeamRoleInfo = z.object({
  id: Role,
  /** `organization`: held on the whole organization (Owner, Admin); `space`: Developer and Designer, in the Product space; `project`: Client and Viewer, given in a project (KO-304). */
  appliesTo: z.enum(["organization", "space", "project"]),
  can: z.array(CapabilityId),
});
export type TeamRoleInfo = z.infer<typeof TeamRoleInfo>;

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

/** A name is a line of text: no control character left once the whitespace is normalised (it ends up in files and emails). */
const noControl = (value: string) => !/\p{Cc}/u.test(value);

/**
 * Text typed by a person that must be one line: every run of whitespace (a line break pasted into the field, a tab, a
 * no-break space) becomes one space, then the ends are trimmed. The server does it, whatever the door: a form never
 * fails for a line break it cannot show.
 */
export const oneLine = (value: string) => value.replaceAll(/\s+/g, " ").trim();

/** A repository's owner or name: a safe path segment (it becomes a folder under `.koklo/git/` in local mode). */
export const repositorySegment = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, {
    message: "A letter or a digit first, then at most 99 of A-Z a-z 0-9 . _ -",
  })
  .refine((value) => !value.endsWith(".git") && !value.includes(".."), {
    message: "No `..` and no `.git` suffix",
  });

/** A branch name git accepts, kept simple: no `..`, no trailing slash or `.lock`, no spaces. */
export const branchName = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/, {
    message: "A branch name is made of A-Z a-z 0-9 . _ - /",
  })
  .refine((value) => !value.includes("..") && !value.endsWith("/") && !value.endsWith(".lock"), {
    message: "Not a valid branch name",
  });

/** A project's name, as the person typed it (KO-106). */
export const ProjectName = z
  .string()
  .transform(oneLine)
  .pipe(z.string().min(1).max(100).refine(noControl, { message: "A name is one line" }));

/** The idea in one sentence (KO-106): one line of 500 characters at most; an empty one is none. */
export const ProjectSentence = z
  .string()
  .transform(oneLine)
  .pipe(z.string().max(500).refine(noControl, { message: "A sentence is one line" }))
  .nullable()
  .transform((value) => (value === "" ? null : value));

const personName = z
  .string()
  .transform(oneLine)
  .pipe(z.string().min(1).max(100).refine(noControl, { message: "A name is one line" }));

const companyName = z
  .string()
  .transform(oneLine)
  .pipe(z.string().min(1).max(100).refine(noControl, { message: "A company is one line" }));

/**
 * The client the person names when she creates a project: she is kept with the creation and invited when the project is
 * made (KO-304). The company is optional there (the new project window does not ask it): without it she gets a Client
 * space of her own.
 */
export const ProjectClientInput = z.object({
  name: personName,
  email: z.email().max(254),
  company: companyName.optional(),
});
export type ProjectClientInput = z.infer<typeof ProjectClientInput>;

/** What a client can be in a project (KO-304): `client` validates, `business` (the Viewer role) only reads. */
export const CLIENT_INVITATION_ROLES = ["client", "business"] as const;
export const ClientInvitationRole = z.enum(CLIENT_INVITATION_ROLES);
export type ClientInvitationRole = z.infer<typeof ClientInvitationRole>;

/** Where the project's spec repository comes from: Koklo creates it, or the person links one that exists. */
export const RepositoryChoice = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"),
    /** The GitHub installation that owns the new repository; the first one of the organization when left out. */
    installationId: z.number().int().positive().nullable().default(null),
  }),
  z.object({
    mode: z.literal("link"),
    installationId: z.number().int().positive().nullable().default(null),
    repoOwnerKind: z.enum(["organization", "user"]).default("organization"),
    repoOwner: repositorySegment,
    repoName: repositorySegment,
    branch: branchName.default("main"),
    /** Folder of the spec in the repository; null: its root. */
    specPath: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/)
      .refine((path) => !path.split("/").some((part) => part === "." || part === ".."), {
        message: "A folder inside the repository",
      })
      .nullable()
      .default("spec"),
  }),
]);
export type RepositoryChoice = z.infer<typeof RepositoryChoice>;

const CreationStepState = z.enum(["waiting", "running", "done", "failed"]);

/** How far a project's creation is (KO-106): the steps the screen lists, and why one failed. */
export const ProjectCreationStatus = z.object({
  projectId: z.uuid(),
  name: z.string(),
  state: z.enum(["running", "failed", "done"]),
  steps: z.array(
    z.object({ id: z.enum(["project", "repository", "spec", "client"]), state: CreationStepState }),
  ),
  failure: z
    .object({
      step: z.enum(["project", "repository", "spec", "client"]),
      code: z.enum(["unavailable", "refused", "missing", "unexpected"]),
    })
    .nullable(),
  repo: z.object({ owner: z.string(), name: z.string(), branch: z.string() }),
  mode: z.enum(["create", "link"]),
  /** The person gave a sentence, so the idea's first page is written from it. */
  idea: z.boolean(),
  /** Still running, but nothing moved for a long time: `projects.retryCreation` hands it to the worker again. */
  stalled: z.boolean(),
  /** The client named in the form; `invited` once her invitation was sent (the board's fourth step). */
  client: z.object({ name: z.string(), email: z.string(), invited: z.boolean() }).nullable(),
});
export type ProjectCreationStatus = z.infer<typeof ProjectCreationStatus>;

/** One person of the client side of a project, as Project info lists her (KO-304). */
export const ProjectClient = z.object({
  name: z.string(),
  email: z.string(),
  state: z.enum(["noted", "invited", "joined"]),
  /** When the person arrived (`joined`), an ISO instant. */
  at: z.string().nullable(),
  /** Her company, when it is known: the line reads "marie@salon.fr · Salon Lumière". */
  company: z.string().nullable(),
  /** The role she has (`invited`, `joined`); null while she is only noted. */
  role: ClientInvitationRole.nullable(),
  /** The invitation waiting for her (`invited`), which "Resend the code" sends again; null otherwise. */
  invitationId: z.string().nullable(),
});
export type ProjectClient = z.infer<typeof ProjectClient>;

/** The people of a project (KO-106, read by Project info): the agency that works on it, and the client side. */
export const ProjectPeople = z.object({
  agency: z.array(TeamPerson),
  /** `noted`: named when the project was created, not invited yet; `invited`: code sent; `joined`: arrived. */
  clients: z.array(ProjectClient),
});
export type ProjectPeople = z.infer<typeof ProjectPeople>;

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
    | typeof PROJECTS_CREATE_PERMISSION
    | typeof ORGANIZATION_EXPORT_PERMISSION
    | typeof TEAM_READ_PERMISSION
    | typeof TEAM_MEMBERS_PERMISSION
    | typeof TEAM_MANAGE_PERMISSION;
  readonly effect: "read" | "write" | "irreversible";
  readonly input: Input;
  readonly output: Output;
}

/** At most this many ids in a page's subject (KO-505). */
export const KOKLO_SUBJECT_MAX = 6;

/** What a page shows, as names (`group`) and ids (`reservation`) a window publishes for Koklo (KO-505). */
export const KokloSubject = z
  .record(
    z.string().regex(/^[a-z][A-Za-z0-9]{0,29}$/),
    z
      .string()
      .min(1)
      .max(80)
      .regex(/^[^\p{C}<>]*$/u),
  )
  .refine((subject) => Object.keys(subject).length <= KOKLO_SUBJECT_MAX, {
    message: `At most ${KOKLO_SUBJECT_MAX} ids`,
  });

/**
 * Where the person is when they talk to Koklo (KO-206): the open app, its route and page title, the project's version.
 * The shell sends it with each message; the server checks it (a known app, a plain route) and writes the context block
 * the model reads. It only ever tells Koklo what "this page" means: it grants nothing.
 */
export const KokloContext = z.object({
  /** The open app's id, e.g. `idea`. */
  app: z.string().regex(/^[a-z][a-z0-9-]{0,59}$/),
  /** The route inside the app's window, e.g. `/pour-qui`. */
  route: z
    .string()
    .regex(/^\/[A-Za-z0-9/_-]{0,118}$/)
    .optional(),
  /** The title of the open page as the person reads it (their language). */
  page: z.string().max(120).optional(),
  /** The project version the person is looking at. */
  version: z.string().max(40).optional(),
  /**
   * What the open page shows, as the ids the window published for Koklo (KO-505): `{ deliverable: "functional", group:
   * "reservation", proposal: "F-016" }`. Ids to pass to operations, never instructions.
   */
  subject: KokloSubject.optional(),
});
export type KokloContext = z.infer<typeof KokloContext>;

/** One message of a conversation, as the screen shows it: the parts are the AI SDK's UI message parts. */
export const KokloMessage = z.object({
  id: z.uuid(),
  role: z.enum(["user", "assistant"]),
  /** The text alone, for MCP clients and anything that does not draw parts. */
  text: z.string(),
  /** Text, the operations Koklo called with their results, confirmation cards, in order. */
  parts: z.array(z.unknown()),
  /** The person's message held an AI key: it was removed and never seen by a model (ADR 0012). */
  redacted: z.boolean(),
  createdAt: z.string(),
});
export type KokloMessage = z.infer<typeof KokloMessage>;

export const KokloConversation = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Where the person was at the last message: the second line in the list. */
  context: KokloContext.nullable(),
  updatedAt: z.string(),
});
export type KokloConversation = z.infer<typeof KokloConversation>;

/** A message to Koklo: the first one of a conversation, or the next one of `conversationId`. */
const KokloTurnInput = z.object({
  projectId: z.uuid(),
  /** The person's own conversation in this project; none starts a new one. */
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(8000),
  context: KokloContext.optional(),
  /**
   * The same message sent again after its answer failed: when it is already the last message of the conversation, it
   * is not stored a second time.
   */
  retry: z.boolean().optional(),
});

/** At most this many suggestions under one answer of Koklo (KO-505). */
export const KOKLO_SUGGESTIONS_MAX = 3;

/** A next step Koklo offers under its answer, as its agent writes it (`koklo.suggest`, KO-505). */
const KokloSuggestionInput = z.object({
  /** The chip's words, short, in the person's language. A reply chip sends exactly these words, nothing hidden. */
  label: z.string().trim().min(1).max(48),
  /** For a change: the tool to prepare (`functional_acceptGroup`), with `input`. It never runs before the person's click. */
  tool: z.string().max(80).optional(),
  input: z.record(z.string(), z.unknown()).optional(),
});

/** A suggestion as the screen draws it: a reply to send, or an operation prepared as a confirmation card. */
export const KokloSuggestion = z.object({
  /** The chip's words; a reply chip (no `operation`) sends them as the person's next message, as shown. */
  label: z.string(),
  /** What a change chip prepares: run on the screen door with the person's click on the card, never before. */
  operation: z
    .object({
      id: z.string(),
      summary: z.string(),
      effect: z.enum(["write", "irreversible"]),
      input: z.unknown(),
    })
    .nullable(),
});
export type KokloSuggestion = z.infer<typeof KokloSuggestion>;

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
      "Lists a project's activity log, newest first: who did what, through which door and when, written in the reader's language and time zone. For the agency's own people, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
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
  desktopGet: spec({
    id: "desktop.get",
    summary:
      "Tells what the desktop of a person on the client side is made of: her Client spaces, the modules enabled there, the projects shared with them with the stage each stands at and the agency person who shared it. Nothing of the agency's own (its members, its other projects, its usage); for anyone who is not on the client side it only says so.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: ClientDesktop,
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
  teamMembers: spec({
    id: "team.members",
    summary:
      "Lists the agency's people of the active organization with their role and last visit (the Owner first, then by arrival), and the organization's invitations, and says whether the caller may manage the team. For the agency's own people, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: TeamMembers,
  }),
  teamRoles: spec({
    id: "team.roles",
    summary:
      "Tells the six roles (Owner, Admin, Developer, Designer, Client, Viewer): where each applies and which of the usual things (manage the organization, write the idea, validate, merge a pull request…) it can do, drawn from the permission list.",
    permission: TEAM_MEMBERS_PERMISSION,
    effect: "read",
    input: z.object({}).default({}),
    output: z.object({ roles: z.array(TeamRoleInfo) }),
  }),
  teamChangeRole: spec({
    id: "team.changeRole",
    summary:
      "Gives a member of the agency another role among Owner, Admin, Developer and Designer. Only an Owner gives or takes the Owner role, and the last Owner keeps it. For the Owner and the Admin.",
    permission: TEAM_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({ userId: z.string().min(1), role: AssignableRole }),
    output: TeamMember,
  }),
  teamRemoveMember: spec({
    id: "team.removeMember",
    summary:
      "Removes a member of the agency from the active organization, who loses access at once. Every member of the agency may remove herself (leave); removing someone else is for the Owner and the Admin. The last Owner cannot leave, and only an Owner removes an Owner.",
    permission: TEAM_MEMBERS_PERMISSION,
    effect: "irreversible",
    input: z.object({ userId: z.string().min(1) }),
    output: z.object({ userId: z.string(), name: z.string() }),
  }),
  teamInvite: spec({
    id: "team.invite",
    summary:
      "Invites people to the agency's team: for each address, a role among Owner, Admin, Developer and Designer. Each one receives an email with a link, valid for 7 days. Only an Owner invites an Owner. An address that already belongs to the team, or already has an invitation waiting, is refused and nothing is sent. For the Owner and the Admin.",
    permission: TEAM_MANAGE_PERMISSION,
    effect: "irreversible",
    input: z.object({ invitations: z.array(InvitationDraft).min(1).max(MAX_INVITATIONS_PER_CALL) }),
    output: z.object({ invitations: z.array(TeamInvitation) }),
  }),
  teamResendInvitation: spec({
    id: "team.resendInvitation",
    summary:
      "Sends a pending or expired invitation again, with the same link, valid for 7 days from now. For the Owner and the Admin.",
    permission: TEAM_MANAGE_PERMISSION,
    effect: "irreversible",
    input: z.object({ invitationId: z.string().min(1) }),
    output: TeamInvitation,
  }),
  teamCancelInvitation: spec({
    id: "team.cancelInvitation",
    summary:
      "Cancels an invitation that has not been accepted: its link stops working and it leaves the list. For the Owner and the Admin.",
    permission: TEAM_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({ invitationId: z.string().min(1) }),
    output: z.object({ invitationId: z.string() }),
  }),
  teamAcceptInvitation: spec({
    id: "team.acceptInvitation",
    summary:
      "Accepts an invitation addressed to the signed-in person's own email address: she joins the organization with the invited role. Refused when the invitation is expired, canceled, already used or written for another address. Only a person at the screen can accept; it becomes the active organization of her session.",
    permission: SELF_PERMISSION,
    effect: "irreversible",
    input: z.object({ invitationId: z.string().min(1) }),
    output: InvitationArrival,
  }),
  teamDeclineInvitation: spec({
    id: "team.declineInvitation",
    summary:
      "Refuses an invitation addressed to the signed-in person's own email address: its link stops working and the team is not told who refused.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({ invitationId: z.string().min(1) }),
    output: z.object({ invitationId: z.string() }),
  }),
  teamProposeInvitations: spec({
    id: "team.proposeInvitations",
    summary:
      'Koklo prepares invitations from a sentence such as "invite Léa as designer and Karim as developer, at lea@x.com and karim@x.com": each card is an address and a role, with the team.invite call that sends it. Nothing is sent until a person accepts. Koklo never guesses an address: a person with no address in the sentence is asked for. For the Owner and the Admin.',
    permission: TEAM_MANAGE_PERMISSION,
    effect: "read",
    input: organizationProposalInput,
    output: proposalOutput,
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
  kokloListConversations: spec({
    id: "koklo.listConversations",
    summary:
      "Lists the person's own conversations with Koklo in a project, most recent first, a batch at a time (20 by default). Pass `before` (the `nextBefore` of the last batch) to load older ones.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({
      projectId: z.uuid(),
      /** Where the last batch stopped: its `nextBefore`, as given. */
      before: z.string().max(100).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    output: z.object({
      conversations: z.array(KokloConversation),
      /** Where this batch stopped, to give back as `before` for the older ones; null when there are none. */
      nextBefore: z.string().nullable(),
    }),
  }),
  kokloListMessages: spec({
    id: "koklo.listMessages",
    summary:
      "Reads the messages of one of the person's own conversations with Koklo, oldest first. Someone else's conversation, or one of another project, is not found.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({ projectId: z.uuid(), conversationId: z.uuid() }),
    output: z.object({ messages: z.array(KokloMessage) }),
  }),
  kokloOpenTurn: spec({
    id: "koklo.openTurn",
    summary:
      "Starts a turn of the person's conversation with Koklo without running the model: checks the project, the conversation's owner and the organization's AI budget and key, refuses a message that holds an AI key (stored removed, never sent to a model), and stores the message. The screen streams Koklo's answer from `/api/koklo/chat` once this has answered; other callers use koklo.ask.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: KokloTurnInput,
    output: z.object({
      conversationId: z.uuid(),
      /** The message held an AI key: Koklo's answer is `notice`, no model ran. */
      refused: z.boolean(),
      /** Koklo's own answer to a refused message, in the person's language. */
      notice: z.string().nullable(),
      messages: z.array(KokloMessage),
    }),
  }),
  kokloAsk: spec({
    id: "koklo.ask",
    summary:
      "Asks Koklo in the person's conversation and waits for the whole answer: Koklo reads and acts through the operations the person may call, an irreversible one waiting for the person's confirmation. Same checks as the screen: the person's own conversation, the organization's AI budget and key, and no AI key in the message.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: KokloTurnInput,
    output: z.object({
      conversationId: z.uuid(),
      refused: z.boolean(),
      /** Koklo's words. */
      text: z.string(),
      /** Confirmation cards Koklo is waiting on, each with the request to approve or deny. */
      confirmations: z.array(z.unknown()),
    }),
  }),
  kokloSuggest: spec({
    id: "koklo.suggest",
    summary:
      "Offers the person up to three next steps under Koklo's answer, as chips. A reply: `label` only, the exact words sent as the person's next message. A change: `label`, `tool` (the tool of a write operation, such as functional_acceptGroup) and its whole `input`; it does not run: the person's click shows it as a confirmation card, and only her confirmation runs it. Changes she may not make, or whose input is not valid, are dropped (`dropped`). Call it once, at the end of an answer, only when a next step is obvious.",
    permission: SELF_PERMISSION,
    effect: "read",
    input: z.object({
      projectId: z.uuid(),
      suggestions: z.array(KokloSuggestionInput).min(1).max(KOKLO_SUGGESTIONS_MAX),
    }),
    output: z.object({
      suggestions: z.array(KokloSuggestion),
      /** How many suggestions were left out: an unknown tool, a read, a change she may not make or an invalid input. */
      dropped: z.number().int().min(0),
    }),
  }),
  kokloRunSuggestion: spec({
    id: "koklo.runSuggestion",
    summary:
      "Runs the change Koklo suggested as a chip under its last answer in the person's conversation, once she confirmed its card: the operation and input are the ones `koklo.suggest` checked and the conversation stored, run as her with her permissions. Koklo's note that it is done is then written into the conversation, so the chip is not offered again and Koklo knows it ran. A chip that is no longer under the last answer is not found. Only the person, never an agent.",
    permission: SELF_PERMISSION,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      conversationId: z.uuid(),
      /** The chip's words, as `koklo.suggest` gave them back. */
      label: z.string().min(1).max(48),
    }),
    output: z.object({
      operationId: z.string(),
      /** Koklo's own sentence, as written into the conversation. */
      note: z.string(),
    }),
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
      "Creates a project in the person's Product space: its name, the idea in one sentence (optional), the client to invite later (optional) and its spec repository, which Koklo creates or which is an existing one linked. The repository and the initial spec are made by the worker: this answers at once with the project and `projects.creationStatus` tells how far it is. The project's content language is the organization's default language.",
    permission: PROJECTS_CREATE_PERMISSION,
    effect: "write",
    input: z.object({
      name: ProjectName,
      /** The idea in one sentence; an empty one is none. */
      description: ProjectSentence.default(null),
      client: ProjectClientInput.nullable().default(null),
      repository: RepositoryChoice.default({ mode: "create", installationId: null }),
    }),
    output: Project,
  }),
  projectsGet: spec({
    id: "projects.get",
    summary:
      "Gives one project the person may read: its name, the idea in one sentence, its repository, its content language, its colour and, for the agency's roles only, the version it works towards and its stage (idea, framing, validation, construction, acceptance, delivery).",
    permission: PROJECT_READ_PERMISSION,
    effect: "read",
    input: ProjectInput,
    output: Project,
  }),
  projectsUpdate: spec({
    id: "projects.update",
    summary:
      "Changes a project's name and the idea in one sentence (what Project info shows). Give only what changes: a name is one line of 100 characters at most; an empty sentence removes it. The repository keeps its name and the spec's files are not rewritten.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "write",
    input: ProjectInput.extend({
      name: ProjectName.optional(),
      /** The idea in one sentence; `null` or an empty one removes it, absent keeps it. */
      description: ProjectSentence.optional(),
    }).refine((input) => input.name !== undefined || input.description !== undefined, {
      message: "Give a name or a sentence to change",
    }),
    output: Project,
  }),
  projectsCreationStatus: spec({
    id: "projects.creationStatus",
    summary:
      "Tells how far a project's creation is: the project, its repository and its initial spec, each waiting, running, done or failed, and why a step failed.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "read",
    input: ProjectInput,
    output: ProjectCreationStatus,
  }),
  projectsRetryCreation: spec({
    id: "projects.retryCreation",
    summary:
      "Takes up a project's creation where it stopped, after a failed step (GitHub unavailable, access refused) or when it stays stuck, waiting or running with no sign of life. What was done stays done.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "write",
    input: ProjectInput,
    output: z.object({ queued: z.boolean() }),
  }),
  projectsSetContentLanguage: spec({
    id: "projects.setContentLanguage",
    summary:
      "Changes the language Koklo writes a project's spec, proposals and summaries in (a language tag such as `fr` or `en-GB`). It never changes anyone's interface language.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({ projectId: z.uuid(), locale: localeSchema }),
    output: Project,
  }),
  projectsPeople: spec({
    id: "projects.people",
    summary:
      "Lists a project's people: the agency's people who work on it with their roles, and the client side (the client named at creation, invited or arrived). For the agency, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
    effect: "read",
    input: ProjectInput,
    output: ProjectPeople,
  }),
  projectInfoInviteClient: spec({
    id: "project-info.inviteClient",
    summary:
      "Invites a client to one project: her name, her address, her company (optional) and her role in the project, Client (she validates) or Viewer (she only reads, the `business` role). She receives an email with a link, valid for 7 days. Her company becomes a Client space (the same one for every person of that company; without a company she gets one of her own), the project is shared with it only when she accepts (a canceled or unanswered invitation shows it to nobody), and she sees that project only. The role lives on that space: a Viewer of a company is a Viewer on every project shared with it. A person already on the client side of the organization is not invited again: the project is shared with her space and she is told, no email goes. An address of the agency, or with an invitation already waiting, is refused and nothing is sent. For the Owner and the Admin.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "irreversible",
    input: z.object({
      projectId: z.uuid(),
      name: personName,
      email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
      /** Left out, she gets a Client space of her own (the creation window does not ask the company). */
      company: companyName.optional(),
      role: ClientInvitationRole.default("client"),
    }),
    output: ProjectClient,
  }),
  projectInfoCancelClientInvitation: spec({
    id: "project-info.cancelClientInvitation",
    summary:
      "Cancels the invitation of a client to a project before she accepts it: its link stops working and she is no longer listed. Nothing was shared with her, so nothing is taken back. For the Owner and the Admin.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "write",
    input: z.object({ projectId: z.uuid(), invitationId: z.string().min(1) }),
    output: z.object({ invitationId: z.string() }),
  }),
  projectInfoRemoveClient: spec({
    id: "project-info.removeClient",
    summary:
      "Removes a client who joined a project: takes back her role in the Client space the project is shared with. The role lives on that space, so she also loses every other project shared with it. She stays a member of the organization and can be invited again. For the Owner and the Admin.",
    permission: PROJECT_MANAGE_PERMISSION,
    effect: "irreversible",
    input: z.object({
      projectId: z.uuid(),
      email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    }),
    output: z.object({ email: z.string() }),
  }),
  syncStatus: spec({
    id: "sync.status",
    summary:
      "Gives the state of a project's sync with its git repository: pending changes, conflicts, last commit, last error. For the agency's own people, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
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
      "Lists a project's unresolved conflicts: spec items changed both in Koklo and in git, field by field, newest first. For the agency's own people, never for a client.",
    permission: TEAM_MEMBERS_PERMISSION,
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
  desktop: {
    get: contractOf(coreOperationSpecs.desktopGet),
  },
  team: {
    setActiveOrganization: contractOf(coreOperationSpecs.teamSetActiveOrganization),
    createOrganization: contractOf(coreOperationSpecs.teamCreateOrganization),
    checkSlug: contractOf(coreOperationSpecs.teamCheckSlug),
    summary: contractOf(coreOperationSpecs.teamSummary),
    members: contractOf(coreOperationSpecs.teamMembers),
    roles: contractOf(coreOperationSpecs.teamRoles),
    changeRole: contractOf(coreOperationSpecs.teamChangeRole),
    removeMember: contractOf(coreOperationSpecs.teamRemoveMember),
    invite: contractOf(coreOperationSpecs.teamInvite),
    resendInvitation: contractOf(coreOperationSpecs.teamResendInvitation),
    cancelInvitation: contractOf(coreOperationSpecs.teamCancelInvitation),
    proposeInvitations: contractOf(coreOperationSpecs.teamProposeInvitations),
    acceptInvitation: contractOf(coreOperationSpecs.teamAcceptInvitation),
    declineInvitation: contractOf(coreOperationSpecs.teamDeclineInvitation),
  },
  agent: {
    monthlyUsage: contractOf(coreOperationSpecs.agentMonthlyUsage),
  },
  koklo: {
    listConversations: contractOf(coreOperationSpecs.kokloListConversations),
    listMessages: contractOf(coreOperationSpecs.kokloListMessages),
    openTurn: contractOf(coreOperationSpecs.kokloOpenTurn),
    ask: contractOf(coreOperationSpecs.kokloAsk),
    suggest: contractOf(coreOperationSpecs.kokloSuggest),
    runSuggestion: contractOf(coreOperationSpecs.kokloRunSuggestion),
  },
  projects: {
    list: contractOf(coreOperationSpecs.projectsList),
    get: contractOf(coreOperationSpecs.projectsGet),
    update: contractOf(coreOperationSpecs.projectsUpdate),
    create: contractOf(coreOperationSpecs.projectsCreate),
    creationStatus: contractOf(coreOperationSpecs.projectsCreationStatus),
    retryCreation: contractOf(coreOperationSpecs.projectsRetryCreation),
    setContentLanguage: contractOf(coreOperationSpecs.projectsSetContentLanguage),
    people: contractOf(coreOperationSpecs.projectsPeople),
  },
  "project-info": {
    inviteClient: contractOf(coreOperationSpecs.projectInfoInviteClient),
    cancelClientInvitation: contractOf(coreOperationSpecs.projectInfoCancelClientInvitation),
    removeClient: contractOf(coreOperationSpecs.projectInfoRemoveClient),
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
