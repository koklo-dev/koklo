import { ROLES, type Role, TEAM_MEMBERS_PERMISSION } from "@koklo/contract";
import {
  AGENT_CLIENTS,
  type AgentClient,
  coreActivity,
  coreAgentTokens,
  members,
  projects,
  users,
} from "@koklo/db";
import {
  type AnyModule,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { kitMessage } from "../messages.ts";
import { executorOf, onlySpaceIdOf, spacesOf } from "../operations/context.ts";
import { OWN_PERMISSION } from "../operations/registry.ts";
import { agencyMembers, roleGives } from "../operations/team.ts";
import { canConnect, mcpResourceOf } from "./oauth.ts";

/**
 * The team's agents (KO-909, boards FinAgents*): every member of the organization's agency sees them (person, product,
 * machine, last action, paused or not), never a token. The Agents app is their screen; `En ce moment` comes from the
 * Tickets module's `tickets.agentActivity`. A person pauses, resumes and unplugs her own agent; the Owner and the Admin
 * any agent of the team (`agents.manage`, held on the organization only).
 */

/** The permission to pause or unplug any agent of the team: the Owner's and the Admin's, never a space's role. */
export const MANAGE_AGENTS = "agents.manage";

/**
 * What an agent may do, from its person's role (KO-909's sheet, KO-911's matrix): one list, each row with the
 * permission behind it, in the matrix's order. The last three are human-only gestures (KO-911): no agent does them,
 * whatever the role; `operation` names the operation flagged `humanOnly` that does it (merging has none: it happens on
 * GitHub).
 */
export const AGENT_ROWS = [
  { id: "readSpec", permission: "framing.read", humanOnly: false, operation: null },
  { id: "propose", permission: "functional.write", humanOnly: false, operation: null },
  { id: "takeTicket", permission: "tickets.manage", humanOnly: false, operation: null },
  { id: "pullRequest", permission: "tickets.manage", humanOnly: false, operation: null },
  { id: "editMockup", permission: "design.write", humanOnly: false, operation: null },
  { id: "freeze", permission: "framing.manage", humanOnly: true, operation: "framing.freeze" },
  { id: "merge", permission: null, humanOnly: true, operation: null },
  { id: "sign", permission: "versions.validate", humanOnly: true, operation: "versions.approve" },
] as const;

/** The rows a role can give, in the sheet's order (`Ce qu’il peut faire`, board FinAgentsFiche). */
const SHEET_ORDER = ["readSpec", "takeTicket", "pullRequest", "propose", "editMockup"] as const;
export const AGENT_RIGHTS = SHEET_ORDER.map(
  (id) =>
    AGENT_ROWS.find((row) => row.id === id) as (typeof AGENT_ROWS)[number] & { id: typeof id },
);
export type AgentRight = (typeof SHEET_ORDER)[number];
const RIGHT_IDS = [...SHEET_ORDER] as [AgentRight, ...AgentRight[]];

/** The rights a role gives an agent, in the list's order. */
export const rightsOf = (role: Role | null): AgentRight[] =>
  role
    ? AGENT_RIGHTS.filter((right) => roleGives(role, right.permission)).map(
        (r) => r.id as AgentRight,
      )
    : [];

/** What the Agents app says of a person with no agent: her role's rights, in a few words (`FinAgentsLea`). */
export function reachOf(rights: readonly AgentRight[]): "build" | "design" | "read" {
  if (rights.includes("takeTicket")) return "build";
  if (rights.includes("editMockup")) return "design";
  return "read";
}

/** The product a token's name speaks of (`Claude Code sur mon MacBook`), for a token created without one. */
export function clientOfName(name: string): AgentClient {
  const words = name.toLowerCase();
  if (words.includes("claude")) return "claude-code";
  if (words.includes("codex")) return "codex";
  if (words.includes("cursor")) return "cursor";
  return "other";
}

const isRole = (value: string | null): value is Role =>
  value !== null && (ROLES as readonly string[]).includes(value);

const Agent = z.object({
  id: z.uuid(),
  /** The name its person gave the token ("Claude Code"). */
  name: z.string(),
  client: z.enum(AGENT_CLIENTS),
  /** "MacBook Pro de Moussa"; null when not told. */
  machine: z.string().nullable(),
  person: z.object({ id: z.string(), name: z.string(), role: z.enum(ROLES).nullable() }),
  connectedAt: z.date(),
  /** Its last call; null before the first. */
  lastUsedAt: z.date().nullable(),
  /** Paused: since when, and by whom (null for a former member). */
  paused: z.object({ at: z.date(), by: z.string().nullable() }).nullable(),
  /** The caller's own agent. */
  mine: z.boolean(),
  /** The caller may pause, resume and unplug it: her own, or any with `agents.manage`. */
  canManage: z.boolean(),
});
type AgentRead = z.infer<typeof Agent>;

const pauser = alias(users, "pauser");

/** The organization's agents still plugged in (not revoked), the oldest first; one only with `agentId`. */
async function agentsOf(ctx: OperationContext, agentId?: string): Promise<AgentRead[]> {
  const you = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const manager = await managesAgents(ctx);
  const rows = await executorOf(ctx)
    .select({
      id: coreAgentTokens.id,
      name: coreAgentTokens.name,
      client: coreAgentTokens.client,
      machine: coreAgentTokens.machine,
      userId: coreAgentTokens.userId,
      personName: users.name,
      role: members.role,
      createdAt: coreAgentTokens.createdAt,
      lastUsedAt: coreAgentTokens.lastUsedAt,
      pausedAt: coreAgentTokens.pausedAt,
      pausedBy: pauser.name,
    })
    .from(coreAgentTokens)
    .innerJoin(users, eq(users.id, coreAgentTokens.userId))
    // A person who left the organization has no agent in it any more: the MCP door refuses her tokens too.
    .innerJoin(
      members,
      and(
        eq(members.userId, coreAgentTokens.userId),
        eq(members.organizationId, coreAgentTokens.organizationId),
      ),
    )
    .leftJoin(pauser, eq(pauser.id, coreAgentTokens.pausedBy))
    .where(
      and(
        eq(coreAgentTokens.organizationId, ctx.organizationId),
        isNull(coreAgentTokens.revokedAt),
        agentId ? eq(coreAgentTokens.id, agentId) : undefined,
      ),
    )
    .orderBy(asc(coreAgentTokens.createdAt), asc(coreAgentTokens.id));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    client: row.client,
    machine: row.machine,
    person: { id: row.userId, name: row.personName, role: isRole(row.role) ? row.role : null },
    connectedAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    paused: row.pausedAt ? { at: row.pausedAt, by: row.pausedBy } : null,
    mine: row.userId === you,
    canManage: row.userId === you || manager,
  }));
}

