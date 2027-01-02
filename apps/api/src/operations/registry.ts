import { SELF_PERMISSION } from "@koklo/contract";
import { operationRoute } from "@koklo/contract/operations";
import {
  type AnyModule,
  type AnyOperation,
  KitManifestError,
  type ValidatedModules,
} from "@koklo/kit";

/**
 * The operations a person may call before she belongs to any organization: the screen asks who is signed in first
 * (KO-019), and she confirms her language and time zone before creating the first one (KO-110). They only ever
 * touch the caller's own rows; a write of them leaves no activity entry, which belongs to an organization.
 */
export const OPERATIONS_WITHOUT_ORGANIZATION: ReadonlySet<string> = new Set([
  "me.get",
  "team.checkSlug",
  "account.setPreferences",
]);

/**
 * The operations about an organization the person picks, not the one active in her session (KO-102): she may be in
 * several and has not picked yet after a sign-in. Their input names the organization (`organizationId`); the checks
 * run on that one, and it must be one she belongs to.
 */
export const OPERATIONS_ACROSS_ORGANIZATIONS: ReadonlySet<string> = new Set([
  "team.setActiveOrganization",
]);

/**
 * The operation that creates an organization (KO-103): the caller belongs to none yet. The invoker allocates the id of
 * the organization to come as the call's organization, so the call's log entry and events land in it, and refuses a
 * person who already belongs to one.
 */
export const OPERATIONS_CREATING_ORGANIZATION: ReadonlySet<string> = new Set([
  "team.createOrganization",
]);

/**
 * The operations on an invitation, by the person it is written for (KO-303): she belongs to the organization only once
 * she accepts, so the call's organization is the invitation's. The input names the invitation (`invitationId`); an id
 * that is no invitation is not found, and the operation itself refuses another address, a closed or an expired
 * invitation. Only a person at the screen calls them.
 */
export const OPERATIONS_ON_INVITATION: ReadonlySet<string> = new Set([
  "team.acceptInvitation",
  "team.declineInvitation",
]);

/**
 * The operations about the people of the spaces the caller reaches (KO-105, `team.summary`): their permission is held
 * in a space (a Developer or a Designer holds it there, not on the organization), so the call passes when the caller
 * holds it on the organization or on any space she reaches; a token limited to one space counts that space only, and
 * the operation reads no further than the spaces of the call.
 */
export const OPERATIONS_IN_ANY_SPACE: ReadonlySet<string> = new Set([
  "team.summary",
  "team.members",
  "team.roles",
  "team.removeMember",
  // The team's agents (KO-909): a Developer or a Designer sees them from her space.
  "agents.list",
  "agents.get",
  // What they did and what each role lets them do (KO-911).
  "agents.actions",
  "agents.rights",
]);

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
  /**
   * Operations of a module that the platform implements, since they need what a module does not reach (a job queue, the
   * organization's AI keys): under the module's name, `functional.propose` (KO-405).
   */
  moduleOwn: readonly AnyOperation[] = [],
): OperationRegistry {
  const fromModules = validated.operations.map((operation) => register(operation, false));
  const own = platform.map((operation) => register(operation, true));
  const implemented = moduleOwn.map((operation) => register(operation, true));
  const operations = [...fromModules, ...own, ...implemented];
  const taken = new Set(fromModules.map((entry) => entry.operation.id));
  const twice = implemented.filter((entry) => taken.has(entry.operation.id));
  if (twice.length > 0) {
    throw new KitManifestError(
      twice.map((entry) => `Operation ${entry.operation.id} is declared twice.`),
    );
  }
  const owners = new Set(operations.map((entry) => entry.ownerId));
  const reserved = new Set<string>(own.map((entry) => entry.ownerId));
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
