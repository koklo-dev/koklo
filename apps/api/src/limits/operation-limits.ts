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
function secondsToNextMonth(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return (next - now.getTime()) / 1000;
}

/**
 * Rate limits on every operation call, through every door (KO-026): the caller's own limit first (agent token or
 * person), then the organization's. A call refused by its own limit is not counted against the organization, so a
 * looping agent stops at its token's limit and the other people of the organization keep their pace.
 */
export function operationRateLimits(store: RateLimitStore, limits: Limits): OperationMiddleware {
  return async ({ session }, next) => {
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