/** Pausing or unplugging any agent: `agents.manage` on the organization, never from a token limited to a space. */
async function managesAgents(ctx: OperationContext): Promise<boolean> {
  return !onlySpaceIdOf(ctx) && (await ctx.can(MANAGE_AGENTS));
}

/** The caller's role in the organization, for what her own agent could do. */
async function roleOfCaller(ctx: OperationContext): Promise<Role | null> {
  if (ctx.actor.kind === "system") return null;
  const [row] = await executorOf(ctx)
    .select({ role: members.role })
    .from(members)
    .where(
      and(eq(members.organizationId, ctx.organizationId), eq(members.userId, ctx.actor.userId)),
    );
  return isRole(row?.role ?? null) ? (row?.role as Role) : null;
}

/** The team's agents, and what the Agents app needs to connect the caller's own (KO-910): the MCP address. */
export function listAgentsOperation(publicUrl: string) {
  return defineOperation({
    id: "agents.list",
    summary:
      "Lists the team's agents plugged in by MCP (KO-909), the oldest first: each with its name, product (claude-code, codex, cursor, other), machine, person and her role, when it was connected and last acted, whether it is paused (since when, by whom), whether it is the caller's own and whether the caller may pause or unplug it. Never a token. Also the agency's people the caller works with and their role (the Tickets app's Agents view lists those without agent), the caller's role, whether she has an agent, what hers could do, whether her role connects one, and the MCP door's address to connect it (KO-910). For the agency's people.",
    permission: TEAM_MEMBERS_PERMISSION,
    input: z.object({}),
    output: z.object({
      agents: z.array(Agent),
      people: z.array(z.object({ id: z.string(), name: z.string(), role: z.enum(ROLES) })),
      mcpUrl: z.string(),
      you: z.object({
        role: z.enum(ROLES).nullable(),
        hasAgent: z.boolean(),
        rights: z.array(z.enum(RIGHT_IDS)),
        reach: z.enum(["build", "design", "read"]),
        canConnect: z.boolean(),
      }),
    }),
    effect: "read",
    async run({ ctx }) {
      const [agents, role, people] = await Promise.all([
        agentsOf(ctx),
        roleOfCaller(ctx),
        agencyMembers(ctx, true),
      ]);
      const rights = rightsOf(role);
      return {
        agents,
        people: people.map((person) => ({ id: person.id, name: person.name, role: person.role })),
        mcpUrl: mcpResourceOf(publicUrl),
        you: {
          role,
          hasAgent: agents.some((agent) => agent.mine),
          rights,
          reach: reachOf(rights),
          canConnect: canConnect(role),
        },
      };
    },
  });
}

