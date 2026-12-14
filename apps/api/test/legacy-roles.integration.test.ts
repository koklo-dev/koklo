import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  coreRoleGrants,
  coreSpaceModules,
  coreSpaces,
  type Database,
  MIGRATIONS_DIR,
  projects,
  runMigrations,
} from "@koklo/db";
import { clientSpace, productSpace } from "@koklo/kit";
import { asc, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LEGACY_ROLES } from "../src/spaces.ts";
import { freshDatabase } from "./helpers.ts";

/** The migrations up to (and including) `lastTag`, in a folder of their own. */
function migrationsUntil(lastTag: string): string {
  const folder = mkdtempSync(join(tmpdir(), "koklo-migrations-"));
  cpSync(MIGRATIONS_DIR, folder, { recursive: true });
  const journalPath = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: { tag: string }[];
  };
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  journal.entries = journal.entries.slice(0, last + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

let db: Database;
let pool: pg.Pool;

/** Agence Lune before KO-006: six flat roles in `members.role`, projects without a space. */
async function seedLegacy(target: Database) {
  await target.execute(sql`
    insert into users (id, name, email) values
      ('jo', 'Jo', 'jo@example.com'), ('ana', 'Ana', 'ana@example.com'), ('lea', 'Léa', 'lea@example.com'),
      ('max', 'Max', 'max@example.com'), ('marie', 'Marie', 'marie@example.com'),
      ('paul', 'Paul', 'paul@example.com'), ('solo', 'Solo', 'solo@example.com');
    insert into organizations (id, name, slug) values ('lune', 'Agence Lune', 'lune'), ('solo', 'Solo', 'solo');
    insert into members (id, organization_id, user_id, role, created_at) values
      ('m1', 'lune', 'jo', 'owner', '2026-01-01'), ('m2', 'lune', 'ana', 'admin', '2026-01-02'),
      ('m3', 'lune', 'lea', 'designer', '2026-01-03'), ('m4', 'lune', 'max', 'dev', '2026-01-04'),
      ('m5', 'lune', 'marie', 'client', '2026-01-05'), ('m6', 'lune', 'paul', 'business', '2026-01-06'),
      ('m7', 'solo', 'solo', 'owner', '2026-01-07');
    insert into projects (organization_id, name, repo_owner, repo_name) values
      ('lune', 'Site du salon', 'lune', 'site'), ('solo', 'Perso', 'solo', 'perso');
  `);
}

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  const before = migrationsUntil("0001_spaces_and_grants");
  await migrate(db, { migrationsFolder: before });
  rmSync(before, { recursive: true });
  await seedLegacy(db);
  await runMigrations(db);
});

afterAll(async () => {
  await pool?.end();
});

describe("migration of the six legacy roles (KO-006)", () => {
  it("gives each organization its Product space led by its owner, and a Client space when it has clients", async () => {
    const spaces = await db
      .select()
      .from(coreSpaces)
      .orderBy(asc(coreSpaces.organizationId), asc(coreSpaces.template));
    expect(
      spaces.map(({ organizationId, template, leadId, name }) => ({
        organizationId,
        template,
        leadId,
        name,
      })),
    ).toEqual([
      { organizationId: "lune", template: "client", leadId: null, name: null },
      { organizationId: "lune", template: "product", leadId: "jo", name: null },
      { organizationId: "solo", template: "product", leadId: "solo", name: null },
    ]);
  });

  it("enables the templates' default modules", async () => {
    const rows = await db
      .select({ template: coreSpaces.template, moduleId: coreSpaceModules.moduleId })
      .from(coreSpaceModules)
      .innerJoin(coreSpaces, sql`${coreSpaces.id} = ${coreSpaceModules.spaceId}`)
      .where(sql`${coreSpaces.organizationId} = 'lune'`);
    for (const template of [productSpace, clientSpace]) {
      const enabled = rows.filter((row) => row.template === template.id).map((row) => row.moduleId);
      expect(enabled.sort()).toEqual([...template.defaultModules].sort());
    }
  });

  it("maps owner, admin, dev, designer, client and business to scoped grants", async () => {
    const spaces = await db.select().from(coreSpaces);
    const kindOf = (scopeId: string) =>
      spaces.find((space) => space.id === scopeId)?.template ?? scopeId;
    const grants = await db.select().from(coreRoleGrants).orderBy(asc(coreRoleGrants.userId));
    expect(
      grants.map((grant) => [grant.userId, grant.scope, kindOf(grant.scopeId), grant.role]),
    ).toEqual([
      ["ana", "organization", "lune", "admin"],
      ["jo", "organization", "lune", "owner"],
      ["lea", "space", "product", "designer"],
      ["marie", "space", "client", "client"],
      ["max", "space", "product", "developer"],
      ["paul", "space", "client", "viewer"],
      ["solo", "organization", "solo", "owner"],
    ]);
    for (const [legacy, target] of Object.entries(LEGACY_ROLES)) {
      const user = {
        owner: "jo",
        admin: "ana",
        dev: "max",
        designer: "lea",
        client: "marie",
        business: "paul",
      }[legacy];
      const grant = grants.find((row) => row.userId === user);
      expect(grant?.role, legacy).toBe(target.role);
      expect(kindOf(grant?.scopeId ?? ""), legacy).toBe(target.template?.id ?? "lune");
    }
  });

  it("puts every existing project in its organization's Product space", async () => {
    const rows = await db
      .select({ organizationId: projects.organizationId, template: coreSpaces.template })
      .from(projects)
      .innerJoin(coreSpaces, sql`${coreSpaces.id} = ${projects.spaceId}`)
      .orderBy(asc(projects.organizationId));
    expect(rows).toEqual([
      { organizationId: "lune", template: "product" },
      { organizationId: "solo", template: "product" },
    ]);
  });
});
