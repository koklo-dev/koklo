import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { AnyModule } from "@koklo/kit";
import { defineModule, defineTable, text } from "@koklo/kit";
import { sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateModuleMigration, moduleMigrationIssues } from "../src/generate.ts";
import { type Database, migrationOrder, moduleSchemaIssues, runMigrations } from "../src/index.ts";
import { brokenModule, fixtureChildModule, fixtureModule } from "./fixtures/modules.ts";
import { emptyDatabase } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeAll(async () => {
  ({ db, pool } = await emptyDatabase());
  // Listed child first: the runner must still apply `fixture` before the module that requires it.
  await runMigrations(db, [fixtureChildModule, fixtureModule, brokenModule]);
});

afterAll(async () => {
  await pool.end();
});

async function tableNames(schema: string): Promise<string[]> {
  const { rows } = await db.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables where table_schema = ${schema} order by table_name
  `);
  return rows.map((row) => row.table_name);
}

describe("module migrations (KO-008)", () => {
  it("applies the core's migrations, then each module's in dependency order", async () => {
    expect(migrationOrder([fixtureChildModule, fixtureModule]).map((m) => m.id)).toEqual([
      "fixture",
      "fixture-child",
    ]);
    const tables = await tableNames("public");
    expect(tables).toEqual(
      expect.arrayContaining([
        "core_spaces",
        "fixture_sprints",
        "fixture_labels",
        "fixture_child_notes",
      ]),
    );
    expect(await tableNames("drizzle")).toEqual([
      "__drizzle_migrations",
      "__drizzle_migrations_broken",
      "__drizzle_migrations_fixture",
      "__drizzle_migrations_fixture_child",
    ]);
  });

  it("applies nothing twice", async () => {
    await runMigrations(db, [fixtureModule, fixtureChildModule]);
    const { rows } = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from drizzle.__drizzle_migrations_fixture`,
    );
    expect(rows[0]?.count).toBe(1);
  });

  it("refuses modules that require each other", () => {
    const a = defineModule({ ...fixtureModule, id: "a", requires: ["b"] });
    const b = defineModule({ ...fixtureModule, id: "b", requires: ["a"] });
    expect(() => migrationOrder([a, b])).toThrow("Modules require each other: a → b → a.");
  });

  it("refuses a module with tables and no migration", async () => {
    const missing = defineModule({
      ...fixtureModule,
      id: "missing",
      tables: [defineTable("missing_items", { name: text() })],
      migrations: new URL("./fixtures/missing/migrations/", import.meta.url),
    });
    await expect(runMigrations(db, [missing])).rejects.toThrow("run pnpm db:generate");
  });
});

describe("the migration test (KO-008)", () => {
  it("passes when every module table has its scoping columns", async () => {
    expect(await moduleSchemaIssues(db, [fixtureModule, fixtureChildModule])).toEqual([]);
    expect(moduleMigrationIssues([fixtureModule, fixtureChildModule])).toEqual([]);
  });

  it("fails on a space table without space_id", async () => {
    expect(await moduleSchemaIssues(db, [brokenModule])).toEqual([
      'Table broken_items has no space_id: add it, or declare the table organization-wide ({ scope: "organization" }).',
    ]);
  });

  it("fails on a table without organization_id", async () => {
    await db.execute(sql`create table orphan_items (id uuid primary key, name text not null)`);
    const orphan: AnyModule = defineModule({
      ...fixtureModule,
      id: "orphan",
      tables: [defineTable("orphan_items", { name: text() }, { scope: "organization" })],
    });
    expect(await moduleSchemaIssues(db, [orphan])).toEqual([
      "Table orphan_items has no organization_id: every module table belongs to an organization.",
      "Table orphan_items has no column created_at: its migrations are behind its declaration.",
      "Table orphan_items has no column updated_at: its migrations are behind its declaration.",
    ]);
  });

  it("fails when declared tables are missing or changed without a migration", async () => {
    const changed = defineModule({
      ...fixtureModule,
      tables: [defineTable("fixture_sprints", { name: text(), goal: text() })],
    });
    expect(moduleMigrationIssues([changed])).toEqual([
      "Module fixture: its tables changed since its last migration; run pnpm db:generate.",
    ]);
    const unknown = defineModule({
      ...fixtureModule,
      tables: [defineTable("fixture_ghosts", { name: text() })],
    });
    expect(await moduleSchemaIssues(db, [unknown])).toEqual([
      "Table fixture_ghosts does not exist: generate its migration (pnpm db:generate) and apply it.",
    ]);
  });
});

describe("pnpm db:generate (KO-008)", () => {
  it("writes the module's next migration, then nothing while the tables stay the same", async () => {
    const folder = mkdtempSync(join(tmpdir(), "koklo-migrations-"));
    cpSync(new URL("./fixtures/fixture/migrations/", import.meta.url), folder, { recursive: true });
    const grown = defineModule({
      ...fixtureModule,
      tables: [...fixtureModule.tables, defineTable("fixture_goals", { title: text() })],
      migrations: pathToFileURL(`${folder}/`),
    });
    expect(moduleMigrationIssues([grown])).toHaveLength(1);
    expect(await generateModuleMigration(grown, "goals", 1797300000001)).toBe("0001_goals");
    expect(readFileSync(join(folder, "0001_goals.sql"), "utf8")).toContain(
      'CREATE TABLE "fixture_goals"',
    );
    const journal = JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8"));
    expect(journal.entries.map((entry: { tag: string }) => entry.tag)).toEqual([
      "0000_init",
      "0001_goals",
    ]);
    expect(moduleMigrationIssues([grown])).toEqual([]);
    expect(await generateModuleMigration(grown)).toBeUndefined();
  });
});