/** How many of the agent's latest actions its sheet shows (`Dernières actions`, KO-911 lists them all). */
const LATEST_ACTIONS = 5;

const Action = z.object({
  id: z.uuid(),
  operationId: z.string(),
  /** What it did, in the reader's language. */
  text: z.string(),
  /** The app it happened in (`Tickets`), in the reader's language; null for the platform's own. */
  where: z.string().nullable(),
  projectId: z.uuid().nullable(),
  occurredAt: z.string(),
});

/** The app a module's log entry belongs to, by its title in the reader's language. */
function whereOf(ctx: OperationContext, modules: readonly AnyModule[], operationId: string) {
  const owner = operationId.slice(0, operationId.indexOf("."));
  const app = modules.find((module) => module.id === owner)?.apps?.[0];
  return app ? ctx.t(app.title) : null;
}

/** The agent's latest actions in the projects the caller reaches (and the organization's own), newest first. */
async function latestActions(
  ctx: OperationContext,
  agentId: string,
  modules: readonly AnyModule[],
) {
  const reached = [...(await spacesOf(ctx))];
  const rows = await executorOf(ctx)
    .select({
      id: coreActivity.id,
      operationId: coreActivity.operationId,
      messageKey: coreActivity.messageKey,
      messageParams: coreActivity.messageParams,
      projectId: coreActivity.projectId,
      occurredAt: coreActivity.occurredAt,
    })
    .from(coreActivity)
    .leftJoin(projects, eq(projects.id, coreActivity.projectId))
    .where(
      and(
        eq(coreActivity.organizationId, ctx.organizationId),
        eq(coreActivity.actorKind, "agent"),
        eq(coreActivity.actorId, agentId),
        or(
          isNull(coreActivity.projectId),
          reached.length > 0 ? inArray(projects.spaceId, reached) : undefined,
        ),
      ),
    )
    .orderBy(desc(coreActivity.occurredAt), desc(coreActivity.id))
    .limit(LATEST_ACTIONS);
  return rows.map((row) => ({
    id: row.id,
    operationId: row.operationId,
    text: ctx.t({ key: row.messageKey, params: row.messageParams }),
    where: whereOf(ctx, modules, row.operationId),
    projectId: row.projectId,
    occurredAt: row.occurredAt.toISOString(),
  }));
}

const AgentInput = z.object({ agentId: z.uuid() });

const notFound = (agentId: string) =>
  new NotFound({ key: "agents.error.notFound", message: `Agent ${agentId} not found` });

