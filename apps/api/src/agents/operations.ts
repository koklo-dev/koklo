import { AGENT_CLIENTS, coreAgentConfirmations, coreAgentTokens } from "@koklo/db";
import {
  type AnyModule,
  type AnyOperation,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { and, asc, eq, gt } from "drizzle-orm";
import { kitMessage } from "../messages.ts";
import { executorOf } from "../operations/context.ts";
import { OWN_PERMISSION } from "../operations/registry.ts";
import { agentActionsOperation, agentRights } from "./agent-log.ts";
import { authorizeAgent, listAuthorizations, refuseAgent, roleOf } from "./authorizations.ts";
import { CONFIRMATION_TTL_MS } from "./confirmations.ts";
import { canConnect } from "./oauth.ts";
import {
  clientOfName,
  getAgentOperation,
  listAgentsOperation,
  pauseAgent,
  resumeAgent,
  revokeToken,
} from "./team-agents.ts";
import { newToken } from "./tokens.ts";

/**
 * The platform's own operations for local agents (KO-004): personal tokens and the confirmations agents ask for. Each
 * acts on the caller's own rows only (`person.self`). The Agents app (sprint 9) is their screen, with the team's agents
 * (`team-agents.ts`, KO-909).
 */

/** The person, never their agent: an agent cannot mint tokens or approve what it asked for. */
function personOf(ctx: OperationContext): string {
  if (ctx.actor.kind !== "person") {
    throw new Forbidden({ key: "kit.error.personOnly", message: "Only a person can do this" });
  }
  return ctx.actor.userId;
}

/** The person the caller is or acts for. */
function ownerOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") throw new Forbidden({ message: "The platform owns no token" });
  return ctx.actor.userId;
}

const tokenView = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The agent's product (KO-909). */
  client: z.enum(AGENT_CLIENTS),
  /** The machine it runs on; null when not told. */
  machine: z.string().nullable(),
  /** The first characters of the token, e.g. `koklo_pat_Ab12`. */
  prefix: z.string(),
  spaceId: z.uuid().nullable(),
  createdAt: z.date(),
  lastUsedAt: z.date().nullable(),
  revokedAt: z.date().nullable(),
  pausedAt: z.date().nullable(),
});

export const createToken = defineOperation({
  id: "agents.createToken",
  summary:
    "Creates a personal token for a local agent, acting with the caller's permissions, optionally in one space only; the token is shown once.",
  permission: OWN_PERMISSION,
  input: z.object({
    name: z.string().trim().min(1).max(80),
    /** The agent's product (KO-909); read from its name when left out. */
    client: z.enum(AGENT_CLIENTS).optional(),
    /** The machine it runs on ("MacBook Pro de Moussa"). */
    machine: z.string().trim().min(1).max(80).optional(),
    /** Limits the token to this space; the caller must reach it. */
    spaceId: z.uuid().optional(),
  }),
  output: z.object({
    id: z.uuid(),
    name: z.string(),
    spaceId: z.uuid().nullable(),
    /** The token itself: shown this once, never stored. */
    token: z.string(),
  }),
  effect: "write",
  humanOnly: true,
  async run({ input, ctx }) {
    const userId = personOf(ctx);
    // The same roles as the device grant and the Agents window (KO-1062): the client side connects no agent.
    if (!canConnect(await roleOf(ctx, userId))) {
      throw new Forbidden({
        key: "agents.error.roleCannotConnect",
        message: "The client side connects no agent.",
      });
    }
    const { token, hash, prefix } = newToken();
    const [row] = await executorOf(ctx)
      .insert(coreAgentTokens)
      .values({
        organizationId: ctx.organizationId,
        userId,
        spaceId: input.spaceId ?? null,
        name: input.name,
        client: input.client ?? clientOfName(input.name),
        machine: input.machine ?? null,
        tokenHash: hash,
        tokenPrefix: prefix,
      })
      .returning({ id: coreAgentTokens.id });
    if (!row) throw new Error("The token was not stored.");
    return { id: row.id, name: input.name, spaceId: input.spaceId ?? null, token };
  },
  log: ({ output }) => kitMessage("kit.log.agentTokenCreated", { name: output.name }),
});

export const listTokens = defineOperation({
  id: "agents.listTokens",
  summary:
    "Lists the caller's agent tokens in the organization, revoked ones included, without the tokens themselves.",
  permission: OWN_PERMISSION,
  input: z.object({}),
  output: z.array(tokenView),
  effect: "read",
  async run({ ctx }) {
    return executorOf(ctx)
      .select({
        id: coreAgentTokens.id,
        name: coreAgentTokens.name,
        client: coreAgentTokens.client,
        machine: coreAgentTokens.machine,
        prefix: coreAgentTokens.tokenPrefix,
        spaceId: coreAgentTokens.spaceId,
        createdAt: coreAgentTokens.createdAt,
        lastUsedAt: coreAgentTokens.lastUsedAt,
        revokedAt: coreAgentTokens.revokedAt,
        pausedAt: coreAgentTokens.pausedAt,
      })
      .from(coreAgentTokens)
      .where(
        and(
          eq(coreAgentTokens.organizationId, ctx.organizationId),
          eq(coreAgentTokens.userId, ownerOf(ctx)),
        ),
      )
      .orderBy(asc(coreAgentTokens.createdAt));
  },
});

