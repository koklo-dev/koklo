import {
  OPERATION_ERROR_CODES,
  type OperationErrorData,
  operationRoute,
} from "@koklo/contract/operations";
import { isKitError, resolveLocale } from "@koklo/kit";
import { type AnyProcedure, ORPCError, os } from "@orpc/server";
import { type OperationInvoker, type OperationSession, SignedOut } from "./invoke.ts";
import type { OperationRegistry } from "./registry.ts";

export interface OperationRpcContext {
  readonly session: OperationSession | undefined;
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
  console.error(JSON.stringify({ level: "error", operation: operationId, error: String(error) }));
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
        throw toRpcError(error, operation.id);
      }),
    );
  }
  return router;
}

/** The screen's session: the signed-in person, their active organization and the request's language. */
export function screenSessionOf(
  actor: { readonly id: string; readonly organizationId: string | null } | undefined,
  request: Request,
): OperationSession | undefined {
  if (!actor) return undefined;
  // The person's own language setting and Accept-Language negotiation arrive with KO-022.
  const requested = request.headers.get("accept-language")?.split(",")[0]?.split(";")[0]?.trim();
  return {
    actor: { kind: "person", userId: actor.id },
    organizationId: actor.organizationId,
    locale: resolveLocale([requested]),
  };
}
