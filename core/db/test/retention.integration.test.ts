import { asc } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  corePrivacyRequests,
  type Database,
  invitations,
  organizations,
  purgeExpired,
  runMigrations,
  sessions,
  users,
  verifications,
} from "../src/index.ts";
import { emptyDatabase } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeAll(async () => {
  ({ db, pool } = await emptyDatabase());
  await runMigrations(db, []);
});

afterAll(async () => {
  await pool.end();
});

describe("daily retention purge (KO-027)", () => {
  it("deletes expired sessions, email codes, invitations and export archives, and keeps the rest", async () => {
    const now = new Date("2026-12-14T03:00:00Z");
    const past = new Date("2026-12-13T03:00:00Z");
    const future = new Date("2026-12-15T03:00:00Z");
    await db.insert(users).values({ id: "lea", name: "Léa", email: "lea@example.com" });
    await db.insert(organizations).values({ id: "lune", name: "Lune", slug: "lune" });
    await db.insert(sessions).values([
      { id: "old", token: "old", userId: "lea", expiresAt: past },
      { id: "live", token: "live", userId: "lea", expiresAt: future },
    ]);
    await db.insert(verifications).values([
      { id: "old", identifier: "code", value: "123456", expiresAt: past },
      { id: "live", identifier: "code", value: "654321", expiresAt: future },
    ]);
    const invitation = {
      organizationId: "lune",
      role: "dev",
      inviterId: "lea",
    };
    await db.insert(invitations).values([
      { ...invitation, id: "expired", email: "a@example.com", status: "pending", expiresAt: past },
      {
        ...invitation,
        id: "accepted",
        email: "b@example.com",
        status: "accepted",
        expiresAt: past,
      },
      {
        ...invitation,
        id: "pending",
        email: "c@example.com",
        status: "pending",
        expiresAt: future,
      },
    ]);
    await db.insert(corePrivacyRequests).values([
      { kind: "person-export", userId: "lea", status: "ready", expiresAt: past },
      { kind: "person-export", userId: "lea", status: "ready", expiresAt: future },
      { kind: "erasure", userId: "lea" },
    ]);

    expect(await purgeExpired(db, now)).toEqual({
      sessions: 1,
      emailCodes: 1,
      invitations: 1,
      privacyRequests: 1,
    });
    const ids = async (table: typeof sessions | typeof verifications | typeof invitations) =>
      (await db.select({ id: table.id }).from(table).orderBy(asc(table.id))).map((row) => row.id);
    expect(await ids(sessions)).toEqual(["live"]);
    expect(await ids(verifications)).toEqual(["live"]);
    expect(await ids(invitations)).toEqual(["accepted", "pending"]);
    expect(await db.select().from(corePrivacyRequests)).toHaveLength(2);
    expect(await purgeExpired(db, now)).toEqual({
      sessions: 0,
      emailCodes: 0,
      invitations: 0,
      privacyRequests: 0,
    });
  });
});
