import {
  createDatabase,
  createPool,
  type Database,
  members,
  organizations,
  runMigrations,
  users,
} from "@koklo/db";
import type { KitLogger } from "@koklo/kit";
import { sql } from "drizzle-orm";
import pg from "pg";
import type { MailTransport, OutgoingMail } from "../src/index.ts";

/** This package's own database: turbo runs the test suites of several packages at once. */
const BASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
export const TEST_URL = BASE_URL.replace(/\/[^/?]+(\?|$)/, "/koklo_test_mail$1");

async function ensureDatabase() {
  const admin = new pg.Client({
    connectionString: BASE_URL.replace(/\/[^/?]+(\?|$)/, "/postgres$1"),
  });
  await admin.connect();
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_mail'",
  );
  if (!rowCount) await admin.query("create database koklo_test_mail");
  await admin.end();
}

export async function freshDatabase(): Promise<{ db: Database; pool: pg.Pool }> {
  await ensureDatabase();
  const pool = createPool(TEST_URL);
  const db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema if exists pgboss cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
  return { db, pool };
}

/** An organization, with an Owner, a person who chose French and one who chose English. */
export async function seedPeople(db: Database): Promise<void> {
  await db.insert(organizations).values({
    id: "org",
    name: "Atelier Lumière",
    slug: "atelier-lumiere",
    defaultLocale: "fr-FR",
    defaultTimeZone: "Africa/Lome",
    metadata: JSON.stringify({ brandColor: "#0b7a53" }),
  });
  await db.insert(users).values([
    { id: "awa", name: "Awa", email: "awa@example.com", locale: "fr-FR", timeZone: "Africa/Lome" },
    {
      id: "moussa",
      name: "Moussa",
      email: "moussa@example.com",
      locale: "en-GB",
      timeZone: "Europe/London",
    },
  ]);
  await db
    .insert(members)
    .values({ id: "m1", organizationId: "org", userId: "awa", role: "owner" });
}

export const silent: KitLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/** A mail server that is down while `down` is true, and keeps what it takes. */
export function fakeMailServer() {
  const server = {
    down: false,
    attempts: 0,
    sent: [] as OutgoingMail[],
    transport: {
      enabled: true,
      send: async (mail: OutgoingMail) => {
        server.attempts += 1;
        if (server.down) throw new Error("connect ECONNREFUSED 127.0.0.1:1025");
        server.sent.push(mail);
      },
    } satisfies MailTransport,
  };
  return server;
}

export async function eventually(check: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for the condition");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
