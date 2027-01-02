import { randomUUID } from "node:crypto";
import { type Database, type Executor, invitations, members } from "@koklo/db";
import { type EventRuntime, eventCatalogOf, performOperation } from "@koklo/events";
import {
  type Actor,
  type Door,
  Forbidden,
  isProposalOperation,
  type KitAgent,
  type KitChecks,
  NESTED_AGENT,
  NotFound,
  parseOperationInput,
  refuseHumanOnly,
  type Translator,
} from "@koklo/kit";
import { kitMailOf, type MailJobData, type MailQueue } from "@koklo/mail";
import type { SpecWrites } from "@koklo/sync";
import { and, eq } from "drizzle-orm";
import type { Access, AccessResource, ResourceLocation } from "../access.ts";
import { type CheckQueue, kitChecksOf } from "../checks.ts";
import { isNestedAgentOperation } from "../koklo-agent/operations.ts";
import { logger } from "../logger.ts";
import { isRole } from "../roles.ts";
import { type CallScope, operationContext } from "./context.ts";
import { peopleOf } from "./people.ts";
import {
  OPERATIONS_ACROSS_ORGANIZATIONS,
  OPERATIONS_CREATING_ORGANIZATION,
  OPERATIONS_IN_ANY_SPACE,
  OPERATIONS_ON_INVITATION,
  OPERATIONS_WITHOUT_ORGANIZATION,
  type OperationRegistry,
  OWN_PERMISSION,
  type RegisteredOperation,
} from "./registry.ts";

/** Who calls, as each door establishes it: the screen from the session cookie, MCP from a personal token (KO-004). */
export interface OperationSession {
  /**
   * A person, or an agent or app acting for one, never with more than that person's permissions. Over MCP, an agent
   * whose `agentId` is its token's id: rate limits per token (KO-026) key on it.
   */
  readonly actor: Exclude<Actor, { kind: "system" }>;
  /** The active organization; null for someone who has none yet. */
  readonly organizationId: string | null;
  /** The person's language and time zone, resolved by the door (`preferencesResolverOf`, KO-022). */
  readonly locale: string;
  readonly timeZone: string;
  /** An agent token restricted to one space reaches that space only (KO-004). */
  readonly onlySpaceId?: string | null;
  /**
   * The browser session the call comes from: the screen's, or the one the Koklo agent chats in. Never over MCP. The only
   * session a pick of organization changes.
   */
  readonly sessionId?: string | null;
  /** The Koklo conversation a call of the Koklo agent is made in: its confirmations belong to it alone. */
  readonly conversationId?: string | null;
}

/** No session: the caller must sign in. Not a Kit error, since an operation never throws it. */
export class SignedOut extends Error {
  override readonly name = "SignedOut";
  readonly messageKey = "kit.error.signedOut";
}

/**
 * An agent asked for an irreversible operation: a confirmation request waits for its person in Koklo (ADR 0005). Not
 * a failure: the agent calls again with the same input once it is approved, and the operation runs then, once.
 */
export class ConfirmationPending extends Error {
  override readonly name = "ConfirmationPending";
  readonly messageKey = "kit.confirmation.pending";
  readonly confirmationId: string;
  readonly expiresAt: Date;

  constructor(confirmationId: string, expiresAt: Date) {
    super(`Confirmation ${confirmationId} is pending`);
    this.confirmationId = confirmationId;
    this.expiresAt = expiresAt;
  }
}

/** The `agentId` of the Koklo agent, Koklo's own server agent (KO-005); a local agent's is its token's id. */
export const KOKLO_AGENT_ID = "koklo";

/** An irreversible call an agent made, as the confirmation gate sees it, after every other check passed. */
export interface ConfirmationRequest {
  readonly operationId: string;
  /** The parsed input: the retry must ask for exactly the same thing. */
  readonly input: unknown;
  readonly scope: CallScope;
  /** `mcp`: a local agent with a token; `agent`: the Koklo agent, in a conversation with its person. */
  readonly door: "mcp" | "agent";
  /** The agent token the call came with over MCP; null for the Koklo agent, which has none. */
  readonly tokenId: string | null;
  /** The conversation the Koklo agent asks in; null over MCP. An approval of another conversation never matches. */
  readonly conversationId: string | null;
}

/** An approval being used: the gate records how the operation ended, so it never runs twice. */
export interface ConfirmationClaim {
  settle(outcome: "done" | "failed"): Promise<void>;
}

