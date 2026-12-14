import { SELF_PERMISSION } from "@koklo/contract";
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

/**
 * The permission of the platform's own operations about the caller's own things (their agent tokens, the confirmations
 * their agent asked for, their bell, search ⌘K): every member of the organization holds it, on their own rows only. It
 * is not in the access policy: the pre-call checks skip `can` for it, and each such operation filters by `ctx.actor`
 * itself (search ⌘K calls each module's search, which checks its own permission).
 */
export const OWN_PERMISSION = SELF_PERMISSION;

/** An operation as the three doors see it (ADR 0005): one entry, three ways in. */
export interface RegisteredOperation {
  readonly operation: AnyOperation;
  /**
   * True for the platform's own operations (agent tokens, confirmations, the bell, search ⌘K): they also reach the
   * core tables.
   */
  readonly platform: boolean;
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

function register(operation: AnyOperation, platform: boolean): RegisteredOperation {
  const { module, name } = operationRoute(operation.id);
  return {
    operation,
    platform,
    ownerId: module,
    route: `/rpc/${module}/${name}`,
    tool: operation.id.replaceAll(".", "_"),
  };
}

/**
 * `platform` holds the platform's own operations (KO-004: agent tokens and confirmations; KO-011: notifications and
 * search), served on the three doors like any module's; a module may not take their first segment.
 */
export function createOperationRegistry(
  validated: ValidatedModules,
  platform: readonly AnyOperation[] = [],
): OperationRegistry {
  const fromModules = validated.operations.map((operation) => register(operation, false));
  const own = platform.map((operation) => register(operation, true));
  const operations = [...fromModules, ...own];
  const owners = new Set(operations.map((entry) => entry.ownerId));
  const reserved = new Set<string>([...HAND_WRITTEN_ROUTES, ...own.map((entry) => entry.ownerId)]);
  const clashes = [...new Set(fromModules.map((entry) => entry.ownerId))].filter((id) =>
    reserved.has(id),
  );
  if (clashes.length > 0) {
    throw new KitManifestError(
      clashes.map((id) => `Module ${id} takes the name of a platform route (/rpc/${id}).`),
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
