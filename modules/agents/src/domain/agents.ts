/**
 * The Agents app's reads (KO-909), as the platform's `agents.list` and `agents.get` and the Tickets module's
 * `tickets.agentActivity` answer them, and the pure rules of its screens. A module never imports the API: the shapes
 * are written here, the same as the operations' outputs.
 */

export const AGENT_CLIENTS = ["claude-code", "codex", "cursor", "other"] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

export const ROLES = ["owner", "admin", "dev", "designer", "client", "business"] as const;
export type Role = (typeof ROLES)[number];

/** What a role lets an agent do, in the sheet's order (`Ce qu’il peut faire`). */
export const AGENT_RIGHTS = [
  "readSpec",
  "takeTicket",
  "pullRequest",
  "propose",
  "editMockup",
] as const;
export type AgentRight = (typeof AGENT_RIGHTS)[number];

/**
 * The rows of the rights' matrix (KO-911, board FinAgentsDroits), as `agents.rights` gives them: what a role may let an
 * agent do, then the human-only gestures no agent does.
 */
export const RIGHT_ROWS = [
  "readSpec",
  "propose",
  "takeTicket",
  "pullRequest",
  "editMockup",
  "freeze",
  "merge",
  "sign",
] as const;
export type RightRow = (typeof RIGHT_ROWS)[number];
export type RightAnswer = "yes" | "no" | "never";

/** `agents.rights`: one column per group of roles giving the same answers. */
export interface RightsRead {
  readonly rows: readonly { readonly id: RightRow; readonly humanOnly: boolean }[];
  readonly columns: readonly {
    readonly roles: readonly Role[];
    readonly answers: Readonly<Record<RightRow, RightAnswer>>;
  }[];
}

/** What no agent ever does, whatever its person's role (`Ce qu’il ne fera jamais`, KO-911 enforces it). */
export const HUMAN_ONLY = ["merge", "freeze", "secrets"] as const;

/** A date as the host's client gives it: a `Date` over the screen's door, a string where it went through JSON. */
export type When = Date | string;

export interface AgentRead {
  readonly id: string;
  readonly name: string;
  readonly client: AgentClient;
  readonly machine: string | null;
  readonly person: { readonly id: string; readonly name: string; readonly role: Role | null };
  readonly connectedAt: When;
  readonly lastUsedAt: When | null;
  readonly paused: { readonly at: When; readonly by: string | null } | null;
  readonly mine: boolean;
  readonly canManage: boolean;
}

export interface AgentsRead {
  readonly agents: readonly AgentRead[];
  /** The agency's people the caller works with (KO-910): the Tickets app's Agents view lists those without agent. */
  readonly people: readonly { readonly id: string; readonly name: string; readonly role: Role }[];
  /** The MCP door's address, which the command to connect an agent names (KO-910). */
  readonly mcpUrl: string;
  readonly you: {
    readonly role: Role | null;
    readonly hasAgent: boolean;
    readonly rights: readonly AgentRight[];
    readonly reach: "build" | "design" | "read";
    /** The client side (Client, Suivi) connects no agent (KO-910). */
    readonly canConnect: boolean;
  };
}

/** An agent asking to connect (KO-910), as `agents.authorizations` gives it: never a token. */
export interface AuthorizationRead {
  readonly id: string;
  readonly flow: "code" | "device";
  readonly client: AgentClient;
  readonly name: string;
  readonly machine: string | null;
  readonly place: string | null;
  readonly createdAt: When;
  readonly expiresAt: When;
  readonly state: "pending" | "approved" | "refused" | "expired" | "connected";
  readonly tokenId: string | null;
}

export interface AuthorizationsRead {
  readonly canConnect: boolean;
  readonly requests: readonly AuthorizationRead[];
}

/**
 * The command the person pastes for her agent (board FinAgentsBrancher): the agent then calls the MCP door, which
 * answers with the MCP authorization flow. Another agent runs Koklo's command line, which connects itself with the
 * device grant (it shows a code the person enters here).
 */
export function commandOf(client: AgentClient, mcpUrl: string): string {
  if (client === "claude-code") return `claude mcp add --transport http koklo ${mcpUrl}`;
  if (client === "codex") return `codex mcp add koklo --url ${mcpUrl}`;
  if (client === "cursor") {
    return `cursor --add-mcp '${JSON.stringify({ name: "koklo", type: "http", url: mcpUrl })}'`;
  }
  return `koklo mcp --url ${new URL(mcpUrl).origin}`;
}

export interface AgentActionRead {
  readonly id: string;
  readonly operationId: string;
  readonly text: string;
  readonly where: string | null;
  readonly projectId: string | null;
  readonly occurredAt: string;
}

