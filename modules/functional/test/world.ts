import {
  Conflict,
  createFormatter,
  createTranslator,
  type KitSpecChange,
  type KitSpecVersion,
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

/** Each change request a distinct instant, a minute apart, so the order of what was written reads back. */
let clock = Date.parse("2027-02-08T10:00:00Z");
const tick = () => {
  clock += 60_000;
  return new Date(clock);
};
type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

/** A version of the spec context, which a test may change in place. */
export type SpecVersion = Mutable<KitSpecVersion>;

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
    versions?: Mutable<KitSpecVersion>[];
    published?: number | null;
    /** Who calls: Awa of the agency by default. */
    actor?: string;
    /** The display names `ctx.people.names` knows. */
    names?: Record<string, string>;
    /** The organization's name `ctx.people.organizationName` gives. */
    agency?: string;
    /** The rows of the client's tables, shared with another world (the team and the client on one project). */
    tables?: { validations: Row[]; changes: Row[] };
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

  /** The rows of the module's own tables: the proposal runs (`rows`), the client's validations; newest last. */
  const rows: Row[] = [];
  const validations: Row[] = options.tables?.validations ?? [];
  const changes: Row[] = options.tables?.changes ?? [];
  const tableRows = (table: unknown) => {
    const name = (table as { name?: string }).name;
    return name === "functional_validations"
      ? validations
      : name === "functional_change_requests"
        ? changes
        : rows;
  };
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([column, value]) => row[column] === value);
  const db = {
    select: async (table: unknown, query: { where?: Row } = {}) =>
      tableRows(table)
        .filter((row) => matches(row, query.where))
        .reverse(),
    get: async (table: unknown, id: string) =>
      tableRows(table).find((row) => row.id === id) ?? null,
    insert: async (table: unknown, values: Row) => {
      const into = tableRows(table);
      const row = {
        // The change requests are answered by their uuid.
        id:
          into === changes
            ? `00000000-0000-4000-8000-${String(into.length + 1).padStart(12, "0")}`
            : `${into === rows ? "run" : "validation"}-${into.length + 1}`,
        createdAt: into === changes ? tick() : new Date("2027-02-08T10:00:00Z"),
        ...values,
      };
      into.push(row);
      return row;
    },
    update: async (table: unknown, where: Row, values: Row) => {
      const found = tableRows(table).filter((row) => matches(row, where));
      for (const row of found) Object.assign(row, values);
      return found;
    },
    delete: notWired,
    transaction: (work: (tx: unknown) => unknown) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  } as unknown as OperationContext["db"];
  /** What `ctx.people.notify` was asked. */
  const notices: unknown[] = [];
  const names = new Map(Object.entries(options.names ?? {}));
  const ctx: OperationContext = {
    actor: { kind: "person", userId: options.actor ?? "awa" },
    can: (permission) => Promise.resolve(permissions.has(permission)),
    organizationId: "lune",
    spaceId: "space-lune",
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
    people: {
      names: async (ids) =>
        new Map(ids.flatMap((id) => (names.has(id) ? [[id, names.get(id) as string]] : []))),
      organizationName: async () => options.agency ?? "Atelier Lumière",
      notify: async (notice) => {
        notices.push(notice);
        return 1;
      },
    },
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

  return {
    ctx,
    run,
    host,
    store,
    writes,
    calls,
    failing,
    rows,
    validations,
    changes,
    notices,
    versions,
  };
}