/**
 * The person's confirmation of an agent's irreversible call (KO-004). `claim` resolves when the person approved this
 * exact call in Koklo, and uses the approval up; otherwise it throws `ConfirmationPending` (a new or still pending
 * request) or a Kit error (refused).
 */
export interface ConfirmationGate {
  claim(request: ConfirmationRequest): Promise<ConfirmationClaim>;
}

/** One call, as middlewares see it, before the pre-call checks. */
export interface Invocation {
  readonly door: Door;
  readonly entry: RegisteredOperation;
  readonly session: OperationSession;
  /**
   * Called by another operation (`ctx.call`), not by the door itself: `review.overview` reading each deliverable's
   * summary. The rate limits count the door's call only (KO-1280).
   */
  readonly nested?: boolean;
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
  /**
   * Confirmations of irreversible calls made by agents, over MCP or by the Koklo agent; without it, only the screen may
   * run them.
   */
  readonly confirmations?: ConfirmationGate;
  /** Where `ctx.mail.send` queues emails for the worker (KO-108); without it, operations cannot send email. */
  readonly mail?: MailQueue;
  /**
   * Koklo's agent for one call (KO-208): only a module's `<module>.propose` and an operation declared with `asksKoklo`
   * (KO-702, never on Koklo's own door) receive it. Without it, they fail with `kit.error.agentUnavailable`.
   */
  readonly agent?: (scope: CallScope) => KitAgent;
  /** What `ctx.spec.write` goes through: the spec codecs and the git sync request (ADR 0001). */
  readonly specWrites?: SpecWrites;
  /** Where `ctx.checks.publish` queues check runs for the worker (KO-1011); without it, modules publish none. */
  readonly checks?: CheckQueue;
}

/** `ctx.checks` when the API queues check runs and the call is about a project (KO-1011). */
function checksPort(
  options: OperationInvokerOptions,
  projectId: string | null,
  defer: (work: () => Promise<unknown>) => void,
): { checks?: KitChecks } {
  const checks = options.checks
    ? kitChecksOf(options.db, options.checks, projectId, defer)
    : undefined;
  return checks ? { checks } : {};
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

/**
 * A refusal that says whom the permission belongs to, in the caller's language ("Owner and Admin"), so the person or
 * their agent knows whom to ask.
 */
function refusal(
  access: Access,
  translator: Translator,
  permission: string,
  locale: string,
): Forbidden {
  const message = `${permission} refused`;
  const holders = access.holdersOf(permission);
  if (holders.length === 0) return new Forbidden({ message });
  const t = translator.forLocale(locale);
  const roles = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    holders.map((key) => t(key)),
  );
  return new Forbidden({
    key: "kit.error.permissionHeldBy",
    params: { permission, roles },
    message,
  });
}

interface CheckedCall {
  readonly scope: CallScope;
  /** The input, parsed by the operation's schema. */
  readonly input: unknown;
}

/**
 * The organization a "pick one of mine" call (`team.setActiveOrganization`) is about: the one in its input, if the
 * actor belongs to it with one of the six roles (as `sessionActorOf` requires, so a pick can never lead to a session
 * with no role). Any other, existing or not, is `NotFound`, so nobody learns which organizations exist. Being a member
 * is what `team.read` means: every role holds it.
 *
 * What the pick changes is the calling browser session only. A call that comes from none (a local agent over MCP, with
 * a token that is bound to one organization) can only name its token's organization, and a token limited to one space
 * is refused: neither may move a person's screen.
 */
async function pickedOrganization(
  db: Database,
  session: OperationSession,
  input: unknown,
): Promise<string> {
  const { organizationId } = input as { readonly organizationId: string };
  if (session.onlySpaceId) {
    throw new Forbidden({
      key: "kit.error.outsideTokenSpace",
      message: `Token limited to space ${session.onlySpaceId}`,
    });
  }
  if (!session.sessionId && organizationId !== session.organizationId) {
    throw new Forbidden({
      key: "kit.error.outsideTokenOrganization",
      message: "Token belongs to another organization",
    });
  }
  const [membership] = await db
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.organizationId, organizationId), eq(members.userId, personOf(session))));
  if (!membership || !isRole(membership.role)) {
    throw new NotFound({ message: `organization ${organizationId} not found` });
  }
  return organizationId;
}

const personOf = ({ actor }: OperationSession) => actor.userId;