/** One line of `agents.actions` (KO-911): the action, where it happened, and the agent with its person. */
export interface LoggedActionRead extends AgentActionRead {
  /** The app the row opens; null for the platform's own. */
  readonly appId: string | null;
  readonly agent: {
    readonly id: string;
    readonly name: string;
    readonly client: AgentClient;
    readonly person: { readonly id: string; readonly name: string };
  };
}

export interface ActionsRead {
  readonly actions: readonly LoggedActionRead[];
  readonly total: number;
  readonly page: number;
  readonly perPage: number;
}

export interface AgentSheetRead extends AgentRead {
  readonly rights: readonly AgentRight[];
  readonly actions: readonly AgentActionRead[];
}

/** `tickets.agentActivity`'s line for one agent: its ticket and what it is at, in the reader's language. */
export interface ActivityRead {
  readonly agentId: string;
  readonly key: string;
  readonly title: string;
  readonly kind: "fix" | "review" | "pullRequest" | "blocked" | "working";
  readonly now: string;
  readonly detail: string;
  readonly startedAt: string;
}

/**
 * The window's pages: the list, an agent's sheet (`/agent/<token id>`), what the agents did (`/actions`, one person's
 * agents' `/actions/person/<person id>`) and their rights (`/rights`, KO-911), and connecting an agent (KO-910): the page
 * (`/connect`), the consent an agent's browser lands on (`/authorize/<request id>`), and the code of an agent without a
 * browser (`/device`, `/device/<code>`).
 */
export type Page =
  | { readonly kind: "list" }
  | { readonly kind: "agent"; readonly id: string }
  | { readonly kind: "actions"; readonly person: string | null }
  | { readonly kind: "rights" }
  | { readonly kind: "connect" }
  | { readonly kind: "authorize"; readonly id: string }
  | { readonly kind: "device"; readonly code: string | null };

export const LIST_ROUTE = "/";
export const CONNECT_ROUTE = "/connect";
export const agentRoute = (id: string) => `/agent/${id}`;
export const RIGHTS_ROUTE = "/rights";
/** What the agents did (KO-911): all of it, or one person's agents' (`Par personne`, the sheet's `Tout voir`). */
export const actionsRoute = (person: string | null = null) =>
  person ? `/actions/person/${encodeURIComponent(person)}` : "/actions";

export function pageOf(path: string): Page {
  const asked = path.split("?")[0] ?? "";
  if (asked === CONNECT_ROUTE) return { kind: "connect" };
  if (asked === RIGHTS_ROUTE) return { kind: "rights" };
  if (asked === "/actions") return { kind: "actions", person: null };
  const person = /^\/actions\/person\/([^/]{1,240})$/.exec(asked)?.[1];
  if (person) return { kind: "actions", person: decodeURIComponent(person) };
  const agent = /^\/agent\/([0-9a-f-]{36})$/i.exec(asked)?.[1];
  if (agent) return { kind: "agent", id: agent.toLowerCase() };
  const request = /^\/authorize\/([0-9a-f-]{36})$/i.exec(asked)?.[1];
  if (request) return { kind: "authorize", id: request.toLowerCase() };
  const device = /^\/device(?:\/([A-Za-z-]{1,12}))?$/.exec(asked);
  if (device) return { kind: "device", code: device[1] ? device[1].toUpperCase() : null };
  return { kind: "list" };
}

/** The pages of connecting an agent, where the sidebar's `Brancher un agent` is current. */
export const connecting = (page: Page): boolean =>
  page.kind === "connect" || page.kind === "authorize" || page.kind === "device";

/** The request the page shows the dialog for: the one the browser landed on, else the newest pending one. */
export function requestShown(
  requests: readonly AuthorizationRead[],
  landed: string | null,
): AuthorizationRead | undefined {
  if (landed) return requests.find((request) => request.id === landed);
  return requests.find((request) => request.state === "pending");
}

/** `Moussa`, for the sidebar's `Par personne` and the sheet's trail. */
export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** The catalog's select keys cannot hold a dash: `claude-code` is `claudeCode` there. */
export const clientKey = (client: AgentClient): string =>
  client === "claude-code" ? "claudeCode" : client;

/** What the agent does now: paused first, then its open ticket session where the Tickets app says, else nothing. */
export type Now =
  | { readonly kind: "paused" }
  | { readonly kind: "working"; readonly activity: ActivityRead }
  | { readonly kind: "idle" };

export function nowOf(agent: AgentRead, activities: readonly ActivityRead[]): Now {
  if (agent.paused) return { kind: "paused" };
  const activity = activities.find((line) => line.agentId === agent.id);
  return activity ? { kind: "working", activity } : { kind: "idle" };
}

export const dateOf = (value: When): Date => (value instanceof Date ? value : new Date(value));
