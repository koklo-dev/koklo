import {
  createFormatter,
  createTranslator,
  type KitSpecChange,
  kitMessages,
  type OperationContext,
  runOperation,
} from "@koklo/kit";
import { technical, technicalMessages } from "../koklo.module.ts";

export const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const notWired = () => Promise.reject(new Error("not wired in this test"));
const noop = () => undefined;

interface Row {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor: string | null;
  deleted?: boolean;
}

/**
 * An operation context whose spec is in memory (what `ctx.spec` gives a module: elements, keys, versions, writes), v0.1.0
 * current, with the Kit's and the module's catalogs. `can` answers from `permissions`.
 */
export function world(permissions: readonly string[] = ["technical.read", "technical.write"]) {
  const rows: Row[] = [];
  const writes: KitSpecChange[] = [];
  /** The rows of `technical_runs` (KO-1308). */
  const runs: (Record<string, unknown> & { id: string; createdAt: Date })[] = [];
  const keyOf = (kind: string, value: Record<string, unknown>) =>
    kind === "technical.group"
      ? "groups"
      : kind === "technical.summary"
        ? "summary"
        : String(value.id);
  const matches = (row: Record<string, unknown>, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const db: OperationContext["db"] = {
    select: (async (_table: unknown, query: { where?: Record<string, unknown> } = {}) =>
      runs
        .filter((row) => matches(row, query.where))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) as never,
    get: notWired,
    insert: (async (_table: unknown, values: Record<string, unknown>) => {
      const row = { ...values, id: `run-${runs.length + 1}`, createdAt: new Date() };
      runs.push(row);
      return row;
    }) as never,
    update: (async (
      _table: unknown,
      where: Record<string, unknown>,
      changes: Record<string, unknown>,
    ) => {
      const hit = runs.filter((row) => matches(row, where));
      for (const row of hit) Object.assign(row, changes);
      return hit;
    }) as never,
    delete: notWired,
    transaction: (work) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  };
  const ctx: OperationContext = {
    actor: { kind: "person", userId: "awa" },
    can: (permission) => Promise.resolve(permissions.includes(permission)),
    organizationId: "lumiere",
    spaceId: null,
    projectId: PROJECT,
    locale: "fr",
    timeZone: "Europe/Paris",
    t: createTranslator([kitMessages, technicalMessages]).forLocale("fr"),
    format: createFormatter("fr", "Europe/Paris"),
    db,
    call: notWired,
    emit: notWired,
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: {
      list: async (kind) =>
        rows
          .filter((row) => row.kind === kind && !row.deleted)
          .sort((a, b) => a.key.localeCompare(b.key))
          .map(({ key, version, data: value, plannedFor }) => ({
            key,
            version,
            data: value,
            plannedFor,
          })),
      keys: async (kind) => rows.filter((row) => row.kind === kind).map((row) => row.key),
      versions: async () => [{ number: "0.1.0", current: true, signed: false }],
      evolutions: async () => [],
      snapshot: async () => [],
      file: async (kind, key) => ({ path: `${kind}/${key}.yaml`, content: `id: ${key}\n` }),
      lock: () => Promise.resolve(),
      write: async (change) => {
        writes.push(change);
        if (change.op === "create") {
          const key = keyOf(change.kind, change.data);
          rows.push({
            kind: change.kind,
            key,
            version: 1,
            data: { ...change.data },
            plannedFor: change.plannedFor ?? "0.1.0",
          });
          return { key, version: 1 };
        }
        const row = rows.find(
          (item) => item.kind === change.kind && item.key === change.key && !item.deleted,
        ) as Row;
        row.version += 1;
        if (change.op === "delete") row.deleted = true;
        else row.data = { ...change.data };
        return { key: row.key, version: row.version };
      },
    },
    mail: { send: notWired },
    people: { names: notWired, organizationName: notWired, notify: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };
  const add = (kind: string, value: Record<string, unknown>, plannedFor: string | null = "0.1.0") =>
    rows.push({ kind, key: keyOf(kind, value), version: 1, data: value, plannedFor });
  // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
  const call = <T = any>(name: string, input: Record<string, unknown> = {}) => {
    const operation = technical.operations.find((op) => op.id === `technical.${name}`);
    if (!operation) throw new Error(`no technical.${name}`);
    return runOperation(operation, { projectId: PROJECT, ...input } as never, ctx) as Promise<T>;
  };
  return { ctx, rows, writes, runs, add, call };
}

type DataField = { name: string; type: string; required: boolean; reference?: string };
const uuid = (name: string, reference?: string, required = true): DataField => ({
  name,
  type: "uuid",
  required,
  ...(reference ? { reference } : {}),
});

/**
 * The salon's data model as `data.fieldsFor` gives it (the Data module's own, which a module's test cannot import): the
 * fields the salon's operations carry.
 */
export const SALON_DATA: readonly { id: string; fields: readonly DataField[] }[] = [
  {
    id: "rendez_vous",
    fields: [
      uuid("id"),
      uuid("cliente_id", "clientes"),
      uuid("creneau_id", "creneaux"),
      uuid("prestation_id", "prestations"),
      uuid("employee_id", "employees", false),
      { name: "statut", type: "text", required: true },
      { name: "cree_le", type: "timestamp", required: true },
    ],
  },
  {
    id: "creneaux",
    fields: [
      uuid("id"),
      uuid("employee_id", "employees"),
      { name: "debut", type: "timestamp", required: true },
      { name: "fin", type: "timestamp", required: true },
    ],
  },
  {
    id: "clientes",
    fields: [
      uuid("id"),
      { name: "prenom", type: "text", required: true },
      { name: "nom", type: "text", required: true },
      { name: "telephone", type: "text", required: true },
      { name: "email", type: "text", required: false },
    ],
  },
  {
    id: "prestations",
    fields: [
      uuid("id"),
      { name: "nom", type: "text", required: true },
      { name: "duree_min", type: "integer", required: true },
    ],
  },
  {
    id: "employees",
    fields: [uuid("id"), { name: "actif", type: "boolean", required: true }],
  },
  {
    id: "acomptes",
    fields: [
      uuid("id"),
      uuid("rendez_vous_id", "rendez_vous"),
      { name: "montant_cents", type: "integer", required: true },
      { name: "stripe_paiement", type: "text", required: true },
    ],
  },
];

/**
 * `ctx.call` answering the Data module's `data.diagram` (its count of tables) and `data.fieldsFor` (the tables named)
 * from `tables`, as the host does when Data is on; any other operation is off.
 */
export function dataCalls(
  tables: readonly { id: string; fields: readonly DataField[] }[] = SALON_DATA,
): OperationContext["call"] {
  return (async (operation: string, input: { names?: string[] } = {}) => {
    if (operation === "data.diagram")
      return { domains: [], ungrouped: [], links: [], tables: tables.length };
    if (operation === "data.fieldsFor") {
      const names = input.names ?? [];
      return {
        tables: tables
          .filter((table) => names.includes(table.id))
          .map((table) => ({
            id: table.id,
            title: table.id,
            role: "",
            fields: table.fields.map((field) => ({
              note: null,
              personal: false,
              ...field,
              reference: field.reference ?? null,
            })),
          })),
        unknown: names.filter((name) => !tables.some((table) => table.id === name)),
      };
    }
    throw new Error(`${operation} is off`);
  }) as OperationContext["call"];
}
