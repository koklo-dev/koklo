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
    t: createTranslator([kitMessages, ideaMessages]).forLocale(locale),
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

type Stored = { kind: string; key: string; version: number; data: Record<string, unknown> };

/**
 * A context whose spec is kept in memory, with the versions and the refusals `writeEntity` gives (the real adapter is
 * tested over Postgres in `apps/api`): the writes it received are in `writes`. `initial` holds idea pages by key,
 * `versions` the frozen versions of the idea; `can` answers the permission checks (everything is allowed by default).
 */
export function contextWithSpec(
  initial: Record<string, Record<string, unknown>> = {},
  options: {
    versions?: Record<string, unknown>[];
    can?: (permission: string) => boolean;
    emit?: OperationContext["emit"];
  } = {},
) {
  const store = new Map<string, Stored>();
  const put = (kind: string, key: string, version: number, data: Record<string, unknown>) =>
    store.set(`${kind}/${key}`, { kind, key, version, data });
  for (const [key, data] of Object.entries(initial)) put("idea-page", key, 1, data);
  for (const data of options.versions ?? []) put("idea-version", String(data.number), 1, data);
  const writes: KitSpecChange[] = [];
  const base = context("fr-FR");
  const ctx: OperationContext = {
    ...base,
    can: (permission) => Promise.resolve(options.can ? options.can(permission) : true),
    emit: options.emit ?? base.emit,
    spec: {
      ...base.spec,
      list: (kind) =>
        Promise.resolve(
          [...store.values()]
            .filter((item) => item.kind === kind)
            .map(({ key, version, data }) => ({ key, version, data }))
            .sort(byKey),
        ),
      write: (change) => {
        writes.push(change);
        if (change.op === "delete") return Promise.reject(new Error("not wired in this test"));
        const key =
          change.op === "create" ? String(change.data.id ?? change.data.number) : change.key;
        const kind = change.kind;
        const current = store.get(`${kind}/${key}`);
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
        put(kind, key, version, { ...change.data });
        return Promise.resolve({ key, version });
      },
    },
  };
  return { ctx, writes, store };
}

const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);
