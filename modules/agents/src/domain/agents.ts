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
  readonly you: {
    readonly role: Role | null;
    readonly hasAgent: boolean;
    readonly rights: readonly AgentRight[];
    readonly reach: "build" | "design" | "read";
  };
}

export interface AgentActionRead {
  readonly id: string;
  readonly operationId: string;
  readonly text: string;
  readonly where: string | null;
  readonly projectId: string | null;
  readonly occurredAt: string;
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

/** The window's pages: the list, or an agent's sheet (`/agent/<token id>`). */
export type Page = { readonly kind: "list" } | { readonly kind: "agent"; readonly id: string };

export const LIST_ROUTE = "/";
export const agentRoute = (id: string) => `/agent/${id}`;

export function pageOf(path: string): Page {
  const asked = path.split("?")[0] ?? "";
  const agent = /^\/agent\/([0-9a-f-]{36})$/i.exec(asked)?.[1];
  return agent ? { kind: "agent", id: agent.toLowerCase() } : { kind: "list" };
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
