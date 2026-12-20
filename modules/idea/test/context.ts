import {
  Conflict,
  createFormatter,
  createTranslator,
  type KitSpecChange,
  kitMessages,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { ideaMessages } from "../koklo.module.ts";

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
  };
  return {
    actor: { kind: "person", userId: "lea" },
    can: () => Promise.resolve(true),
    organizationId: "lune",
    spaceId: null,
    projectId: PROJECT,
    locale,
    timeZone: "Africa/Lome",
    t: createTranslator([kitMessages, ideaMessages]).forLocale(locale),
    format: createFormatter(locale, "Africa/Lome"),
    db,
    call: notWired,
    emit: notWired,
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: { list: () => Promise.resolve([]), write: notWired },
    mail: { send: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

type Stored = { version: number; data: Record<string, unknown> };

/**
 * A context whose spec is kept in memory, with the versions and the refusals `writeEntity` gives (the real adapter is
 * tested over Postgres in `apps/api`): the writes it received are in `writes`.
 */
export function contextWithSpec(initial: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Stored>(
    Object.entries(initial).map(([key, data]) => [key, { version: 1, data }]),
  );
  const writes: KitSpecChange[] = [];
  const base = context("fr-FR");
  const ctx: OperationContext = {
    ...base,
    spec: {
      list: () =>
        Promise.resolve(
          [...store].map(([key, { version, data }]) => ({ key, version, data })).sort(byKey),
        ),
      write: (change) => {
        writes.push(change);
        const key = change.op === "create" ? String(change.data.id) : change.key;
        const current = store.get(key);
        if (change.op === "create" && current) {
          return Promise.reject(new Conflict({ key: "kit.error.alreadyExists" }));
        }
        if (change.op === "update") {
          if (!current) return Promise.reject(new NotFound());
          if (current.version !== change.baseVersion) {
            return Promise.reject(
              new Conflict({
                key: "kit.error.editedMeanwhile",
                params: { version: current.version },
              }),
            );
          }
        }
        const version = (current?.version ?? 0) + 1;
        store.set(key, { version, data: { ...change.data } });
        return Promise.resolve({ key, version });
      },
    },
  };
  return { ctx, writes, store };
}

const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);
