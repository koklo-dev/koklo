import { operationRoute } from "@koklo/contract/operations";
import {
  type AnyModule,
  type AnyOperation,
  KitManifestError,
  type ValidatedModules,
} from "@koklo/kit";

/**
 * Top-level names of the hand-written routes, served until they are ported to operations (KO-019). A module may not
 * take one of them: its routes would shadow the old ones.
 */
export const HAND_WRITTEN_ROUTES = [
  "me",
  "settings",
  "github",
  "projects",
  "spec",
  "sync",
  "conflicts",
] as const;

/** An operation as the three doors see it (ADR 0005): one entry, three ways in. */
export interface RegisteredOperation {
  readonly operation: AnyOperation;
  /** The module or connector that declares it: `tickets` for `tickets.move`. */
  readonly ownerId: string;
  /** The screen door: `/rpc/tickets/move`. */
  readonly route: string;
  /** The MCP door (KO-004): `tickets_move`. */
  readonly tool: string;
}

/**
 * Every operation served, read once at startup from the enabled modules and connectors. The screen's router (KO-003),
 * the MCP server (KO-004) and the agent's tools (KO-005) are all generated from it; rate limits (KO-026) hang off its
 * entries.
 */
export interface OperationRegistry {
  readonly modules: readonly AnyModule[];
  readonly operations: readonly RegisteredOperation[];
  /** Module and connector ids that have at least one operation: the first segment of their routes. */
  readonly owners: ReadonlySet<string>;
  get(operationId: string): RegisteredOperation | undefined;
}

function register(operation: AnyOperation): RegisteredOperation {
  const { module, name } = operationRoute(operation.id);
  return {
    operation,
    ownerId: module,
    route: `/rpc/${module}/${name}`,
    tool: operation.id.replaceAll(".", "_"),
  };
}

export function createOperationRegistry(validated: ValidatedModules): OperationRegistry {
  const operations = validated.operations.map(register);
  const owners = new Set(operations.map((entry) => entry.ownerId));
  const clashes = HAND_WRITTEN_ROUTES.filter((route) => owners.has(route));
  if (clashes.length > 0) {
    throw new KitManifestError(
      clashes.map((id) => `Module ${id} takes the name of a hand-written route (/rpc/${id}).`),
    );
  }
  const byId = new Map(operations.map((entry) => [entry.operation.id, entry]));
  return {
    modules: validated.modules,
    operations,
    owners,
    get: (operationId) => byId.get(operationId),
  };
}
