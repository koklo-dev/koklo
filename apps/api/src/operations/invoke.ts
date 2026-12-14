import type { Database } from "@koklo/db";
import { type EventRuntime, eventCatalogOf, performOperation } from "@koklo/events";
import {
  type Actor,
  type Door,
  Forbidden,
  NotFound,
  parseOperationInput,
  type Translator,
} from "@koklo/kit";
import type { Access, AccessResource, ResourceLocation } from "../access.ts";
import { type CallScope, operationContext } from "./context.ts";
import type { OperationRegistry, RegisteredOperation } from "./registry.ts";

/** Who calls, as each door establishes it: the screen from the session cookie, MCP from a personal token (KO-004). */
export interface OperationSession {
  /** A person, or an agent or app acting for one, never with more than that person's permissions. */
  readonly actor: Exclude<Actor, { kind: "system" }>;
  /** The active organization; null for someone who has none yet. */
  readonly organizationId: string | null;
  readonly locale: string;
}

/** No session: the caller must sign in. Not a Kit error, since an operation never throws it. */
export class SignedOut extends Error {
  override readonly name = "SignedOut";
  readonly messageKey = "kit.error.signedOut";
}

/** One call, as middlewares see it, before the pre-call checks. */
export interface Invocation {
  readonly door: Door;
  readonly entry: RegisteredOperation;
  readonly session: OperationSession;
}

/**
 * Wraps every call through every door, checks included: traces (KO-017) and rate limits (KO-026) plug in here.
 * Call `next()` to go on; throw to refuse.
 */
export type OperationMiddleware = (
  invocation: Invocation,
  next: () => Promise<unknown>,
) => Promise<unknown>;

export interface OperationInvoker {
  /** Runs an operation for a door, after the checks every door shares. */
  invoke(
    door: Door,
    operationId: string,
    input: unknown,
    session: OperationSession | undefined,
  ): Promise<unknown>;
}

export interface OperationInvokerOptions {
  readonly db: Database;
  readonly registry: OperationRegistry;
  readonly access: Access;
  /** The Kit's catalog and every module's, for `ctx.t`. */
  readonly translator: Translator;
  readonly middlewares?: readonly OperationMiddleware[];
}

/** What the call is about: the input's `projectId`, else its `spaceId`, else the active organization. */
function resourceOf(input: unknown, organizationId: string): AccessResource {
  const fields = (typeof input === "object" && input !== null ? input : {}) as {
    readonly projectId?: unknown;
    readonly spaceId?: unknown;
  };
  if (typeof fields.projectId === "string") return { type: "project", id: fields.projectId };
  if (typeof fields.spaceId === "string") return { type: "space", id: fields.spaceId };
  return { type: "organization", id: organizationId };
}

const SEE: Readonly<Record<"project" | "space", string>> = {
  project: "project.read",
  space: "space.read",
};

/**
 * The resource, if the actor may know it exists: one of another organization, or of a space the actor does not reach,
 * is `NotFound`, never `Forbidden`, so its existence leaks to nobody.
 */
async function locateFor(
  access: Access,
  session: OperationSession,
  organizationId: string,
  resource: AccessResource,
): Promise<ResourceLocation> {
  const notFound = () =>
    new NotFound({ message: `${resource.type} ${resource.id} not found in ${organizationId}` });
  const at = await access.whereIs(resource);
  if (!at || at.organizationId !== organizationId) throw notFound();
  if (
    resource.type !== "organization" &&
    !(await access.can(session.actor, SEE[resource.type], resource))
  ) {
    throw notFound();
  }
  return at;
}

/** Session, organization, resource, permission: the checks every door runs before an operation (ADR 0005). */
async function checkCall(
  access: Access,
  { door, entry, session }: Invocation,
  rawInput: unknown,
): Promise<CallScope> {
  const { operation } = entry;
  const organizationId = session.organizationId;
  if (organizationId === null) {
    throw new Forbidden({ key: "kit.error.noOrganization", message: "No active organization" });
  }
  const input = await parseOperationInput(operation, rawInput);
  const resource = resourceOf(input, organizationId);
  const at = await locateFor(access, session, organizationId, resource);
  await access.authorize(session.actor, operation.permission, resource);
  // The person's confirmation in Koklo arrives with MCP (KO-004); until then, only the screen may do it.
  if (operation.effect === "irreversible" && door !== "screen") {
    throw new Forbidden({ key: "kit.error.confirmationRequired" });
  }
  const { actor, locale } = session;
  return { actor, organizationId, spaceId: at.spaceId, projectId: at.projectId, locale };
}

function chain(
  middlewares: readonly OperationMiddleware[],
  invocation: Invocation,
  last: () => Promise<unknown>,
): Promise<unknown> {
  const step = (index: number): Promise<unknown> => {
    const middleware = middlewares[index];
    return middleware ? middleware(invocation, () => step(index + 1)) : last();
  };
  return step(0);
}

export function createOperationInvoker(options: OperationInvokerOptions): OperationInvoker {
  const { registry, access, translator, middlewares = [] } = options;
  const runtime: EventRuntime = { db: options.db, catalog: eventCatalogOf(registry.modules) };
  const invoker: OperationInvoker = {
    async invoke(door, operationId, input, session) {
      if (!session) throw new SignedOut(`No session for ${operationId}`);
      const entry = registry.get(operationId);
      if (!entry) throw new NotFound({ message: `Unknown operation ${operationId}` });
      const invocation: Invocation = { door, entry, session };
      return chain(middlewares, invocation, async () => {
        const scope = await checkCall(access, invocation, input);
        let spaces: Promise<ReadonlySet<string>> | undefined;
        const ports = {
          translator,
          spaces: () => {
            spaces ??= access.accessibleSpaceIds(scope.actor, scope.organizationId);
            return spaces;
          },
          // Same actor, same door, same checks. The called operation runs in its own transaction for now.
          call: <T>(id: string, next: unknown) =>
            invoker.invoke(door, id, next, session) as Promise<T>,
        };
        return performOperation(runtime, {
          operation: entry.operation,
          input,
          door,
          contextFor: (executor) => operationContext(operationId, scope, ports, executor),
        });
      });
    },
  };
  return invoker;
}
