/**
 * Migration generation for module tables (`pnpm db:generate`, KO-008), with drizzle-kit: kept out of the package's
 * main entry (`@koklo/db/generate`) because drizzle-kit is a development tool.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AnyModule } from "@koklo/kit";
import { type DrizzleSnapshotJSON, generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { moduleMigrationsFolder } from "./migrate.ts";
import { drizzleSchemaOf } from "./modules/materialize.ts";

interface JournalEntry {
  readonly idx: number;
  readonly version: string;
  readonly when: number;
  readonly tag: string;
  readonly breakpoints: boolean;
}

interface Journal {
  readonly version: string;
  readonly dialect: string;
  readonly entries: JournalEntry[];
}

const BREAKPOINT = "\n--> statement-breakpoint\n";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function journalOf(folder: string): Journal {
  const path = resolve(folder, "meta/_journal.json");
  return existsSync(path)
    ? readJson<Journal>(path)
    : { version: "7", dialect: "postgresql", entries: [] };
}

const padded = (idx: number) => String(idx).padStart(4, "0");

interface Snapshots {
  readonly folder: string;
  readonly journal: Journal;
  readonly previous: DrizzleSnapshotJSON;
  readonly current: DrizzleSnapshotJSON;
}

function snapshotsOf(module: AnyModule): Snapshots | undefined {
  const folder = moduleMigrationsFolder(module);
  if (folder === undefined) return undefined;
  const journal = journalOf(folder);
  const last = journal.entries.at(-1);
  const previous: DrizzleSnapshotJSON =
    last === undefined
      ? generateDrizzleJson({})
      : readJson(resolve(folder, `meta/${padded(last.idx)}_snapshot.json`));
  const current = generateDrizzleJson(drizzleSchemaOf(module.tables ?? []), previous.id);
  return { folder, journal, previous, current };
}

/** A snapshot without its ids, keys sorted: two equal schemas give the same text. */
function schemaText(snapshot: DrizzleSnapshotJSON): string {
  const { id: _id, prevId: _prevId, ...schema } = snapshot;
  return JSON.stringify(schema, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );
}

/** Writes the module's next migration (SQL, snapshot, journal) like drizzle-kit does; returns its tag, if any. */
export async function generateModuleMigration(
  module: AnyModule,
  name = "migration",
  now = Date.now(),
): Promise<string | undefined> {
  const snapshots = snapshotsOf(module);
  if (snapshots === undefined) return undefined;
  const { folder, journal, previous, current } = snapshots;
  // Like drizzle-kit, asks in the terminal whether a changed column was renamed.
  const statements = await generateMigration(previous, current);
  if (statements.length === 0) return undefined;
  const idx = (journal.entries.at(-1)?.idx ?? -1) + 1;
  const tag = `${padded(idx)}_${name}`;
  mkdirSync(resolve(folder, "meta"), { recursive: true });
  writeFileSync(resolve(folder, `${tag}.sql`), statements.join(BREAKPOINT));
  writeFileSync(
    resolve(folder, `meta/${padded(idx)}_snapshot.json`),
    `${JSON.stringify(current, null, 2)}\n`,
  );
  const entry: JournalEntry = { idx, version: "7", when: now, tag, breakpoints: true };
  writeFileSync(
    resolve(folder, "meta/_journal.json"),
    `${JSON.stringify({ ...journal, entries: [...journal.entries, entry] }, null, 2)}\n`,
  );
  return tag;
}

/** The migration test's second half: a module whose tables changed without a new migration is an issue. */
export function moduleMigrationIssues(modules: readonly AnyModule[]): string[] {
  const issues: string[] = [];
  for (const module of modules) {
    if ((module.tables ?? []).length === 0) continue;
    const snapshots = snapshotsOf(module);
    if (snapshots === undefined) {
      issues.push(`Module ${module.id} declares tables but no migrations folder.`);
    } else if (schemaText(snapshots.previous) !== schemaText(snapshots.current)) {
      issues.push(
        `Module ${module.id}: its tables changed since its last migration; run pnpm db:generate.`,
      );
    }
  }
  return issues;
}