export function getAgentOperation(modules: readonly AnyModule[]) {
  return defineOperation({
    id: "agents.get",
    summary:
      "One agent of the team (KO-909; `agentId` is its token's id, as agents.list gives it): what agents.list says of it, what its person's role lets it do (readSpec, takeTicket, pullRequest, propose, editMockup) and its latest actions in the projects the caller reaches, newest first, in the reader's language. An unplugged agent is not found. Never a token. For the agency's people.",
    permission: TEAM_MEMBERS_PERMISSION,
    input: AgentInput,
    output: Agent.extend({
      rights: z.array(z.enum(RIGHT_IDS)),
      actions: z.array(Action),
    }),
    effect: "read",
    async run({ input, ctx }) {
      const [agent] = await agentsOf(ctx, input.agentId);
      if (!agent) throw notFound(input.agentId);
      return {
        ...agent,
        rights: rightsOf(agent.person.role),
        actions: await latestActions(ctx, agent.id, modules),
      };
    },
  });
}

/** The agent the caller may pause, resume or unplug: her own, or any with `agents.manage`; else a refusal. */
async function manageable(ctx: OperationContext, agentId: string): Promise<AgentRead> {
  const [agent] = await agentsOf(ctx, agentId);
  if (!agent) throw notFound(agentId);
  if (!agent.canManage) {
    throw new Forbidden({
      key: "agents.error.notYours",
      message: "Only its person, the Owner or an Admin pauses or unplugs an agent.",
    });
  }
  return agent;
}

const Changed = z.object({
  id: z.uuid(),
  name: z.string(),
  pausedAt: z.date().nullable(),
});

export const pauseAgent = defineOperation({
  id: "agents.pause",
  summary:
    "Pauses an agent of the team (KO-909; `agentId` is its token's id): the MCP door refuses its calls with agents.error.paused until it is resumed; its rights, its open ticket session and its history stay. Its person pauses her own, the Owner and an Admin any. Pausing a paused agent changes nothing.",
  permission: OWN_PERMISSION,
  input: AgentInput,
  output: Changed,
  effect: "write",
  async run({ input, ctx }) {
    const agent = await manageable(ctx, input.agentId);
    if (agent.paused) return { id: agent.id, name: agent.name, pausedAt: agent.paused.at };
    const pausedAt = new Date();
    await executorOf(ctx)
      .update(coreAgentTokens)
      .set({ pausedAt, pausedBy: ctx.actor.kind === "system" ? null : ctx.actor.userId })
      .where(eq(coreAgentTokens.id, agent.id));
    return { id: agent.id, name: agent.name, pausedAt };
  },
  log: ({ output }) => kitMessage("kit.log.agentPaused", { name: output.name }),
});

export const resumeAgent = defineOperation({
  id: "agents.resume",
  summary:
    "Resumes a paused agent of the team (KO-909; `agentId` is its token's id): its next MCP call runs. Its person resumes her own, the Owner and an Admin any. Resuming an agent that is not paused changes nothing.",
  permission: OWN_PERMISSION,
  input: AgentInput,
  output: Changed,
  effect: "write",
  async run({ input, ctx }) {
    const agent = await manageable(ctx, input.agentId);
    if (agent.paused) {
      await executorOf(ctx)
        .update(coreAgentTokens)
        .set({ pausedAt: null, pausedBy: null })
        .where(eq(coreAgentTokens.id, agent.id));
    }
    return { id: agent.id, name: agent.name, pausedAt: null };
  },
  log: ({ output }) => kitMessage("kit.log.agentResumed", { name: output.name }),
});

export const revokeToken = defineOperation({
  id: "agents.revokeToken",
  summary:
    "Unplugs an agent of the team, irreversibly (KO-909; `tokenId` is its token's id): its token is revoked, any agent using it is refused from its next call, and it leaves the list; what it did stays in the log. Its person unplugs her own, the Owner and an Admin any.",
  permission: OWN_PERMISSION,
  input: z.object({ tokenId: z.uuid() }),
  output: z.object({ id: z.uuid(), name: z.string() }),
  effect: "irreversible",
  async run({ input, ctx }) {
    const agent = await manageable(ctx, input.tokenId);
    await executorOf(ctx)
      .update(coreAgentTokens)
      .set({ revokedAt: new Date() })
      .where(eq(coreAgentTokens.id, agent.id));
    return { id: agent.id, name: agent.name };
  },
  log: ({ output }) => kitMessage("kit.log.agentTokenRevoked", { name: output.name }),
});
