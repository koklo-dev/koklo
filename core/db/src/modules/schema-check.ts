import type { AnyModule, AnyTable } from "@koklo/kit";
import { sql } from "drizzle-orm";
import type { Database } from "../client.ts";

interface ColumnRow {
  readonly table_name: string;
  readonly column_name: string;
  readonly is_nullable: "YES" | "NO";
}

function scopingIssues(table: AnyTable, columns: ReadonlyMap<string, ColumnRow>): string[] {
  const issues: string[] = [];
  if (!columns.has("organization_id")) {
    issues.push(
      `Table ${table.name} has no organization_id: every module table belongs to an organization.`,
    );
  }
  if (table.scope === "space" && !columns.has("space_id")) {
    issues.push(
      `Table ${table.name} has no space_id: add it, or declare the table organization-wide ({ scope: "organization" }).`,
    );
  }
  return issues;
}

function tableIssues(
  table: AnyTable,
  columns: ReadonlyMap<string, ColumnRow> | undefined,
): string[] {
  if (columns === undefined) {
    return [
      `Table ${table.name} does not exist: generate its migration (pnpm db:generate) and apply it.`,
    ];
  }
  const issues = scopingIssues(table, columns);
  for (const column of table.allColumns) {
    const found = columns.get(column.name);
    if (found === undefined) {
      if (column.key !== "organizationId" && column.key !== "spaceId") {
        issues.push(
          `Table ${table.name} has no column ${column.name}: its migrations are behind its declaration.`,
        );
      }
    } else if (!column.spec.nullable && found.is_nullable === "YES") {
      issues.push(`Column ${table.name}.${column.name} must be not null.`);
    }
  }
  return issues;
}

/**
 * The migration test (KO-008): once every migration is applied, each declared module table exists with its scoping
 * columns (`organization_id`, and `space_id` unless organization-wide) and every declared column. Returns readable
 * issues; empty when the database matches the manifests.
 */
export async function moduleSchemaIssues(
  db: Database,
  modules: readonly AnyModule[],
): Promise<string[]> {
  const tables = modules.flatMap((module) => module.tables ?? []);
  if (tables.length === 0) return [];
  const names = tables.map((table) => table.name);
  const { rows } = await db.execute<ColumnRow & Record<string, unknown>>(sql`
    select table_name, column_name, is_nullable from information_schema.columns
    where table_schema = 'public' and table_name in (${sql.join(
      names.map((name) => sql`${name}`),
      sql`, `,
    )})
  `);
  const byTable = new Map<string, Map<string, ColumnRow>>();
  for (const row of rows) {
    const columns = byTable.get(row.table_name) ?? new Map<string, ColumnRow>();
    columns.set(row.column_name, row);
    byTable.set(row.table_name, columns);
  }
  return tables.flatMap((table) => tableIssues(table, byTable.get(table.name)));
}
