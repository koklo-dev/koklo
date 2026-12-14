/**
 * The screen door's contract, derived from the operations of enabled modules (ADR 0005, KO-003): operation
 * `tickets.move` becomes the oRPC route `/rpc/tickets/move`. The API builds its router from the same derivation and
 * the screen gets its typed client from it (`./client`), so nobody writes a route or a client type by hand.
 */
import type { AnyModule, AnyOperation, MessageParams } from "@koklo/kit";
import { type ContractProcedure, oc } from "@orpc/contract";

/** `tickets.move` → `tickets`. */
export type OperationModuleId<Id extends string> = Id extends `${infer Module}.${string}`
  ? Module
  : never;
/** `tickets.move` → `move`: the route's last segment. */
export type OperationName<Id extends string> = Id extends `${string}.${infer Name}` ? Name : never;

/** The contract of one operation: its input and output schemas; errors are the shared `OperationErrorData`. */
export type OperationContract<Op extends AnyOperation> = ContractProcedure<
  Op["input"],
  Op["output"],
  Record<never, never>,
  Record<never, never>
>;

export type ModuleContract<Module extends AnyModule> = {
  [Op in Module["operations"][number] as OperationName<Op["id"]>]: OperationContract<Op>;
};

/** `{ [moduleId]: { [operationName]: procedure } }`, keyed exactly like the routes. */
export type OperationsContract<Modules extends readonly AnyModule[]> = {
  [Module in Modules[number] as Module["id"]]: ModuleContract<Module>;
};

/** Where an operation is served: `{ module: "tickets", name: "move" }` is `/rpc/tickets/move`. */
export function operationRoute(operationId: string): {
  readonly module: string;
  readonly name: string;
} {
  const dot = operationId.indexOf(".");
  if (dot <= 0 || dot === operationId.length - 1) {
    throw new Error(`Operation id ${operationId} must be <module>.<name>.`);
  }
  return { module: operationId.slice(0, dot), name: operationId.slice(dot + 1) };
}

/** The oRPC contract of a list of operations, nested by module like the routes. */
export function contractOfOperations(
  operations: readonly AnyOperation[],
): Record<string, Record<string, OperationContract<AnyOperation>>> {
  const contract: Record<string, Record<string, OperationContract<AnyOperation>>> = {};
  for (const operation of operations) {
    const { module, name } = operationRoute(operation.id);
    contract[module] ??= {};
    contract[module][name] = oc.input(operation.input).output(operation.output);
  }
  return contract;
}

/** The oRPC contract of enabled modules, typed from their manifests. */
export function contractOf<const Modules extends readonly AnyModule[]>(
  modules: Modules,
): OperationsContract<Modules> {
  return contractOfOperations(
    modules.flatMap((module) => module.operations),
  ) as OperationsContract<Modules>;
}

/**
 * The `data` of every error an operation route returns: a message key and its parameters, translated by the screen in
 * the reader's language (ADR 0007). The error's `message` is the same key: technical details stay in the server logs.
 */
export interface OperationErrorData {
  readonly key: string;
  readonly params: MessageParams;
}

/**
 * oRPC codes of the Kit errors. `INVALID` becomes `BAD_REQUEST`, the code oRPC gives malformed input too, so a screen
 * handles both the same way. `RATE_LIMITED` is HTTP 429, sent with `Retry-After` (KO-026).
 */
export const OPERATION_ERROR_CODES = {
  NOT_FOUND: "NOT_FOUND",
  FORBIDDEN: "FORBIDDEN",
  CONFLICT: "CONFLICT",
  INVALID: "BAD_REQUEST",
  RATE_LIMITED: "TOO_MANY_REQUESTS",
} as const;
