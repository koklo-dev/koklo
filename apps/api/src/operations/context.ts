import type { Executor } from "@koklo/db";
import type {
  Actor,
  KitCall,
  KitDatabase,
  KitLogger,
  OperationContext,
  Translator,
} from "@koklo/kit";

/** Where and for whom an operation runs, once the pre-call checks have passed. */
export interface CallScope {
  readonly actor: Actor;
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
  readonly locale: string;
}

/**
 * Placeholder for `ctx.db` until module tables land (KO-008), which replaces this function with the scoped query API
 * (filtered by organization and accessible spaces). Kept in one place so that swap touches nothing else.
 */
export function kitDatabaseOf(_executor: Executor, _scope: CallScope): KitDatabase {
  const db: KitDatabase = { transaction: (work) => work(db), unscoped: () => db };
  return db;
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

export interface ContextPorts {
  readonly translator: Translator;
  /** `ctx.call`: another operation, through the same pipeline, with the same actor and door. */
  readonly call: KitCall;
}

/** The operation's context on an executor; `emit` is replaced by the event runtime (KO-007). */
export function operationContext(
  operationId: string,
  scope: CallScope,
  ports: ContextPorts,
  executor: Executor,
): OperationContext {
  return {
    ...scope,
    t: ports.translator.forLocale(scope.locale),
    db: kitDatabaseOf(executor, scope),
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
