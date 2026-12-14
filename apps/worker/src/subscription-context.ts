import { createKitDatabase, type Executor } from "@koklo/db";
import {
  createTranslator,
  type EmittedEvent,
  FALLBACK_LOCALE,
  FALLBACK_TIME_ZONE,
  type KitLogger,
  kitMessages,
  type OperationContext,
} from "@koklo/kit";

const translator = createTranslator([kitMessages]);

function unavailable(port: string) {
  return () => Promise.reject(new Error(`ctx.${port} is not available to subscribers yet.`));
}

/** Technical log of the worker: one JSON line per message, in English. */
export const jsonLogger: KitLogger = {
  debug: (msg, data) => console.debug(JSON.stringify({ level: "debug", msg, ...data })),
  info: (msg, data) => console.log(JSON.stringify({ level: "info", msg, ...data })),
  warn: (msg, data) => console.warn(JSON.stringify({ level: "warn", msg, ...data })),
  error: (msg, data) => console.error(JSON.stringify({ level: "error", msg, ...data })),
};

/**
 * A subscriber's context: the platform (`system`) acting in the event's organization, space and project. Its
 * `ctx.db` reaches every space of the event's organization (KO-008). The ports a subscriber cannot use yet arrive with
 * their tickets: `ctx.call` (KO-003), files, vault and email. `emit` is replaced by `@koklo/events`.
 */
export function subscriptionContext(db: Executor, event: EmittedEvent): OperationContext {
  const kitDb = createKitDatabase(db, {
    organizationId: event.organizationId,
    spaceId: event.spaceId,
    spaces: "organization",
  });
  return {
    actor: { kind: "system" },
    organizationId: event.organizationId,
    spaceId: event.spaceId,
    projectId: event.projectId,
    // No person acts: the fallbacks. Using the organization's defaults (KO-022) needs an async context; a follow-up.
    locale: FALLBACK_LOCALE,
    timeZone: FALLBACK_TIME_ZONE,
    t: translator.forLocale(FALLBACK_LOCALE),
    db: kitDb,
    call: unavailable("call"),
    emit: unavailable("emit"),
    jobs: { enqueue: unavailable("jobs.enqueue") },
    storage: {
      put: unavailable("storage"),
      get: unavailable("storage"),
      delete: unavailable("storage"),
      signedUrl: unavailable("storage"),
    },
    vault: {
      read: unavailable("vault"),
      write: unavailable("vault"),
      delete: unavailable("vault"),
    },
    mail: { send: unavailable("mail") },
    log: jsonLogger,
  };
}
