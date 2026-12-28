import {
  Conflict,
  createFormatter,
  createTranslator,
  type KitSpecChange,
  kitMessages,
  NotFound,
  type OperationContext,
  runOperation,
} from "@koklo/kit";
import type { ModuleHost } from "@koklo/shell";
import { functional, functionalMessages } from "../koklo.module.ts";

export const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const notWired = () => Promise.reject(new Error("not wired in this test"));
const noop = () => undefined;

type Row = Record<string, unknown>;

type Stored = {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor: string | null;
  deleted: boolean;
};

/**
 * The module's real operations over a spec kept in memory, with the refusals `writeEntity` gives (the real adapter is
 * tested over Postgres in `apps/api`), and a host for the screens that runs them.
 */
export function world(
  options: {
    permissions?: readonly string[];
    versions?: {
      number: string;
      current: boolean;
      signed: boolean;
      deliverables?: Record<string, "frozen" | "dismissed">;
    }[];
    published?: number | null;
  } = {},
) {
  const permissions = new Set(
    options.permissions ?? ["functional.read", "functional.write", "team.members"],
  );
  const versions = options.versions ?? [
    { number: "0.1.0", current: true, signed: false },
    { number: "0.2.0", current: false, signed: false },
  ];
  const store = new Map<string, Stored>();
  const writes: KitSpecChange[] = [];
  const calls: [string, Record<string, unknown>][] = [];
  /** Operations that fail until removed. */
  const failing = new Set<string>();

  const write = async (change: KitSpecChange) => {
    writes.push(change);
    const key = change.op === "create" ? String(change.data.id) : change.key;
    const at = `${change.kind}/${key}`;
    const current = store.get(at);
    const alive = current !== undefined && !current.deleted;
    if (change.op === "create" && alive) throw new Conflict({ key: "kit.error.alreadyExists" });
    if (change.op !== "create") {
      if (!alive) throw new NotFound();
      if (current.version !== change.baseVersion) {
        throw new Conflict({
          key: "kit.error.editedMeanwhile",
          params: { version: current.version },
        });
      }
    }
    const version = (current?.version ?? 0) + 1;
    const planned =
      change.op !== "delete" && change.plannedFor !== undefined
        ? change.plannedFor
        : change.op === "create"
          ? (versions.find((item) => item.current)?.number ?? null)
          : (current?.plannedFor ?? null);
    store.set(at, {
      kind: change.kind,
      key,
      version,
      data: change.op === "delete" ? (current?.data ?? {}) : { ...change.data },
      plannedFor: planned,
      deleted: change.op === "delete",
    });
    return { key, version };
  };

  /** The rows of the module's own table (the proposal runs), newest last. */
  const rows: Row[] = [];
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([column, value]) => row[column] === value);
  const db = {
    select: async (_table: unknown, query: { where?: Row } = {}) =>
      rows.filter((row) => matches(row, query.where)).reverse(),
    get: async (_table: unknown, id: string) => rows.find((row) => row.id === id) ?? null,
    insert: async (_table: unknown, values: Row) => {
      const row = { id: `run-${rows.length + 1}`, ...values };
      rows.push(row);
      return row;
    },
    update: async (_table: unknown, where: Row, values: Row) => {
      const found = rows.filter((row) => matches(row, where));
      for (const row of found) Object.assign(row, values);
      return found;
    },
    delete: notWired,
    transaction: (work: (tx: unknown) => unknown) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  } as unknown as OperationContext["db"];
  const ctx: OperationContext = {
    actor: { kind: "person", userId: "awa" },
    can: (permission) => Promise.resolve(permissions.has(permission)),
    organizationId: "lune",
    spaceId: null,
    projectId: PROJECT,
    locale: "fr-FR",
    timeZone: "Africa/Lome",
    t: createTranslator([kitMessages, functionalMessages]).forLocale("fr-FR"),
    format: createFormatter("fr-FR", "Africa/Lome"),
    db,
    call: notWired,
    emit: notWired,
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: {
      list: async (kind) =>
        [...store.values()]
          .filter((item) => item.kind === kind && !item.deleted)
          .sort((a, b) => a.key.localeCompare(b.key))
          .map(({ key, version, data, plannedFor }) => ({ key, version, data, plannedFor })),
      keys: async (kind) =>
        [...store.values()].filter((item) => item.kind === kind).map((item) => item.key),
      versions: async () => versions,
      write,
    },
    mail: { send: notWired },
    people: { names: notWired, organizationName: notWired, notify: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };

  // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
  const run = async <Out = any>(id: string, input: Record<string, unknown> = {}): Promise<Out> => {
    const operation = functional.operations.find((item) => item.id === `functional.${id}`);
    if (!operation) throw new Error(`no operation ${id}`);
    return runOperation(operation, { projectId: PROJECT, ...input } as never, ctx) as Promise<Out>;
  };

  const host = {
    projectId: PROJECT,
    call: (async (id: string, input: Record<string, unknown>) => {
      calls.push([id, input]);
      if (failing.has(id)) throw new Error("down");
      if (id === "idea.get") {
        const published = options.published === undefined ? 1 : options.published;
        return {
          published: published === null ? null : { version: published },
          pages: [{ contentMd: Array(200).fill("mot").join(" ") }],
        };
      }
      // The API implements `functional.propose` (it queues a run); here it only answers.
      if (id === "functional.propose") return { runId: "run-1", status: "queued" };
      return run(id.replace("functional.", ""), input);
    }) as ModuleHost["call"],
    can: (permission: string) => permissions.has(permission),
    errorOf: (error: unknown) => {
      const key = (error as { messageKey?: string }).messageKey;
      return key ? { key, params: {} } : undefined;
    },
    proposalErrorText: (error: unknown) => (error as { said?: string }).said,
    showConversation: (id: string) => calls.push(["showConversation", { id }]),
  } as unknown as ModuleHost;

  return { ctx, run, host, store, writes, calls, failing, rows };
}