/**
 * The organization an invitation belongs to (`team.acceptInvitation`, `team.declineInvitation`): the call is made by
 * the person it is written for, who is not a member yet, so it is the invitation's, not the session's. Only a person at
 * the screen goes this far: a token, an agent or the Koklo agent never joins an organization for someone. An id that is
 * no invitation is not found; every other check is the operation's, under the team's lock.
 */
async function invitedOrganization(
  db: Database,
  session: OperationSession,
  input: unknown,
): Promise<string> {
  if (session.actor.kind !== "person" || !session.sessionId) {
    throw new Forbidden({ key: "kit.error.invitationScreenOnly" });
  }
  const { invitationId } = input as { readonly invitationId: string };
  const [row] = await db
    .select({ organizationId: invitations.organizationId })
    .from(invitations)
    .where(eq(invitations.id, invitationId));
  if (!row) throw new NotFound({ message: `invitation ${invitationId} not found` });
  return row.organizationId;
}

/**
 * The call passes when the actor holds the permission on the organization or on a space she reaches (only the token's
 * space when it has one); otherwise it is refused like any other, naming the roles that hold it.
 */
async function checkInAnySpace(
  access: Access,
  translator: Translator,
  session: OperationSession,
  organizationId: string,
  resource: AccessResource,
  permission: string,
): Promise<void> {
  const reached = onlyIn(
    await access.accessibleSpaceIds(session.actor, organizationId),
    session.onlySpaceId,
  );
  const places: AccessResource[] = [
    ...(session.onlySpaceId ? [] : [resource]),
    ...[...reached].map((id): AccessResource => ({ type: "space", id })),
  ];
  for (const place of places) {
    if (await access.can(session.actor, permission, place)) return;
  }
  throw refusal(access, translator, permission, session.locale);
}

/** Session, organization, resource, permission: the checks every door runs before an operation (ADR 0005). */
async function checkCall(
  db: Database,
  access: Access,
  translator: Translator,
  { entry, session }: Invocation,
  rawInput: unknown,
): Promise<CheckedCall> {
  const { operation } = entry;
  const across = OPERATIONS_ACROSS_ORGANIZATIONS.has(operation.id);
  const creating = OPERATIONS_CREATING_ORGANIZATION.has(operation.id);
  const onInvitation = OPERATIONS_ON_INVITATION.has(operation.id);
  if (
    session.organizationId === null &&
    !OPERATIONS_WITHOUT_ORGANIZATION.has(operation.id) &&
    !across &&
    !creating &&
    !onInvitation
  ) {
    throw new Forbidden({ key: "kit.error.noOrganization", message: "No active organization" });
  }
  const input = await parseOperationInput(operation, rawInput);
  if (creating) {
    // Belonging to any organization, the active one or not, closes the way: she picks among hers instead.
    const [existing] = await db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.userId, personOf(session)))
      .limit(1);
    if (existing) {
      throw new Forbidden({
        key: "kit.error.alreadyInOrganization",
        message: "The person already belongs to an organization",
      });
    }
    const { actor, locale, timeZone, sessionId } = session;
    return {
      scope: {
        actor,
        organizationId: randomUUID(),
        spaceId: null,
        projectId: null,
        locale,
        timeZone,
        sessionId: sessionId ?? null,
      },
      input,
    };
  }
  if (onInvitation) {
    const organizationId = await invitedOrganization(db, session, input);
    const { actor, locale, timeZone, sessionId } = session;
    return {
      scope: {
        actor,
        organizationId,
        spaceId: null,
        projectId: null,
        locale,
        timeZone,
        sessionId: sessionId ?? null,
      },
      input,
    };
  }
  if (across) {
    const organizationId = await pickedOrganization(db, session, input);
    const { actor, locale, timeZone, sessionId } = session;
    return {
      scope: {
        actor,
        organizationId,
        spaceId: null,
        projectId: null,
        locale,
        timeZone,
        sessionId: sessionId ?? null,
      },
      input,
    };
  }
  // No organization yet: an empty id, which no row has, so nothing outside the caller's own rows is reached.
  const organizationId = session.organizationId ?? "";
  const resource = resourceOf(input, organizationId);
  const at = await locateFor(access, session, organizationId, resource);
  const own = operation.permission === OWN_PERMISSION;
  if (OPERATIONS_IN_ANY_SPACE.has(operation.id)) {
    await checkInAnySpace(
      access,
      translator,
      session,
      organizationId,
      resource,
      operation.permission,
    );
    const { actor, locale, timeZone } = session;
    return {
      scope: {
        actor,
        organizationId,
        spaceId: null,
        projectId: null,
        locale,
        timeZone,
        onlySpaceId: session.onlySpaceId ?? null,
      },
      input,
    };
  }
  // A call about a project or a space stays in the token's space, the person's own operations included: they take no
  // permission check, but a project they name is still a place the token does not reach.
  const aboutAPlace = resource.type !== "organization";
  if (session.onlySpaceId && (!own || aboutAPlace) && at.spaceId !== session.onlySpaceId) {
    throw new Forbidden({
      key: "kit.error.outsideTokenSpace",
      message: `Token limited to space ${session.onlySpaceId}`,
    });
  }
  if (!own && !(await access.can(session.actor, operation.permission, resource))) {
    throw refusal(access, translator, operation.permission, session.locale);
  }
  const { actor, locale, timeZone } = session;
  const scope = {
    actor,
    organizationId,
    spaceId: at.spaceId,
    projectId: at.projectId,
    locale,
    timeZone,
    onlySpaceId: session.onlySpaceId ?? null,
  };
  return { scope, input };
}

