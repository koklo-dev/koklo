import { RateLimited } from "@koklo/kit";
import { AiCapReachedError } from "@koklo/llm";
import {
  KOKLO_AGENT_ID,
  type OperationMiddleware,
  type OperationSession,
} from "../operations/invoke.ts";
import type { Limits, RateLimitRule } from "./config.ts";
import type { RateLimitStore } from "./rate-limit-store.ts";

/**
 * Whose own limit a call counts against: a local agent's token over MCP (its `agentId` is the token's id), otherwise
 * the person, the Koklo agent included since it acts in her conversation.
 */
function ownLimitOf(session: OperationSession, limits: Limits): [string, RateLimitRule] {
  const { actor } = session;
  if (actor.kind === "agent" && actor.agentId !== KOKLO_AGENT_ID) {
    return [`token:${actor.agentId}`, limits.agentToken];
  }
  return [`person:${actor.userId}`, limits.person];
}

/** The first second of the next UTC month, when the monthly AI budget starts again. */
export function secondsToNextMonth(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return (next - now.getTime()) / 1000;
}

/**
 * Rate limits on every operation call, through every door (KO-026): the caller's own limit first (agent token or
 * person), then the organization's. A call refused by its own limit is not counted against the organization, so a
 * looping agent stops at its token's limit and the other people of the organization keep their pace. Only the door's
 * call counts: the operations it calls in turn (`ctx.call`) do not.
 */
export function operationRateLimits(store: RateLimitStore, limits: Limits): OperationMiddleware {
  return async ({ session, nested }, next) => {
    // An operation another one calls (`ctx.call`) is part of the call the door counted already (KO-1280).
    if (nested) return next();
    const [key, rule] = ownLimitOf(session, limits);
    const own = await store.hit(key, rule);
    if (!own.allowed) {
      throw new RateLimited({
        retryAfterSeconds: own.retryAfterSeconds,
        message: `Rate limit reached for ${key.split(":")[0]}`,
      });
    }
    if (session.organizationId !== null) {
      const organization = await store.hit(
        `organization:${session.organizationId}`,
        limits.organization,
      );
      if (!organization.allowed) {
        throw new RateLimited({
          retryAfterSeconds: organization.retryAfterSeconds,
          message: "Rate limit reached for the organization",
        });
      }
    }
    return next();
  };
}

/**
 * An organization over its monthly AI budget (KO-026): whatever operation asked Koklo to propose, the caller gets a
 * translated message and a retry delay until the next month, on every door. No provider was called.
 */
export function aiBudgetRefusals(now: () => Date = () => new Date()): OperationMiddleware {
  return async (_invocation, next) => {
    try {
      return await next();
    } catch (error) {
      if (!(error instanceof AiCapReachedError)) throw error;
      throw new RateLimited({
        key: "kit.error.aiBudgetReached",
        retryAfterSeconds: secondsToNextMonth(now()),
        message: "Monthly AI budget of the organization reached",
        cause: error,
      });
    }
  };
}

/** The operations that call a provider with a key the person typed (KO-104). */
const KEY_CHECKING_OPERATIONS: ReadonlySet<string> = new Set([
  "settings.verifyAiKey",
  "settings.setAiKey",
]);

/**
 * A small limit of its own for checking AI keys (KO-104), on top of the general ones: each check holds a socket and a
 * provider call for up to 15 seconds, and a key someone pastes can be tried against a provider as often as she likes.
 * Per organization, at most `aiKeyChecks` a window and `aiKeyChecksConcurrent` at the same time on this process; a
 * check over either is refused before anything runs, so nothing waits on the provider for it.
 */
export function aiKeyCheckLimits(store: RateLimitStore, limits: Limits): OperationMiddleware {
  const running = new Map<string, number>();
  return async ({ entry, session }, next) => {
    if (!KEY_CHECKING_OPERATIONS.has(entry.operation.id) || session.organizationId === null) {
      return next();
    }
    const key = `ai-key-checks:${session.organizationId}`;
    const hit = await store.hit(key, limits.aiKeyChecks);
    if (!hit.allowed) {
      throw new RateLimited({
        retryAfterSeconds: hit.retryAfterSeconds,
        message: "Too many AI key checks for the organization",
      });
    }
    const max = limits.aiKeyChecksConcurrent;
    const now = running.get(key) ?? 0;
    if (max > 0 && now >= max) {
      throw new RateLimited({
        retryAfterSeconds: 5,
        message: "AI key checks already running for the organization",
      });
    }
    running.set(key, now + 1);
    try {
      return await next();
    } finally {
      const left = (running.get(key) ?? 1) - 1;
      if (left <= 0) running.delete(key);
      else running.set(key, left);
    }
  };
}
