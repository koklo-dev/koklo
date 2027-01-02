import { createTranslator, kitMessages, type OperationContext, type TableColumn } from "@koklo/kit";
import { vi } from "vitest";
import { acceptanceMessages } from "../src/messages.ts";

export const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

type Row = Record<string, unknown>;

/** A where clause as the Kit reads it: a value, a list of values, or null for a missing one. */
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
      // The columns' defaults, as Postgres fills them.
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
        createdAt: new Date(2027, 1, 25, 9, next),
        ...defaults,
        ...values,
      };
      of(table).push(row);
      return row;
    }),
    update: vi.fn(async (table: unknown, where: Row, values: Row) => {
      for (const row of of(table)) if (matches(row, where)) Object.assign(row, values);
    }),
    delete: vi.fn(async (table: unknown, where: Row) => {
      const kept = of(table).filter((row) => !matches(row, where));
      const removed = of(table).length - kept.length;
      rows.set(table, kept);
      return removed;
    }),
    tryLock: vi.fn(async () => true),
    // The client's operations cross the spaces: here every row is reached alike.
    unscoped: () => db,
  };
  return { db, rows: of };
}

/** The salon's signed v0.1.0 as `functional.signedSpec` gives it: three groups, a few features and criteria. */
export const SIGNED = {
  version: "0.1.0",
  groups: [
    {
      id: "prestations",
      title: "Prestations",
      description: "Ce que le salon propose.",
      features: [
        { id: "F-001", title: "Voir les prestations", summary: "", criteria: ["Liste", "Prix"] },
      ],
    },
    {
      id: "acompte",
      title: "Paiement de l’acompte",
      description: "",
      features: [
        {
          id: "F-016",
          title: "Payer un acompte",
          summary: "",
          criteria: ["Payer 10 €", "Reçu envoyé", "Refus de carte"],
        },
        { id: "F-017", title: "Être remboursée", summary: "", criteria: ["Remboursement"] },
      ],
    },
    {
      id: "rappels",
      title: "Rappels",
      description: "",
      features: [{ id: "F-020", title: "Recevoir un rappel", summary: "", criteria: ["SMS"] }],
    },
  ],
};

export interface Options {
  versions?: { number: string; state: string }[];
  tickets?: { total: number; done: number };
  permissions?: string[];
  seed?: Map<unknown, Row[]>;
  signed?: typeof SIGNED;
  environments?: { id: string; title: string; summary: string | null }[] | "fails";
  project?: { repoOwner: string | null; repoName: string | null } | "fails";
  clients?: { name: string; email: string; state: string; role: string | null }[] | "fails";
  agent?: () => Promise<unknown>;
  /** The people's names by id (`ctx.people.names`), and the agency's name. */
  names?: Record<string, string>;
  agency?: string;
  /** Other operations the module calls, answered by the test (`tickets.createDefect`, `functional.planRequest`). */
  calls?: Record<string, (input: unknown) => unknown>;
  /** `ctx.checks` (KO-1011): whether the repository is linked to the GitHub App; absent, no port. */
  checks?: { available: boolean };
  /** The commit the fixtures' campaign opens on (`a3f9c21` by default). */
  commit?: string;
}

/** An operation's context over the memory tables, the other modules answered as the salon's. */
export function contextOf(options: Options = {}) {
  const { db, rows } = memoryDb(options.seed);
  const permissions = new Set(options.permissions ?? ["acceptance.read", "acceptance.manage"]);
  const answer = (value: unknown) =>
    value === "fails" ? Promise.reject(new Error("refused")) : Promise.resolve(value);
  const call = vi.fn(async (operation: string, _input?: unknown) => {
    if (operation === "versions.list") {
      return { versions: options.versions ?? [{ number: "0.1.0", state: "construction" }] };
    }
    if (operation === "tickets.overview") {
      return { tickets: options.tickets ?? { total: 14, done: 14 } };
    }
    if (operation === "functional.signedSpec") return options.signed ?? SIGNED;
    if (operation === "technical.items") {
      return answer(
        options.environments === "fails"
          ? "fails"
          : {
              items: options.environments ?? [
                { id: "dev", title: "Développement", summary: "localhost:5173" },
                { id: "recette", title: "Recette", summary: "recette.portail.fr" },
                { id: "prod", title: "Production", summary: "portail.fr" },
              ],
            },
      );
    }
    if (operation === "projects.get") {
      return answer(options.project ?? { repoOwner: "atelier-lumiere", repoName: "portail" });
    }
    if (operation === "projects.people") {
      return answer(
        options.clients === "fails"
          ? "fails"
          : {
              agency: [],
              clients: options.clients ?? [
                {
                  name: "Marie Lefèvre",
                  email: "marie@salon.fr",
                  state: "joined",
                  role: "client",
                },
              ],
            },
      );
    }
    if (operation === "versions.markAcceptance") {
      return { version: "0.1.0", state: "acceptance", changed: true };
    }
    const handler = options.calls?.[operation];
    if (handler) return handler(_input);
    throw new Error(`Unexpected ${operation}`);
  });
  const notify = vi.fn(async () => 1);
  const send = vi.fn(async () => undefined);
  const emit = vi.fn(async () => undefined);
  const warn = vi.fn();
  const publish = vi.fn(async () => undefined);
  const checks = options.checks
    ? { checks: { publish, available: async () => options.checks?.available ?? false } }
    : {};
  const ctx = {
    ...checks,
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    timeZone: "Europe/Paris",
    t: createTranslator([kitMessages, acceptanceMessages]).forLocale("fr-FR"),
    can: async (permission: string) => permissions.has(permission),
    spec: {
      versions: async () =>
        (options.versions ?? [{ number: "0.1.0", state: "construction" }]).map((version) => ({
          ...version,
          current: true,
        })),
    },
    call,
    db,
    emit,
    people: {
      notify,
      names: async (ids: string[]) =>
        new Map(ids.flatMap((id) => (options.names?.[id] ? [[id, options.names[id]]] : []))),
      organizationName: async () => options.agency ?? "",
    },
    mail: { send },
    log: { debug: vi.fn(), info: vi.fn(), warn, error: vi.fn() },
    ...(options.agent
      ? { [Symbol.for("koklo.kit.agent")]: { draft: options.agent, propose: options.agent } }
      : {}),
  } as unknown as OperationContext;
  return { ctx, call, db, rows, notify, send, emit, warn, publish };
}

/** Runs an operation the way the doors do: its `prepare` first, when it has one, then `run`. */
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
