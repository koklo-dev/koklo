import { createKitDatabase, type Executor } from "@koklo/db";
import {
  type Actor,
  createFormatter,
  type KitAgent,
  type KitCall,
  type KitChecks,
  type KitMail,
  type KitPeople,
  type OperationContext,
  SPEC_BUSY,
  specLockName,
  type Translator,
  waitForLock,
  withAgent,
} from "@koklo/kit";
import {
  readEntityKeys,
  readSpec,
  readSpecEvolutions,
  readSpecFile,
  readSpecSnapshot,
  readSpecVersions,
  type SpecWrites,
  writeSpec,
} from "@koklo/sync";
import { kitLoggerOf, logger } from "../logger.ts";

/** Where and for whom an operation runs, once the pre-call checks have passed. */
export interface CallScope {
  readonly actor: Actor;
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
  readonly locale: string;
  readonly timeZone: string;
  /** The browser session the call comes from, only for the calls that are about it (`team.setActiveOrganization`). */
  readonly sessionId?: string | null;
  /** The only space an agent token reaches, when it is limited to one (KO-004); null otherwise. */
  readonly onlySpaceId?: string | null;
  /**
   * The Koklo conversation a call of the Koklo agent is made in, as the server started it (never what the model wrote);
   * null on the other doors.
   */
  readonly conversationId?: string | null;
}

const unavailable = (what: string, ticket: string) => () =>
  Promise.reject(new Error(`${what} is not available to operations yet (${ticket}).`));

/**
 * The context of the platform's own operations (agent tokens, confirmations, KO-004): the module context plus the
 * executor, since they read and write core tables that `ctx.db` does not reach. Never given to a module's operation.
 */
export interface PlatformOperationContext extends OperationContext {
  readonly executor: Executor;
  readonly sessionId?: string | null;
  readonly onlySpaceId?: string | null;
  readonly conversationId?: string | null;
  /** The spaces the call reaches: the person's, and only the one of a token limited to a space. */
  readonly spaces?: () => Promise<ReadonlySet<string>>;
  /** Work to do once a write's transaction has committed (a job for the worker, which must find the rows). */
  readonly afterCommit?: (work: () => Promise<unknown>) => void;
}

/** The executor of a platform operation's context; throws for a module's context, which has none. */
export function executorOf(ctx: OperationContext): Executor {
  const { executor } = ctx as Partial<PlatformOperationContext>;
  if (!executor) throw new Error("Only the platform's own operations reach the core tables.");
  return executor;
}

/** The spaces a platform operation's call reaches (the person's, cut down to the token's space when it has one). */
export function spacesOf(ctx: OperationContext): Promise<ReadonlySet<string>> {
  const { spaces } = ctx as Partial<PlatformOperationContext>;
  if (!spaces) throw new Error("Only the platform's own operations know the spaces of the call.");
  return spaces();
}

/** Runs `work` once the write operation in progress has committed. */
export function afterCommit(ctx: OperationContext, work: () => Promise<unknown>): void {
  const after = (ctx as Partial<PlatformOperationContext>).afterCommit;
  if (!after) throw new Error("Only the platform's own operations queue work after a commit.");
  after(work);
}

/** The browser session a call comes from; null over MCP, or for an agent that is not in one. */
export function sessionIdOf(ctx: OperationContext): string | null {
  return (ctx as Partial<PlatformOperationContext>).sessionId ?? null;
}

/** The only space the call's token reaches, or null when it is not limited to one. */
export function onlySpaceIdOf(ctx: OperationContext): string | null {
  return (ctx as Partial<PlatformOperationContext>).onlySpaceId ?? null;
}

/** The Koklo conversation a call of the Koklo agent is made in; null on the screen, over MCP and anywhere else. */
export function conversationIdOf(ctx: OperationContext): string | null {
  return (ctx as Partial<PlatformOperationContext>).conversationId ?? null;
}

