import { coreNotifications, type Database, githubInstallations, members, users } from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clearGithubTokenExpired, markGithubTokenExpired } from "../src/index.ts";
import { freshDatabase, type Seed, seed } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let at: Seed;

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  at = await seed(db);
  await db.insert(users).values([
    { id: "u-karim", name: "Karim", email: "karim@example.com" },
    { id: "u-lea", name: "Léa", email: "lea@example.com" },
  ]);
  await db.insert(members).values([
    { id: "m-awa", organizationId: at.organizationId, userId: "u-awa", role: "owner" },
    { id: "m-karim", organizationId: at.organizationId, userId: "u-karim", role: "admin" },
    { id: "m-lea", organizationId: at.organizationId, userId: "u-lea", role: "designer" },
  ]);
  await db.insert(githubInstallations).values({
    organizationId: at.organizationId,
    installationId: 4242,
    accountLogin: "acme",
    accountType: "Organization",
  });
});

afterAll(async () => {
  await pool.end();
});

describe("markGithubTokenExpired (KO-105)", () => {
  it("marks the installation and tells the Owner and the Admin, not the others, once", async () => {
    const told = await markGithubTokenExpired(db, {
      organizationId: at.organizationId,
      installationId: 4242,
    });
    expect(told).toBe(true);
    const [installation] = await db.select().from(githubInstallations);
    expect(installation?.tokenExpiredAt).toBeInstanceOf(Date);
    const rows = await db.select().from(coreNotifications);
    expect(rows.map((row) => row.userId).sort()).toEqual(["u-awa", "u-karim"]);
    expect(rows[0]).toMatchObject({
      app: "settings",
      path: "/github",
      messageKey: "kit.notification.githubExpired",
      detailKey: "kit.notification.detail.githubExpired",
      readAt: null,
    });
    // The worker may find out again on its next try: nobody is told twice.
    expect(
      await markGithubTokenExpired(db, { organizationId: at.organizationId, installationId: 4242 }),
    ).toBe(false);
    expect(await db.select().from(coreNotifications)).toHaveLength(2);
  });

  it("tells nobody about an installation the organization does not hold", async () => {
    await db.delete(coreNotifications);
    expect(
      await markGithubTokenExpired(db, { organizationId: at.organizationId, installationId: 1 }),
    ).toBe(false);
    expect(await db.select().from(coreNotifications)).toHaveLength(0);
    await db
      .update(githubInstallations)
      .set({ tokenExpiredAt: null })
      .where(eq(githubInstallations.installationId, 4242));
  });

  it("ignores a suspended installation, and clears the mark when a call goes through again", async () => {
    await db.delete(coreNotifications);
    await db
      .update(githubInstallations)
      .set({ suspendedAt: new Date() })
      .where(eq(githubInstallations.installationId, 4242));
    const installation = { organizationId: at.organizationId, installationId: 4242 };
    expect(await markGithubTokenExpired(db, installation)).toBe(false);
    expect(await db.select().from(coreNotifications)).toHaveLength(0);
    await db
      .update(githubInstallations)
      .set({ suspendedAt: null })
      .where(eq(githubInstallations.installationId, 4242));
    expect(await markGithubTokenExpired(db, installation)).toBe(true);
    expect(await clearGithubTokenExpired(db, installation)).toBe(true);
    const [row] = await db.select().from(githubInstallations);
    expect(row?.tokenExpiredAt).toBeNull();
    // Nothing to clear, and a later refusal tells again.
    expect(await clearGithubTokenExpired(db, installation)).toBe(false);
    expect(await markGithubTokenExpired(db, installation)).toBe(true);
  });
});
