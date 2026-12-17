import {
  coreSpaces,
  createDatabase,
  createPool,
  type Database,
  organizations,
  projects,
  runMigrations,
} from "@koklo/db";
import { sql } from "drizzle-orm";
import type pg from "pg";

export const TEST_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";

export async function freshDatabase(): Promise<{ db: Database; pool: pg.Pool }> {
  const pool = createPool(TEST_URL);
  const db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
  return { db, pool };
}

export async function createProject(
  db: Database,
  specPath: string | null = "spec",
  /** Two projects never share a repository (the projects' unique index): a second one needs its own name. */
  repoName = "demo",
): Promise<string> {
  await db
    .insert(organizations)
    .values({ id: "org", name: "Acme", slug: "acme" })
    .onConflictDoNothing();
  const [space] = await db
    .insert(coreSpaces)
    .values({ organizationId: "org", template: "product" })
    .returning({ id: coreSpaces.id });
  if (!space) throw new Error("espace");
  const [row] = await db
    .insert(projects)
    .values({
      organizationId: "org",
      spaceId: space.id,
      name: "Démo",
      repoOwner: "acme",
      repoName,
      specPath,
    })
    .returning({ id: projects.id });
  if (!row) throw new Error("projet");
  return row.id;
}

export const alice = { id: "u-alice", name: "Alice", email: "alice@example.com" };
export const bob = { id: "u-bob", name: "Bob", email: "bob@example.com" };

export function feature(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    titre: `Fonctionnalité ${id}`,
    statut: "brouillon",
    priorite: "must",
    tables: [],
    endpoints: [],
    ecrans: [],
    roles: [],
    regles: [],
    nfr: [],
    description: "Une description.",
    criteres: [],
    ...patch,
  };
}
