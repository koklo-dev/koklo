import type { AnyTable, TableColumn } from "@koklo/kit";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  type PgColumn,
  type PgColumnBuilderBase,
  type PgTable,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { coreSpaces } from "../access-schema.ts";
import { organizations } from "../auth-schema.ts";

/** A module table materialised with Drizzle: its columns are keyed like the Kit's rows (`organizationId`). */
export type ModuleTable = PgTable & { readonly [key: string]: PgColumn };

const cache = new WeakMap<AnyTable, ModuleTable>();

// biome-ignore lint/suspicious/noExplicitAny: Drizzle's column builders change type at each call.
type Builder = any;

function baseColumn(column: TableColumn): Builder {
  const { name, spec } = column;
  switch (spec.type) {
    case "text":
      return text(name);
    case "integer":
      return integer(name);
    case "bigint":
      return bigint(name, { mode: "number" });
    case "boolean":
      return boolean(name);
    case "timestamp":
      return timestamp(name, { withTimezone: true });
    case "date":
      return date(name, { mode: "string" });
    case "uuid":
      return uuid(name);
    case "json":
      return jsonb(name);
  }
}

function isTable(value: unknown): value is AnyTable {
  return (value as { kind?: unknown } | null)?.kind === "table";
}

function buildColumn(column: TableColumn): PgColumnBuilderBase {
  const { spec } = column;
  let builder: Builder = baseColumn(column);
  if (column.key === "id") builder = builder.primaryKey();
  if (!spec.nullable) builder = builder.notNull();
  if (spec.default?.kind === "now") builder = builder.defaultNow();
  if (spec.default?.kind === "random") builder = builder.defaultRandom();
  if (spec.default?.kind === "value") builder = builder.default(spec.default.value);
  if (spec.unique) builder = builder.unique();
  if (column.key === "organizationId" && column.system) {
    builder = builder.references(() => organizations.id, { onDelete: "cascade" });
  }
  if (column.key === "spaceId" && column.system) {
    builder = builder.references(() => coreSpaces.id, { onDelete: "cascade" });
  }
  const target = spec.references;
  if (target) {
    builder = builder.references(
      () => {
        const table = target.table();
        if (!isTable(table))
          throw new Error(`${column.name} must reference a table made with defineTable.`);
        return drizzleTableOf(table).id as PgColumn;
      },
      { onDelete: target.onDelete },
    );
  }
  return builder;
}

/** The Drizzle table of a Kit table, built once. */
export function drizzleTableOf(table: AnyTable): ModuleTable {
  const cached = cache.get(table);
  if (cached) return cached;
  const columns = Object.fromEntries(
    table.allColumns.map((column) => [column.key, buildColumn(column)]),
  );
  const nameOf = (key: string) =>
    table.allColumns.find((column) => column.key === key)?.name ?? key;
  const built = pgTable(table.name, columns, (t) => [
    ...table.indexes.map((spec) => {
      const suffix = spec.unique ? "unique" : "idx";
      const name = `${table.name}_${spec.columns.map(nameOf).join("_")}_${suffix}`;
      const [first, ...rest] = spec.columns.map(
        (key) => (t as Record<string, PgColumn>)[key] as PgColumn,
      );
      return (spec.unique ? uniqueIndex(name) : index(name)).on(first as PgColumn, ...rest);
    }),
    ...table.checks.map((spec) =>
      check(
        `${table.name}_${nameOf(spec.column)}_check`,
        sql`${(t as Record<string, PgColumn>)[spec.column] as PgColumn} in (${sql.join(
          // A CHECK is DDL: its values are literals, not bind parameters.
          spec.oneOf.map((value) => sql.raw(`'${value.replaceAll("'", "''")}'`)),
          sql`, `,
        )})`,
      ),
    ),
  ]) as unknown as ModuleTable;
  cache.set(table, built);
  return built;
}

/** Every table of the given Kit tables, keyed by name: what drizzle-kit reads to generate a migration. */
export function drizzleSchemaOf(tables: readonly AnyTable[]): Record<string, ModuleTable> {
  return Object.fromEntries(tables.map((table) => [table.name, drizzleTableOf(table)]));
}