/**
 * An irreversible operation needs a person's confirmation in Koklo (ADR 0005): on the screen, the person is there; an
 * agent over MCP and the Koklo agent (whose conversation shows a confirmation card, KO-005) go through the
 * confirmation gate. Anyone else is refused.
 */
async function confirmationOf(
  gate: ConfirmationGate | undefined,
  { door, entry, session }: Invocation,
  checked: CheckedCall,
): Promise<ConfirmationClaim | undefined> {
  if (entry.operation.effect !== "irreversible" || door === "screen") return undefined;
  const { actor } = session;
  const koklo = isKokloAgent(door, session);
  const local = door === "mcp" && actor.kind === "agent" && actor.agentId !== KOKLO_AGENT_ID;
  if (!gate || !(koklo || local)) {
    throw new Forbidden({ key: "kit.error.confirmationRequired" });
  }
  return gate.claim({
    operationId: entry.operation.id,
    input: checked.input,
    scope: checked.scope,
    door,
    tokenId: local ? actor.agentId : null,
    conversationId: koklo ? (session.conversationId ?? null) : null,
  });
}

/** A call of Koklo's own agent, on its own door. */
function isKokloAgent(door: Door, { actor }: OperationSession): boolean {
  return door === "agent" && actor.kind === "agent" && actor.agentId === KOKLO_AGENT_ID;
}

