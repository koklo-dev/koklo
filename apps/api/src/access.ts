import { type Access, type AccessResource, createAccess } from "@koklo/db";
import { type EventRuntime, type OperationCall, performOperation } from "@koklo/events";
import type { AnyOperation, OperationOutput } from "@koklo/kit";

/** `can` lives in `@koklo/db`, so the worker checks permissions the same way (KO-405). */
export type { Access, AccessResource, ResourceLocation } from "@koklo/db";
export { createAccess };

/**
 * Runs an operation the way a door will (KO-003): the permission first, on the resource the call is about, then the
 * operation, which for a write commits together with its events and its activity log entry (KO-007). Nothing runs
 * when the permission is refused.
 */
export async function callOperation<Op extends AnyOperation>(
  access: Access,
  runtime: EventRuntime,
  call: OperationCall<Op>,
  resource: AccessResource,
): Promise<OperationOutput<Op>> {
  // The actor does not depend on the executor: the context is only built here to read it.
  const { actor } = call.contextFor(runtime.db);
  await access.authorize(actor, call.operation.permission, resource);
  return performOperation(runtime, call);
}
