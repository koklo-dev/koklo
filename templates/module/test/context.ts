import { createFormatter, createTranslator, kitMessages, type OperationContext } from "@koklo/kit";
import { moduleTemplateMessages } from "../koklo.module.ts";

export const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const notWired = () => Promise.reject(new Error("not wired in this test"));
const noop = () => undefined;

/** An operation context with nothing behind it but the catalogs: enough for operations that only read their input. */
export function context(locale: string): OperationContext {
  const db: OperationContext["db"] = {
    select: notWired,
    get: notWired,
    insert: notWired,
    update: notWired,
    delete: notWired,
    transaction: (work) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  };
  return {
    actor: { kind: "person", userId: "lea" },
    can: () => Promise.resolve(true),
    organizationId: "lune",
    spaceId: null,
    projectId: PROJECT,
    locale,
    timeZone: "Africa/Lome",
    t: createTranslator([kitMessages, moduleTemplateMessages]).forLocale(locale),
    format: createFormatter(locale, "Africa/Lome"),
    db,
    call: notWired,
    emit: notWired,
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: {
      list: () => Promise.resolve([]),
      keys: () => Promise.resolve([]),
      versions: () => Promise.resolve([]),
      evolutions: () => Promise.resolve([]),
      snapshot: () => Promise.resolve([]),
      file: () => Promise.resolve(null),
      lock: () => Promise.resolve(),
      write: notWired,
    },
    mail: { send: notWired },
    people: { names: notWired, organizationName: notWired, notify: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };
}
