import { createKitDatabase, type Executor } from "@koklo/db";
import {
  type Actor,
  createFormatter,
  type KitCall,
  type KitLogger,
  type OperationContext,
  type Translator,
} from "@koklo/kit";

/** Where and for whom an operation runs, once the pre-call checks have passed. */
export interface CallScope {
  readonly actor: Actor;
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
  readonly locale: string;
  readonly timeZone: string;
}

const unavailable = (what: string, ticket: string) => () =>
  Promise.reject(new Error(`${what} is not available to operations yet (${ticket}).`));

/** Technical log for operators, in English; structured logs and traces arrive with KO-017. */
function consoleLogger(operationId: string): KitLogger {
  const write =
    (level: "debug" | "info" | "warn" | "error") =>
    (message: string, data?: Readonly<Record<string, unknown>>) =>
      console[level](JSON.stringify({ level, operation: operationId, message, ...data }));
  return { debug: write("debug"), info: write("info"), warn: write("warn"), error: write("error") };
}

/**
 * The context of the platform's own operations (agent tokens, confirmations, KO-004): the module context plus the
 * executor, since they read and write core tables that `ctx.db` does not reach. Never given to a module's operation.
 */
export interface PlatformOperationContext extends OperationContext {
  readonly executor: Executor;
}

/** The executor of a platform operation's context; throws for a module's context, which has none. */
export function executorOf(ctx: OperationContext): Executor {
  const { executor } = ctx as Partial<PlatformOperationContext>;
  if (!executor) throw new Error("Only the platform's own operations reach the core tables.");
  return executor;
}

export interface ContextPorts {
  readonly translator: Translator;
  /** `ctx.call`: another operation, through the same pipeline, with the same actor and door. */
  readonly call: KitCall;
  /** The spaces the person can access in the organization, loaded once per call for `ctx.db`. */
  readonly spaces: () => Promise<ReadonlySet<string>>;
}

/** The operation's context on an executor; `emit` is replaced by the event runtime (KO-007). */
export function operationContext(
  operationId: string,
  scope: CallScope,
  ports: ContextPorts,
  executor: Executor,
  platform = false,
): OperationContext {
  return {
    ...(platform ? { executor } : {}),
    ...scope,
    t: ports.translator.forLocale(scope.locale),
    format: createFormatter(scope.locale, scope.timeZone),
    // Scoped to the organization and the spaces the person can access (KO-008).
    db: createKitDatabase(executor, {
      organizationId: scope.organizationId,
      spaceId: scope.spaceId,
      spaces: ports.spaces,
    }),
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
    mail: { send: unavailable("ctx.mail", "email sending") },
    log: consoleLogger(operationId),
  };
}