export interface ContextPorts {
  readonly translator: Translator;
  /** `ctx.call`: another operation, through the same pipeline, with the same actor and door. */
  readonly call: KitCall;
  /** `ctx.can`: whether the actor holds a permission on what the call is about. */
  readonly can: (permission: string) => Promise<boolean>;
  /**
   * True only for the context of a write operation's own transaction: `ctx.spec.write` refuses to run anywhere else (a
   * read, or the work done before the transaction opens, must not change the spec).
   */
  readonly inWriteTransaction?: boolean;
  /** The spaces the person can access in the organization, loaded once per call for `ctx.db`. */
  readonly spaces: () => Promise<ReadonlySet<string>>;
  /** `ctx.mail`: queues the email for the worker (KO-108). */
  readonly mail?: KitMail;
  /** `ctx.people`, for the executor the operation runs on (KO-307); left out, the module cannot reach people. */
  readonly peopleOf?: (executor: Executor) => KitPeople;
  /**
   * The spec kinds the operation's module declares in `entities`: `ctx.spec.list` reads no other. Left out, every kind
   * is readable (the platform's own operations).
   */
  readonly entityKinds?: ReadonlySet<string>;
  /** What `ctx.spec.write` goes through (`writeEntity`, ADR 0001); left out, a write is refused. */
  readonly specWrites?: SpecWrites;
  /**
   * Koklo's agent, given to a module's `<module>.propose` and to no other operation (ADR 0011): it is not part of
   * `OperationContext`, `defineProposal` is the only code that reads it.
   */
  readonly agent?: KitAgent;
  /** `afterCommit` of a platform operation. */
  readonly afterCommit?: (work: () => Promise<unknown>) => void;
  /** `ctx.checks`: check runs on the project's commits, queued once the write committed (KO-1011). */
  readonly checks?: KitChecks;
}

/** The operation's context on an executor; `emit` is replaced by the event runtime (KO-007). */
export function operationContext(
  operationId: string,
  scope: CallScope,
  ports: ContextPorts,
  executor: Executor,
  platform = false,
): OperationContext {
  const assertDeclared = (kind: string) => {
    if (ports.entityKinds && !ports.entityKinds.has(kind)) {
      throw new Error(`The spec kind "${kind}" is not declared in the module's entities.`);
    }
  };
  // Scoped to the organization and the spaces the person can access (KO-008).
  const db = createKitDatabase(executor, {
    organizationId: scope.organizationId,
    spaceId: scope.spaceId,
    spaces: ports.spaces,
  });
  const context: OperationContext = {
    ...(platform
      ? {
          executor,
          spaces: ports.spaces,
          ...(ports.afterCommit ? { afterCommit: ports.afterCommit } : {}),
        }
      : {}),
    ...scope,
    can: ports.can,
    t: ports.translator.forLocale(scope.locale),
    format: createFormatter(scope.locale, scope.timeZone),
    db,
    call: ports.call,
    emit: unavailable("ctx.emit outside the event runtime", "KO-007"),
    jobs: { enqueue: unavailable("ctx.jobs", "module jobs") },
    storage: {
      put: unavailable("ctx.storage", "file storage"),
      get: unavailable("ctx.storage", "file storage"),
      delete: unavailable("ctx.storage", "file storage"),
      signedUrl: unavailable("ctx.storage", "file storage"),
    },
    vault: {
      read: unavailable("ctx.vault", "connectors"),
      write: unavailable("ctx.vault", "connectors"),
      delete: unavailable("ctx.vault", "connectors"),
    },
    spec: {
      async list(kind) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(kind);
        return readSpec(executor, scope.projectId, kind);
      },
      async keys(kind) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(kind);
        return readEntityKeys(executor, scope.projectId, kind);
      },
      async evolutions(kind) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(kind);
        return readSpecEvolutions(executor, scope.projectId, kind);
      },
      async snapshot(kind, version) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(kind);
        return readSpecSnapshot(executor, scope.projectId, kind, version);
      },
      async file(kind, key) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(kind);
        if (!ports.specWrites) throw new Error("ctx.spec.file is not available here.");
        return readSpecFile(executor, ports.specWrites.codecs, scope.projectId, kind, key);
      },
      async lock(busy = SPEC_BUSY) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        await waitForLock(db, specLockName(scope.projectId), busy);
      },
      async versions() {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        return readSpecVersions(
          executor,
          scope.projectId,
          scope.actor.kind === "system" ? null : scope.actor.userId,
        );
      },
      async write(change) {
        if (scope.projectId === null) throw new Error("ctx.spec needs a call about a project.");
        assertDeclared(change.kind);
        if (!ports.specWrites) throw new Error("ctx.spec.write is not available here.");
        if (!ports.inWriteTransaction) {
          throw new Error(
            "ctx.spec.write only runs in a write operation, inside the operation's transaction.",
          );
        }
        return writeSpec(executor, ports.specWrites, scope, scope.projectId, change);
      },
    },
    mail: ports.mail ?? { send: unavailable("ctx.mail", "email sending") },
    people: ports.peopleOf?.(executor) ?? {
      names: unavailable("ctx.people", "people"),
      organizationName: unavailable("ctx.people", "people"),
      notify: unavailable("ctx.people", "people"),
    },
    // Technical log for operators, in English: structured, with the trace ids (KO-017).
    log: kitLoggerOf(logger.child({ operation: operationId })),
    ...(ports.checks ? { checks: ports.checks } : {}),
  };
  return ports.agent ? withAgent(context, ports.agent) : context;
}