/** The spaces a token restricted to one space still reaches: that one, if the person reaches it. */
function onlyIn(ids: ReadonlySet<string>, onlySpaceId: string | null | undefined) {
  if (!onlySpaceId) return ids;
  return new Set(ids.has(onlySpaceId) ? [onlySpaceId] : []);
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
  const { registry, access, translator, middlewares = [], confirmations } = options;
  const runtime: EventRuntime = { db: options.db, catalog: eventCatalogOf(registry.modules) };
  const invoker = {
    async invoke(
      door: Door,
      operationId: string,
      input: unknown,
      session: OperationSession | undefined,
      nested = false,
    ): Promise<unknown> {
      if (!session) throw new SignedOut(`No session for ${operationId}`);
      const entry = registry.get(operationId);
      if (!entry) throw new NotFound({ message: `Unknown operation ${operationId}` });
      // Koklo's own door never calls a proposal: that would be one model run inside another (ADR 0005 addendum, KO-208).
      if (
        door === "agent" &&
        (isProposalOperation(entry.operation) || isNestedAgentOperation(entry.operation))
      ) {
        throw new NotFound({ message: `Unknown operation ${operationId}` });
      }
      // A human gesture (KO-911) is refused to an agent whatever its person's role, before anything is read or counted.
      // Koklo's own agent keeps ADR 0005's rule instead: it acts in its person's conversation, and an irreversible call
      // waits for her card there.
      if (!isKokloAgent(door, session)) refuseHumanOnly(entry.operation, session.actor);
      const invocation: Invocation = { door, entry, session, ...(nested ? { nested } : {}) };
      return chain(middlewares, invocation, async () => {
        const checked = await checkCall(options.db, access, translator, invocation, input);
        // Koklo's own calls carry the conversation the server runs them in (KO-505): `koklo.suggest` reads its project.
        const scope: CallScope = {
          ...checked.scope,
          conversationId: isKokloAgent(door, session) ? (session.conversationId ?? null) : null,
        };
        const claim = await confirmationOf(confirmations, invocation, checked);
        let spaces: Promise<ReadonlySet<string>> | undefined;
        // The git sync is asked once the operation has committed, never inside its transaction.
        const syncs = new Set<string>();
        // The emails of a write operation, queued once it has committed.
        const mails: MailJobData[] = [];
        // What a platform operation does once it committed (a job for the worker).
        const later: (() => Promise<unknown>)[] = [];
        const resource: AccessResource = scope.projectId
          ? { type: "project", id: scope.projectId }
          : { type: "organization", id: scope.organizationId };
        const ports = {
          translator,
          can: (permission: string) => access.can(scope.actor, permission, resource),
          spaces: () => {
            spaces ??= access
              .accessibleSpaceIds(scope.actor, scope.organizationId)
              .then((ids) => onlyIn(ids, session.onlySpaceId));
            return spaces;
          },
          // Same actor, same door, same checks. The called operation runs in its own transaction for now.
          call: <T>(id: string, next: unknown) =>
            invoker.invoke(door, id, next, session, true) as Promise<T>,
          ...(entry.platform
            ? {}
            : {
                entityKinds: new Set(
                  registry.modules
                    .find((module) => module.id === entry.ownerId)
                    ?.entities?.map((entity) => entity.kind),
                ),
              }),
          ...(options.specWrites
            ? {
                specWrites: {
                  codecs: options.specWrites.codecs,
                  requestSync: async (projectId: string) => {
                    syncs.add(projectId);
                  },
                },
              }
            : {}),
          afterCommit: (work: () => Promise<unknown>) => void later.push(work),
          ...checksPort(options, scope.projectId, (work) => later.push(work)),
          peopleOf: (executor: Executor) => peopleOf(executor, scope, access, resource),
          // An operation that lets Koklo write (KO-702) gets the agent too, except on Koklo's own door: the conversation
          // is a model run already, so it gets the agent that refuses to nest one (`kit.error.agentNested`).
          ...(entry.operation.asksKoklo && door === "agent"
            ? { agent: NESTED_AGENT }
            : options.agent && (isProposalOperation(entry.operation) || entry.operation.asksKoklo)
              ? { agent: options.agent(scope) }
              : {}),
          // An address nobody owns yet is written to in the language of the person who asked. A write operation's emails
          // wait for its commit: the worker must find the rows they speak of (an invitation), and a rolled-back
          // operation sends nothing.
          ...(options.mail
            ? {
                mail: kitMailOf(
                  entry.operation.effect === "read"
                    ? options.mail
                    : { enqueue: async (job) => void mails.push(job) },
                  { locale: scope.locale, timeZone: scope.timeZone },
                ),
              }
            : {}),
        };
        const run = performOperation(runtime, {
          operation: entry.operation,
          input,
          door,
          contextFor: (executor) =>
            operationContext(
              operationId,
              scope,
              {
                ...ports,
                inWriteTransaction: entry.operation.effect !== "read" && executor !== options.db,
              },
              executor,
              entry.platform,
            ),
        }).then(async (output) => {
          // Committed: the emails the operation asked for can go. The rows exist now, so a queue that is down must not
          // report a failure (the person would try again and invite twice): log it, and the person can resend.
          for (const job of mails) {
            await Promise.resolve(options.mail?.enqueue(job)).catch((error: unknown) => {
              logger.warn(
                {
                  operationId,
                  template: job.content.template,
                  error: error instanceof Error ? error.message : String(error),
                },
                "An email could not be queued after a save",
              );
            });
          }
          for (const work of later) {
            await work().catch((error: unknown) => {
              logger.warn(
                { operationId, error: error instanceof Error ? error.message : String(error) },
                "Work after a save could not be queued",
              );
            });
          }
          // Committed: now ask for the sync. The save is done, so a queue that is down must not undo or fail it; the
          // project stays marked pending in the database and the next sync picks it up.
          for (const projectId of syncs) {
            await Promise.resolve(options.specWrites?.requestSync(projectId)).catch(
              (error: unknown) => {
                logger.warn(
                  { projectId, error: error instanceof Error ? error.message : String(error) },
                  "The git sync could not be requested after a save",
                );
              },
            );
          }
          return output;
        });
        if (!claim) return run;
        return run.then(
          async (output) => {
            await claim.settle("done");
            return output;
          },
          async (error: unknown) => {
            await claim.settle("failed");
            throw error;
          },
        );
      });
    },
  };
  return invoker satisfies OperationInvoker;
}
