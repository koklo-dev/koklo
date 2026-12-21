import {
  type AnyTable,
  Forbidden,
  Invalid,
  type KitDatabase,
  type NewRowOf,
  type RowOf,
  type SelectQuery,
  type WhereOf,
} from "@koklo/kit";
import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { coreShares, coreSpaces } from "../access-schema.ts";
import type { Executor } from "../client.ts";
import { drizzleTableOf, type ModuleTable } from "./materialize.ts";

/**
 * The spaces an actor reaches: a fixed set, a loader called at most once per operation (the API passes the person's
 * accessible spaces), or `organization` for every space of the organization (the platform itself: jobs, subscribers).
 */
export type SpaceReach =
  | ReadonlySet<string>
  | (() => Promise<ReadonlySet<string>>)
  | "organization";

export interface KitDatabaseScope {
  readonly organizationId: string;
  /** The current space: where an insert lands unless it names another one. */
  readonly spaceId: string | null;
  readonly spaces: SpaceReach;
}

const SYSTEM_KEYS = new Set(["id", "organizationId", "createdAt", "updatedAt"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// biome-ignore lint/suspicious/noExplicitAny: rows go through Drizzle untyped; the Kit's types describe them.
type Values = Record<string, any>;

interface State {
  readonly scope: KitDatabaseScope;
  readonly scoped: boolean;
  readonly reach: () => Promise<ReadonlySet<string>>;
}

function memoReach(db: Executor, scope: KitDatabaseScope): () => Promise<ReadonlySet<string>> {
  let pending: Promise<ReadonlySet<string>> | undefined;
  const load = async (): Promise<ReadonlySet<string>> => {
    const { spaces } = scope;
    if (spaces === "organization") {
      const rows = await db
        .select({ id: coreSpaces.id })
        .from(coreSpaces)
        .where(eq(coreSpaces.organizationId, scope.organizationId));
      return new Set(rows.map((row) => row.id));
    }
    return typeof spaces === "function" ? spaces() : spaces;
  };
  return () => {
    pending ??= load();
    return pending;
  };
}

function columnOf(pg: ModuleTable, table: AnyTable, key: string): PgColumn {
  const column = pg[key];
  if (!table.allColumns.some((col) => col.key === key) || column === undefined) {
    throw new Error(`Table ${table.name} has no column ${key}.`);
  }
  return column;
}

function whereOf(pg: ModuleTable, table: AnyTable, where: Values | undefined): SQL[] {
  return Object.entries(where ?? {}).flatMap(([key, value]): SQL[] => {
    if (value === undefined) return [];
    const column = columnOf(pg, table, key);
    if (value === null) return [isNull(column)];
    if (Array.isArray(value)) return [value.length === 0 ? sql`false` : inArray(column, value)];
    return [eq(column, value)];
  });
}

const ids = (set: ReadonlySet<string>) => [...set];

/** Organization, then the reached spaces and, for reads, the rows shared with them. */
async function scopeFilter(
  db: Executor,
  state: State,
  table: AnyTable,
  pg: ModuleTable,
  mode: "read" | "write",
): Promise<SQL[]> {
  if (!state.scoped) return [];
  const { organizationId } = state.scope;
  const organization = eq(columnOf(pg, table, "organizationId"), organizationId);
  if (table.scope === "organization") return [organization];
  const spaces = ids(await state.reach());
  const spaceColumn = columnOf(pg, table, "spaceId");
  const own = spaces.length === 0 ? sql`false` : inArray(spaceColumn, spaces);
  if (mode === "write" || spaces.length === 0) return [organization, own];
  const shared = db
    .select({ id: coreShares.resourceId })
    .from(coreShares)
    .where(
      and(
        eq(coreShares.organizationId, organizationId),
        eq(coreShares.resourceKind, table.name),
        inArray(coreShares.toSpaceId, spaces),
      ),
    );
  const sharedRow = inArray(sql`${columnOf(pg, table, "id")}::text`, shared);
  return [organization, sql`(${own} or ${sharedRow})`];
}

function checkKeys(table: AnyTable, values: Values, allowed: (key: string) => boolean) {
  for (const key of Object.keys(values)) {
    if (!table.allColumns.some((col) => col.key === key) || !allowed(key)) {
      throw new Error(`Table ${table.name}: column ${key} cannot be written here.`);
    }
  }
}

async function checkSpace(state: State, table: AnyTable, spaceId: string) {
  if (!state.scoped) return;
  if (!(await state.reach()).has(spaceId)) {
    throw new Forbidden({ message: `Space ${spaceId} is out of reach for ${table.name}.` });
  }
}

async function insertValues(state: State, table: AnyTable, values: Values): Promise<Values> {
  checkKeys(table, values, (key) => !(key === "createdAt" || key === "updatedAt"));
  const { organizationId } = state.scope;
  if (
    state.scoped &&
    values.organizationId !== undefined &&
    values.organizationId !== organizationId
  ) {
    throw new Forbidden({ message: `${table.name}: rows belong to the current organization.` });
  }
  const row: Values = { ...values, organizationId: values.organizationId ?? organizationId };
  if (table.scope === "space") {
    const spaceId = values.spaceId ?? state.scope.spaceId;
    if (spaceId === null || spaceId === undefined) {
      throw new Invalid({
        message: `${table.name} holds space data: the operation needs a space.`,
      });
    }
    await checkSpace(state, table, spaceId);
    row.spaceId = spaceId;
  }
  return row;
}

function orderOf(
  pg: ModuleTable,
  table: AnyTable,
  orderBy: SelectQuery<AnyTable>["orderBy"],
): SQL[] {
  if (orderBy === undefined) return [];
  const items = typeof orderBy === "string" ? [{ column: orderBy }] : orderBy;
  return items.map((item) => {
    const column = columnOf(pg, table, item.column);
    return "direction" in item && item.direction === "desc" ? desc(column) : asc(column);
  });
}

async function filtersOf(
  db: Executor,
  state: State,
  table: AnyTable,
  mode: "read" | "write",
  where: Values | undefined,
): Promise<{ pg: ModuleTable; filter: SQL | undefined }> {
  const pg = drizzleTableOf(table);
  const filters = [
    ...(await scopeFilter(db, state, table, pg, mode)),
    ...whereOf(pg, table, where),
  ];
  return { pg, filter: and(...filters) };
}

async function selectRows(
  db: Executor,
  state: State,
  table: AnyTable,
  query: SelectQuery<AnyTable>,
) {
  const { pg, filter } = await filtersOf(db, state, table, "read", query.where);
  let statement = db
    .select()
    .from(pg)
    .where(filter)
    .orderBy(...orderOf(pg, table, query.orderBy))
    .$dynamic();
  if (query.limit !== undefined) statement = statement.limit(query.limit);
  if (query.offset !== undefined) statement = statement.offset(query.offset);
  return statement;
}

async function updateRows(
  db: Executor,
  state: State,
  table: AnyTable,
  where: Values,
  changes: Values,
) {
  checkKeys(table, changes, (key) => !SYSTEM_KEYS.has(key));
  if (typeof changes.spaceId === "string") await checkSpace(state, table, changes.spaceId);
  const { pg, filter } = await filtersOf(db, state, table, "write", where);
  return db
    .update(pg)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(filter)
    .returning();
}

async function deleteRows(db: Executor, state: State, table: AnyTable, where: Values) {
  const { pg, filter } = await filtersOf(db, state, table, "write", where);
  const rows = await db
    .delete(pg)
    .where(filter)
    .returning({ id: columnOf(pg, table, "id") });
  return rows.length;
}

function build(db: Executor, state: State): KitDatabase {
  const kitDb: KitDatabase = {
    async select<T extends AnyTable>(table: T, query: SelectQuery<T> = {}) {
      return (await selectRows(db, state, table, query as SelectQuery<AnyTable>)) as RowOf<T>[];
    },
    async get<T extends AnyTable>(table: T, id: string) {
      if (!UUID.test(id)) return undefined;
      const [row] = await kitDb.select(table, { where: { id } as WhereOf<T>, limit: 1 });
      return row;
    },
    async insert<T extends AnyTable>(table: T, values: NewRowOf<T>) {
      const row = await insertValues(state, table, values as Values);
      const [inserted] = await db.insert(drizzleTableOf(table)).values(row).returning();
      return inserted as RowOf<T>;
    },
    async update<T extends AnyTable>(table: T, where: WhereOf<T>, changes: Values) {
      return (await updateRows(db, state, table, where as Values, changes)) as RowOf<T>[];
    },
    delete: (table, where) => deleteRows(db, state, table, where as Values),
    transaction: (work) => db.transaction((tx) => work(build(tx, state))),
    unscoped: () => build(db, { ...state, scoped: false }),
    async tryLock(name) {
      // One lock per organization and name, held until the transaction ends; never waited for.
      const result = await db.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtextextended(${`${state.scope.organizationId}:${name}`}, 0)) as locked`,
      );
      return result.rows[0]?.locked === true;
    },
  };
  return kitDb;
}

/**
 * `ctx.db` for an operation (KO-008): every query on a module table is filtered by the organization and by the spaces
 * the actor reaches, plus, for reads, the rows shared with those spaces (`core_shares` whose `resource_kind` is the
 * table name and `resource_id` the row id). `unscoped()` drops the filters.
 */
export function createKitDatabase(db: Executor, scope: KitDatabaseScope): KitDatabase {
  return build(db, { scope, scoped: true, reach: memoReach(db, scope) });
}
