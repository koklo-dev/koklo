import {
  OPERATION_ERROR_CODES,
  type OperationErrorData,
  operationRoute,
} from "@koklo/contract/operations";
import { isKitError, RateLimited } from "@koklo/kit";
import { type AnyProcedure, ORPCError, os } from "@orpc/server";
import { logger } from "../logger.ts";
import { type PreferencesResolver, requestPreferencesOf } from "../preferences.ts";
import { type OperationInvoker, type OperationSession, SignedOut } from "./invoke.ts";
import type { OperationRegistry } from "./registry.ts";

export interface OperationRpcContext {
  readonly session: OperationSession | undefined;
  /** The response's headers (`ResponseHeadersPlugin`): `Retry-After` on HTTP 429 (KO-026). */
  readonly resHeaders?: Headers;
}

const errorOf = (code: string, key: string, params: OperationErrorData["params"] = {}) =>
  new ORPCError<string, OperationErrorData>(code, { message: key, data: { key, params } });

/**
 * A failed call as the screen receives it: the Kit error's code and its message key with parameters, translated by
 * the screen (ADR 0007). Anything else is logged here and reaches the screen as a generic error, without details.
 */
export function toRpcError(error: unknown, operationId: string): ORPCError<string, unknown> {
  if (error instanceof ORPCError) return error;
  if (isKitError(error)) {
    return errorOf(OPERATION_ERROR_CODES[error.code], error.messageKey, error.params);
  }
  if (error instanceof SignedOut) return errorOf("UNAUTHORIZED", error.messageKey);
  logger.error(
    { operation: operationId, door: "screen", error: String(error) },
    "operation failed",
  );
  return errorOf("INTERNAL_SERVER_ERROR", "kit.error.unexpected");
}

/**
 * The screen door: one oRPC route per operation, `/rpc/<module>/<name>`, generated from the registry. Input is
 * checked by the operation's own schema inside the shared pipeline, so malformed input gives the Kit's `Invalid`
 * like on every other door.
 */
export function operationsRouter(
  registry: OperationRegistry,
  invoker: OperationInvoker,
): Record<string, Record<string, AnyProcedure>> {
  const base = os.$context<OperationRpcContext>();
  const router: Record<string, Record<string, AnyProcedure>> = {};
  for (const { operation } of registry.operations) {
    const { module, name } = operationRoute(operation.id);
    router[module] ??= {};
    router[module][name] = base.handler(({ input, context }) =>
      invoker.invoke("screen", operation.id, input, context.session).catch((error: unknown) => {
        if (error instanceof RateLimited) {
          context.resHeaders?.set("retry-after", String(error.retryAfterSeconds));
        }
        throw toRpcError(error, operation.id);
      }),
    );
  }
  return router;
}

/**
 * The screen's session: the signed-in person, their active organization, and their language and time zone (KO-022):
 * saved, else the organization's, else the browser's (`Accept-Language`, `koklo-time-zone`), used but not saved.
 */
export async function screenSessionOf(
  actor:
    | {
        readonly id: string;
        readonly organizationId: string | null;
        readonly sessionId?: string;
      }
    | undefined,
  request: Request,
  preferences: PreferencesResolver,
): Promise<OperationSession | undefined> {
  if (!actor) return undefined;
  const { id: userId, organizationId } = actor;
  const resolved = await preferences({ userId, organizationId }, requestPreferencesOf(request));
  return {
    actor: { kind: "person", userId },
    organizationId,
    ...resolved,
    ...(actor.sessionId ? { sessionId: actor.sessionId } : {}),
  };
}
