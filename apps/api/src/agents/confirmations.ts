import { createHash } from "node:crypto";
import { coreAgentConfirmations, type Database } from "@koklo/db";
import { Conflict, Forbidden } from "@koklo/kit";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import {
  type ConfirmationClaim,
  type ConfirmationGate,
  ConfirmationPending,
  type ConfirmationRequest,
} from "../operations/invoke.ts";

/** A request waits this long for its person, and an approval this long for the agent's retry. */
export const CONFIRMATION_TTL_MS = 24 * 60 * 60 * 1000;

/** JSON with sorted keys: the same input always gives the same hash. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function inputHashOf(input: unknown): string {
  return createHash("sha256").update(canonical(input)).digest("hex");
}

/** The open request of this token for exactly this call: pending, or decided and not yet used. */
async function openRequest(
  db: Database,
  request: ConfirmationRequest,
  inputHash: string,
  now: Date,
) {
  const [open] = await db
    .select()
    .from(coreAgentConfirmations)
    .where(
      and(
        eq(coreAgentConfirmations.tokenId, request.tokenId),
        eq(coreAgentConfirmations.operationId, request.operationId),
        eq(coreAgentConfirmations.inputHash, inputHash),
        inArray(coreAgentConfirmations.status, ["pending", "approved", "denied"]),
        isNull(coreAgentConfirmations.settledAt),
        gt(coreAgentConfirmations.expiresAt, now),
      ),
    )
    .orderBy(desc(coreAgentConfirmations.createdAt))
    .limit(1);
  return open;
}

/** Stores a new pending request, and tells the agent to wait for its person. */
async function ask(
  db: Database,
  { operationId, input, scope, tokenId }: ConfirmationRequest,
  inputHash: string,
  expiresAt: Date,
): Promise<never> {
  if (scope.actor.kind === "system") throw new Error("The platform needs no confirmation.");
  const [created] = await db
    .insert(coreAgentConfirmations)
    .values({
      organizationId: scope.organizationId,
      userId: scope.actor.userId,
      tokenId,
      operationId,
      input: input ?? null,
      inputHash,
      projectId: scope.projectId,
      expiresAt,
    })
    .returning({ id: coreAgentConfirmations.id, expiresAt: coreAgentConfirmations.expiresAt });
  if (!created) throw new Error("The confirmation request was not stored.");
  throw new ConfirmationPending(created.id, created.expiresAt);
}

/** Marks a decided request as used by this call; another call using it at the same time gets `Conflict`. */
async function settle(db: Database, id: string, now: Date): Promise<void> {
  const [claimed] = await db
    .update(coreAgentConfirmations)
    .set({ settledAt: now })
    .where(and(eq(coreAgentConfirmations.id, id), isNull(coreAgentConfirmations.settledAt)))
    .returning({ id: coreAgentConfirmations.id });
  if (!claimed) throw new Conflict({ message: `Confirmation ${id} is being used by another call` });
}

/**
 * Confirmations of irreversible calls made by agents over MCP (ADR 0005, KO-004), stored in
 * `core_agent_confirmations`. The first call stores a pending request; the person approves or refuses it in Koklo
 * (`agents.approveConfirmation`, which an agent cannot call); the agent's next identical call runs the operation once
 * it is approved, and only once.
 */
export function createConfirmationGate(
  db: Database,
  ttlMs = CONFIRMATION_TTL_MS,
): ConfirmationGate {
  return {
    async claim(request) {
      const inputHash = inputHashOf(request.input);
      const now = new Date();
      const open = await openRequest(db, request, inputHash, now);
      if (!open) return ask(db, request, inputHash, new Date(now.getTime() + ttlMs));
      if (open.status === "pending") throw new ConfirmationPending(open.id, open.expiresAt);
      // Refused or approved: this call settles it, so the agent hears of a refusal once and runs an approval once.
      await settle(db, open.id, now);
      if (open.status === "denied") {
        throw new Forbidden({
          key: "kit.error.confirmationDenied",
          message: `Confirmation ${open.id} was refused`,
        });
      }
      const claim: ConfirmationClaim = {
        async settle(outcome) {
          await db
            .update(coreAgentConfirmations)
            .set({ status: outcome })
            .where(eq(coreAgentConfirmations.id, open.id));
        },
      };
      return claim;
    },
  };
}
