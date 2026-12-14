import { createKitDatabase, type Executor, loadPreferences } from "@koklo/db";
import {
  createFormatter,
  createTranslator,
  type EmittedEvent,
  type KitLogger,
  kitMessages,
  type OperationContext,
  type ResolvedPreferences,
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
 * The language and time zone a subscriber renders in (KO-023): those of the person whose action emitted the event,
 * then her organization's defaults, then `en` and `UTC`. An event the platform emitted by itself has no person: the
 * organization's defaults.
 */
export function subscriberPreferences(
  db: Executor,
  event: EmittedEvent,
): Promise<ResolvedPreferences> {
  const userId = event.actor.kind === "system" ? null : event.actor.userId;
  return loadPreferences(db, { userId, organizationId: event.organizationId });
}

/**
 * A subscriber's context: the platform (`system`) acting in the event's organization, space and project. Its
 * `ctx.db` reaches every space of the event's organization (KO-008); `ctx.locale`, `ctx.timeZone`, `ctx.t` and
 * `ctx.format` follow `subscriberPreferences`. The ports a subscriber cannot use yet arrive with their tickets:
 * `ctx.call` (KO-003), files, vault and email. `emit` is replaced by `@koklo/events`.
 */
export function subscriptionContext(
  db: Executor,
  event: EmittedEvent,
  { locale, timeZone }: ResolvedPreferences,
): OperationContext {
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
    locale,
    timeZone,
    t: translator.forLocale(locale),
    format: createFormatter(locale, timeZone),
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

/** `contextFor` of the subscription worker: reads the preferences, then builds the context. */
export async function loadSubscriptionContext(
  db: Executor,
  event: EmittedEvent,
): Promise<OperationContext> {
  return subscriptionContext(db, event, await subscriberPreferences(db, event));
}