export const listConfirmations = defineOperation({
  id: "agents.listConfirmations",
  summary:
    "Lists the irreversible actions the caller's agents (local ones and Koklo) asked for that still wait for the caller's decision.",
  permission: OWN_PERMISSION,
  input: z.object({}),
  output: z.array(
    z.object({
      id: z.uuid(),
      /** `mcp`: a local agent, with its token; `agent`: the Koklo agent, without one. */
      door: z.enum(["mcp", "agent"]),
      tokenId: z.uuid().nullable(),
      operationId: z.string(),
      input: z.unknown(),
      projectId: z.uuid().nullable(),
      createdAt: z.date(),
      expiresAt: z.date(),
    }),
  ),
  effect: "read",
  async run({ ctx }) {
    return executorOf(ctx)
      .select({
        id: coreAgentConfirmations.id,
        door: coreAgentConfirmations.door,
        tokenId: coreAgentConfirmations.tokenId,
        operationId: coreAgentConfirmations.operationId,
        input: coreAgentConfirmations.input,
        projectId: coreAgentConfirmations.projectId,
        createdAt: coreAgentConfirmations.createdAt,
        expiresAt: coreAgentConfirmations.expiresAt,
      })
      .from(coreAgentConfirmations)
      .where(
        and(
          eq(coreAgentConfirmations.organizationId, ctx.organizationId),
          eq(coreAgentConfirmations.userId, ownerOf(ctx)),
          eq(coreAgentConfirmations.status, "pending"),
          gt(coreAgentConfirmations.expiresAt, new Date()),
        ),
      )
      .orderBy(asc(coreAgentConfirmations.createdAt));
  },
});

const decision = z.object({
  id: z.uuid(),
  operationId: z.string(),
  /** For a client's request in her Koklo conversation: how it ended once the server ran it (KO-308). */
  outcome: z.enum(["done", "failed", "denied"]).optional(),
  /** Koklo's own sentence about it, also written into the conversation. */
  note: z.string().optional(),
});

/** Approves or refuses a pending request of the person's own agent; anything else does not exist for them. */
async function decide(ctx: OperationContext, confirmationId: string, approve: boolean) {
  const userId = personOf(ctx);
  const now = new Date();
  const [row] = await executorOf(ctx)
    .update(coreAgentConfirmations)
    .set(
      approve
        ? {
            status: "approved",
            decidedAt: now,
            expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
          }
        : { status: "denied", decidedAt: now },
    )
    .where(
      and(
        eq(coreAgentConfirmations.id, confirmationId),
        eq(coreAgentConfirmations.organizationId, ctx.organizationId),
        eq(coreAgentConfirmations.userId, userId),
        eq(coreAgentConfirmations.status, "pending"),
        gt(coreAgentConfirmations.expiresAt, now),
      ),
    )
    .returning({ id: coreAgentConfirmations.id, operationId: coreAgentConfirmations.operationId });
  if (!row) throw new NotFound({ message: `Pending confirmation ${confirmationId} not found` });
  return row;
}

/**
 * What a decision on a client's card came to once the server replayed the stored request (KO-308); undefined when the
 * request is not one of a client's conversation, which is decided as before.
 */
export type ConfirmationReplay = (
  ctx: OperationContext,
  confirmationId: string,
  approve: boolean,
) => Promise<z.infer<typeof decision> | undefined>;

function decisionOperation(approve: boolean, replay: ConfirmationReplay | undefined) {
  return defineOperation({
    id: approve ? "agents.approveConfirmation" : "agents.denyConfirmation",
    summary: approve
      ? "Approves an irreversible action the caller's agent asked for; the agent's next identical call runs it, once. A client's request made in her Koklo conversation runs at once, as it was stored, and the answer says whether it went. Only the person can approve, never an agent."
      : "Refuses an irreversible action the caller's agent asked for. Only the person can refuse, never an agent.",
    permission: OWN_PERMISSION,
    input: z.object({ confirmationId: z.uuid() }),
    output: decision,
    effect: "write",
    // The person's answer to her agent (KO-911): no agent token answers for her.
    humanOnly: true,
    // The replay of a client's request runs the operation itself: it does not wait inside this call's transaction.
    async prepare({ input, ctx }) {
      personOf(ctx);
      return replay?.(ctx, input.confirmationId, approve);
    },
    run: async ({ input, ctx, prepared }) =>
      (prepared as z.infer<typeof decision> | undefined) ??
      decide(ctx, input.confirmationId, approve),
    log: ({ output }) =>
      kitMessage(approve ? "kit.log.confirmationApproved" : "kit.log.confirmationDenied", {
        operation: output.operationId,
      }),
  });
}

/**
 * Served on the three doors next to the modules' operations (ADR 0005); `replay` is the Koklo conversation's, `modules`
 * name the apps an agent's actions happened in, `publicUrl` is where the MCP door is served (KO-910).
 */
export function agentOperationsOf(
  replay?: ConfirmationReplay,
  modules: readonly AnyModule[] = [],
  publicUrl = "http://localhost:5173",
): readonly AnyOperation[] {
  return [
    createToken,
    listTokens,
    revokeToken,
    listAgentsOperation(publicUrl),
    listAuthorizations,
    authorizeAgent,
    refuseAgent,
    getAgentOperation(modules),
    agentActionsOperation(modules),
    agentRights,
    pauseAgent,
    resumeAgent,
    listConfirmations,
    decisionOperation(true, replay),
    decisionOperation(false, replay),
  ];
}

/** The same operations without the replay of a client's request: for what only needs their list. */
export const agentOperations: readonly AnyOperation[] = agentOperationsOf();
