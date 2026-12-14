import { sql } from "drizzle-orm";
import pg from "pg";
import { createDatabase, createPool, type Database } from "../src/index.ts";

/** This package's own database: turbo runs the test suites of several packages at once. */
const BASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
const NAME = "koklo_test_db";
export const TEST_URL = BASE_URL.replace(/\/[^/?]+(\?|$)/, `/${NAME}$1`);

async function ensureDatabase() {
  const admin = new pg.Client({
    connectionString: BASE_URL.replace(/\/[^/?]+(\?|$)/, "/postgres$1"),
  });
  await admin.connect();
  const { rowCount } = await admin.query("select 1 from pg_database where datname = $1", [NAME]);
  if (!rowCount) await admin.query(`create database ${NAME}`);
  await admin.end();
}

/** An empty database: the tests apply the migrations they need. */
export async function emptyDatabase(): Promise<{ db: Database; pool: pg.Pool }> {
  await ensureDatabase();
  const pool = createPool(TEST_URL);
  const db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  return { db, pool };
}
