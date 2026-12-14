import { coreAgentConfirmations, coreAgentTokens } from "@koklo/db";
import {
  type AnyOperation,
  defineOperation,
  Forbidden,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { executorOf } from "../operations/context.ts";
import { OWN_PERMISSION } from "../operations/registry.ts";
import { CONFIRMATION_TTL_MS } from "./confirmations.ts";
import { newToken } from "./tokens.ts";

/**
 * The platform's own operations for local agents (KO-004): personal tokens and the confirmations agents ask for. Each
 * acts on the caller's own rows only (`person.self`). The Agents app (sprint 9, `FinAgentsBrancher`) is their screen.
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
  /** The first characters of the token, e.g. `koklo_pat_Ab12`. */
  prefix: z.string(),
  spaceId: z.uuid().nullable(),
  createdAt: z.date(),
  lastUsedAt: z.date().nullable(),
  revokedAt: z.date().nullable(),
});

export const createToken = defineOperation({
  id: "agents.createToken",
  summary:
    "Creates a personal token for a local agent, acting with the caller's permissions, optionally in one space only; the token is shown once.",
  permission: OWN_PERMISSION,
  input: z.object({
    name: z.string().trim().min(1).max(80),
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
  async run({ input, ctx }) {
    const userId = personOf(ctx);
    const { token, hash, prefix } = newToken();
    const [row] = await executorOf(ctx)
      .insert(coreAgentTokens)
      .values({
        organizationId: ctx.organizationId,
        userId,
        spaceId: input.spaceId ?? null,
        name: input.name,
        tokenHash: hash,
        tokenPrefix: prefix,
      })
      .returning({ id: coreAgentTokens.id });
    if (!row) throw new Error("The token was not stored.");
    return { id: row.id, name: input.name, spaceId: input.spaceId ?? null, token };
  },
  log: ({ output }) => ({ key: "kit.log.agentTokenCreated", params: { name: output.name } }),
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
        prefix: coreAgentTokens.tokenPrefix,
        spaceId: coreAgentTokens.spaceId,
        createdAt: coreAgentTokens.createdAt,
        lastUsedAt: coreAgentTokens.lastUsedAt,
        revokedAt: coreAgentTokens.revokedAt,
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

export const revokeToken = defineOperation({
  id: "agents.revokeToken",
  summary:
    "Revokes one of the caller's agent tokens: any agent using it is refused from its next call.",
  permission: OWN_PERMISSION,
  input: z.object({ tokenId: z.uuid() }),
  output: z.object({ id: z.uuid(), name: z.string() }),
  effect: "write",
  async run({ input, ctx }) {
    const [row] = await executorOf(ctx)
      .update(coreAgentTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(coreAgentTokens.id, input.tokenId),
          eq(coreAgentTokens.organizationId, ctx.organizationId),
          eq(coreAgentTokens.userId, ownerOf(ctx)),
          isNull(coreAgentTokens.revokedAt),
        ),
      )
      .returning({ id: coreAgentTokens.id, name: coreAgentTokens.name });
    if (!row) throw new NotFound({ message: `Agent token ${input.tokenId} not found` });
    return row;
  },
  log: ({ output }) => ({ key: "kit.log.agentTokenRevoked", params: { name: output.name } }),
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

const decision = z.object({ id: z.uuid(), operationId: z.string() });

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

export const approveConfirmation = defineOperation({
  id: "agents.approveConfirmation",
  summary:
    "Approves an irreversible action the caller's agent asked for; the agent's next identical call runs it, once. Only the person can approve, never an agent.",
  permission: OWN_PERMISSION,
  input: z.object({ confirmationId: z.uuid() }),
  output: decision,
  effect: "write",
  run: ({ input, ctx }) => decide(ctx, input.confirmationId, true),
  log: ({ output }) => ({
    key: "kit.log.confirmationApproved",
    params: { operation: output.operationId },
  }),
});

export const denyConfirmation = defineOperation({
  id: "agents.denyConfirmation",
  summary:
    "Refuses an irreversible action the caller's agent asked for. Only the person can refuse, never an agent.",
  permission: OWN_PERMISSION,
  input: z.object({ confirmationId: z.uuid() }),
  output: decision,
  effect: "write",
  run: ({ input, ctx }) => decide(ctx, input.confirmationId, false),
  log: ({ output }) => ({
    key: "kit.log.confirmationDenied",
    params: { operation: output.operationId },
  }),
});

/** Served on the three doors next to the modules' operations (ADR 0005). */
export const agentOperations: readonly AnyOperation[] = [
  createToken,
  listTokens,
  revokeToken,
  listConfirmations,
  approveConfirmation,
  denyConfirmation,
];
