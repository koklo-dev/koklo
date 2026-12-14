/**
 * The screen's typed client for operations (KO-003), generated from the module manifests: `client.example.hello(…)`
 * is typed by the `example.hello` operation's schemas, with no hand-written type.
 */
import type { AnyModule } from "@koklo/kit";
import { type ClientLink, createORPCClient, ORPCError } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import type { OperationErrorData, OperationsContract } from "./operations.ts";

export type { OperationErrorData, OperationsContract } from "./operations.ts";
export { operationRoute } from "./operations.ts";

export type OperationsClient<Modules extends readonly AnyModule[]> = ContractRouterClient<
  OperationsContract<Modules>
>;

/** A client for the operations of `Modules`, over a link (an `RPCLink` to `/rpc` on the screen). */
export function createOperationsClient<const Modules extends readonly AnyModule[]>(
  link: ClientLink<Record<never, never>>,
): OperationsClient<Modules> {
  return createORPCClient<OperationsClient<Modules>>(link);
}

function isErrorData(data: unknown): data is OperationErrorData {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as { key?: unknown }).key === "string" &&
    typeof (data as { params?: unknown }).params === "object"
  );
}

/**
 * The message to show for an operation's error, as a key and parameters for the screen's catalogs; undefined when
 * the error did not come from an operation route (network failure), so the screen shows its own generic text.
 */
export function operationErrorOf(error: unknown): OperationErrorData | undefined {
  if (!(error instanceof ORPCError)) return undefined;
  return isErrorData(error.data) ? { key: error.data.key, params: error.data.params } : undefined;
}
