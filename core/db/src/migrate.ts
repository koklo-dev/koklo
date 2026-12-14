import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AnyModule } from "@koklo/kit";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Database } from "./client.ts";

export const MIGRATIONS_DIR = resolve(import.meta.dirname, "../migrations");

/** Where drizzle records the migrations it applied: one table per module, in the `drizzle` schema. */
export const MIGRATIONS_SCHEMA = "drizzle";
export const moduleMigrationsTable = (moduleId: string) =>
  `__drizzle_migrations_${moduleId.replaceAll("-", "_")}`;

/** The module's migrations folder (`modules/<id>/src/db/migrations`), as a path. */
export function moduleMigrationsFolder(module: AnyModule): string | undefined {
  const { migrations } = module;
  if (migrations === undefined) return undefined;
  if (migrations instanceof URL || migrations.startsWith("file:")) return fileURLToPath(migrations);
  return resolve(migrations);
}

/**
 * Modules in dependency order: a module comes after the modules it `requires`, otherwise in the given order. A cycle
 * is refused (startup validation refuses it too, through the missing modules it implies).
 */
export function migrationOrder(modules: readonly AnyModule[]): AnyModule[] {
  const byId = new Map(modules.map((module) => [module.id, module]));
  const ordered: AnyModule[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (module: AnyModule, path: readonly string[]) => {
    const seen = state.get(module.id);
    if (seen === "done") return;
    if (seen === "visiting") {
      throw new Error(`Modules require each other: ${[...path, module.id].join(" → ")}.`);
    }
    state.set(module.id, "visiting");
    for (const required of module.requires ?? []) {
      const dependency = byId.get(required);
      if (dependency) visit(dependency, [...path, module.id]);
    }
    state.set(module.id, "done");
    ordered.push(module);
  };
  for (const module of modules) visit(module, []);
  return ordered;
}

/** Applies one module's migrations, recorded in its own table so modules never share a sequence. */
export async function runModuleMigrations(db: Database, module: AnyModule): Promise<void> {
  const folder = moduleMigrationsFolder(module);
  if (folder === undefined) return;
  if (!existsSync(resolve(folder, "meta/_journal.json"))) {
    if ((module.tables ?? []).length === 0) return;
    throw new Error(
      `Module ${module.id} declares tables but ${folder} has no migration: run pnpm db:generate.`,
    );
  }
  await migrate(db, {
    migrationsFolder: folder,
    migrationsSchema: MIGRATIONS_SCHEMA,
    migrationsTable: moduleMigrationsTable(module.id),
  });
}

/** `pnpm db:migrate`: the core's migrations first, then each module's, in dependency order (KO-008). */
export async function runMigrations(
  db: Database,
  modules: readonly AnyModule[] = [],
): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  for (const module of migrationOrder(modules)) await runModuleMigrations(db, module);
}
