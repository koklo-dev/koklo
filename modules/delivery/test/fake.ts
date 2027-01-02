import { createTranslator, kitMessages, type OperationContext, type TableColumn } from "@koklo/kit";
import { vi } from "vitest";
import { deliveryMessages } from "../src/messages.ts";

export const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

type Row = Record<string, unknown>;

const matches = (row: Row, where: Row = {}) =>
  Object.entries(where).every(([key, value]) =>
    Array.isArray(value)
      ? value.includes(row[key])
      : value === null
        ? row[key] === null || row[key] === undefined
        : row[key] === value,
  );

/** The module's tables in memory, as far as the operations use them. */
export function memoryDb(seed: Map<unknown, Row[]> = new Map()) {
  const rows = seed;
  let next = 0;
  const of = (table: unknown) => {
    if (!rows.has(table)) rows.set(table, []);
    return rows.get(table) as Row[];
  };
  const db = {
    select: vi.fn(
      async (
        table: unknown,
        options: {
          where?: Row;
          orderBy?: { column: string; direction?: "asc" | "desc" }[];
          limit?: number;
        } = {},
      ) => {
        let found = of(table).filter((row) => matches(row, options.where));
        for (const order of [...(options.orderBy ?? [])].reverse()) {
          const sign = order.direction === "desc" ? -1 : 1;
          found = [...found].sort((a, b) => {
            const left = a[order.column] as number | string;
            const right = b[order.column] as number | string;
            return left < right ? -sign : left > right ? sign : 0;
          });
        }
        return options.limit === undefined ? found : found.slice(0, options.limit);
      },
    ),
    insert: vi.fn(async (table: unknown, values: Row) => {
      next += 1;
      const defaults = Object.fromEntries(
        ((table as { allColumns?: readonly TableColumn[] }).allColumns ?? [])
          .filter((column) => column.spec.default?.kind === "value" || column.spec.nullable)
          .map((column) => [
            column.key,
            column.spec.default?.kind === "value" ? column.spec.default.value : null,
          ]),
      );
      const id = `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`;
      const row = {
        id,
        organizationId: "org",
        createdAt: new Date(Date.UTC(2027, 2, 1, 9, next)),
        ...defaults,
        ...values,
      };
      of(table).push(row);
      return row;
    }),
    update: vi.fn(async (table: unknown, where: Row, values: Row) => {
      const moved = of(table).filter((row) => matches(row, where));
      for (const row of moved) Object.assign(row, values);
      return moved;
    }),
    delete: vi.fn(async () => 0),
    tryLock: vi.fn(async () => true),
    unscoped: () => db,
  };
  return { db, rows: of };
}

/** The salon's environments, as `technical.items` gives them (address and deployment line in its cells). */
export const SALON_ENVIRONMENTS = [
  {
    id: "dev",
    title: "Développement",
    summary: "localhost:5173",
    cells: ["localhost:5173", "Sur le poste, non suivi"],
  },
  {
    id: "recette",
    title: "Recette",
    summary: "recette.salon-lumiere.fr",
    cells: ["recette.salon-lumiere.fr", "À chaque fusion sur develop"],
  },
  {
    id: "prod",
    title: "Production",
    summary: "reserver.salon-lumiere.fr",
    cells: ["reserver.salon-lumiere.fr", "Au tag vX.Y.Z, après la recette signée"],
  },
];

export interface Options {
  versions?: { number: string; state: string; accepted?: boolean; deliveredAt?: string | null }[];
  client?: string | null;
  environments?: typeof SALON_ENVIRONMENTS | "fails";
  repository?: string | null;
  signed?: Record<
    string,
    { at: string; decision: "accepted" | "reserves"; signer: string | null; commit: string }
  >;
  permissions?: string[];
  seed?: Map<unknown, Row[]>;
  actor?: { kind: "person"; userId: string } | { kind: "system" };
  calls?: Record<string, (input: unknown) => unknown>;
}

/** An operation's context over the memory tables, the other modules answered as the salon's. */
export function contextOf(options: Options = {}) {
  const { db, rows } = memoryDb(options.seed);
  const permissions = new Set(options.permissions ?? ["delivery.read", "delivery.report"]);
  const call = vi.fn(async (operation: string, input?: unknown) => {
    const asked = (input ?? {}) as Record<string, unknown>;
    if (operation === "versions.list") {
      return {
        versions: options.versions ?? [
          { number: "0.1.0", state: "acceptance", accepted: true },
          { number: "0.2.0", state: "framing" },
        ],
        client: options.client === undefined ? "Marie" : options.client,
      };
    }
    if (operation === "technical.items") {
      if (options.environments === "fails") throw new Error("no technical");
      const items = options.environments ?? SALON_ENVIRONMENTS;
      return { items, total: items.length, pageSize: 10 };
    }
    if (operation === "acceptance.overview") {
      return {
        campaign:
          options.repository === null
            ? null
            : { repository: options.repository ?? "atelier-lumiere/portail-reservation" },
      };
    }
    if (operation === "projects.get") return { repoOwner: null, repoName: null };
    if (operation === "acceptance.signed") {
      const found = options.signed?.[String(asked.version)];
      return { signed: found ?? null };
    }
    const handler = options.calls?.[operation];
    if (handler) return handler(input);
    throw new Error(`Unexpected ${operation}`);
  });
  const notify = vi.fn(async () => 1);
  const emit = vi.fn(async () => undefined);
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: options.actor ?? { kind: "person", userId: "awa" },
    timeZone: "Europe/Paris",
    t: createTranslator([kitMessages, deliveryMessages]).forLocale("fr-FR"),
    can: async (permission: string) => permissions.has(permission),
    call,
    db,
    emit,
    people: { notify, names: async () => new Map(), organizationName: async () => "" },
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  } as unknown as OperationContext;
  return { ctx, call, db, rows, notify, emit };
}

/** Runs an operation the way the doors do. */
export async function runDoor<Op extends import("@koklo/kit").AnyOperation>(
  operation: Op,
  input: unknown,
  ctx: OperationContext,
) {
  const { parseOperationInput, runParsedOperation } = await import("@koklo/kit");
  const parsed = await parseOperationInput(operation, input as never);
  const prepared = await operation.prepare?.({ input: parsed, ctx });
  return runParsedOperation(operation, parsed, ctx, prepared);
}
