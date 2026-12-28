import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Database, MIGRATIONS_DIR, projectVersions, runMigrations } from "../src/index.ts";
import { emptyDatabase } from "./helpers.ts";

/** KO-401: the versions of a project, and what the migration does for the projects that were there before it. */
let db: Database;
let pool: pg.Pool;
let before: string;

const PROJECT = "00000000-0000-4000-8000-000000000001";
const NEW_PROJECT = "00000000-0000-4000-8000-000000000002";
const SPACE = "00000000-0000-4000-8000-0000000000aa";

const project = (id: string, repo: string) =>
  db.execute(sql`insert into projects (id, organization_id, space_id, name, repo_owner, repo_name)
    values (${id}, 'lune', ${SPACE}, 'Portail', 'lune', ${repo})`);

beforeAll(async () => {
  ({ db, pool } = await emptyDatabase());
  // The database as it was before versions: the migrations that come before `project-versions`.
  before = await mkdtemp(join(tmpdir(), "koklo-migrations-"));
  await cp(MIGRATIONS_DIR, before, { recursive: true });
  const journalPath = join(before, "meta/_journal.json");
  const journal = JSON.parse(await readFile(journalPath, "utf8")) as {
    entries: { tag: string }[];
  };
  const at = journal.entries.findIndex((entry) => entry.tag.endsWith("project-versions"));
  journal.entries = journal.entries.slice(0, at);
  await writeFile(journalPath, JSON.stringify(journal));
  await migrate(db, { migrationsFolder: before });

  await db.execute(sql`insert into organizations (id, name, slug) values ('lune', 'Lune', 'lune')`);
  await db.execute(
    sql`insert into core_spaces (id, organization_id, template) values (${SPACE}, 'lune', 'product')`,
  );
  await project(PROJECT, "portail");
  await db.execute(sql`insert into spec_entities (project_id, kind, key, path, data)
    values (${PROJECT}, 'idea-page', 'besoin', 'idea/besoin.md', '{}'),
           (${PROJECT}, 'feature', 'F-001', 'features/F-001-x.md', '{}')`);
  await runMigrations(db, []);
});

afterAll(async () => {
  await pool.end();
  await rm(before, { recursive: true, force: true });
});

const versionsOf = async (projectId: string) =>
  (
    await db.execute<{ version: string; state: string }>(
      sql`select concat_ws('.', major, minor, patch) as version, state from project_versions
        where project_id = ${projectId} order by major, minor, patch`,
    )
  ).rows;

describe("project versions (KO-401)", () => {
  it("gives a project that existed before the migration v0.1.0 in framing, its elements planned for it", async () => {
    expect(await versionsOf(PROJECT)).toEqual([{ version: "0.1.0", state: "framing" }]);
    const { rows } = await db.execute<{ key: string; version: string | null }>(
      sql`select e.key, concat_ws('.', v.major, v.minor, v.patch) as version
        from spec_entities e left join project_versions v on v.id = e.planned_version_id order by e.kind`,
    );
    expect(rows).toEqual([
      { key: "F-001", version: "0.1.0" },
      // The idea comes before any version: it is planned for none.
      { key: "besoin", version: "" },
    ]);
  });

  it("gives every new project v0.1.0 in framing, whoever inserts it", async () => {
    await project(NEW_PROJECT, "site");
    expect(await versionsOf(NEW_PROJECT)).toEqual([{ version: "0.1.0", state: "framing" }]);
  });

  it("plans what code from before versions inserts for the lowest unsigned version", async () => {
    await project("00000000-0000-4000-8000-000000000003", "boutique");
    await db.execute(sql`update project_versions set state = 'construction'
      where project_id = '00000000-0000-4000-8000-000000000003'`);
    await db.execute(sql`insert into project_versions (organization_id, project_id, major, minor, patch)
      values ('lune', '00000000-0000-4000-8000-000000000003', 0, 2, 0)`);
    await db.execute(sql`insert into spec_entities (project_id, kind, key, path, data)
      values ('00000000-0000-4000-8000-000000000003', 'feature', 'F-001', 'features/F-001-x.md', '{}'),
             ('00000000-0000-4000-8000-000000000003', 'idea-page', 'besoin', 'idea/besoin.md', '{}')`);
    const { rows } = await db.execute<{ key: string; minor: number | null }>(
      sql`select e.key, v.minor from spec_entities e
        left join project_versions v on v.id = e.planned_version_id
        where e.project_id = '00000000-0000-4000-8000-000000000003' order by e.kind`,
    );
    expect(rows).toEqual([
      { key: "F-001", minor: 2 },
      { key: "besoin", minor: null },
    ]);
  });

  it("refuses a second version with the same number in a project", async () => {
    const same = { organizationId: "lune", projectId: PROJECT, major: 0, minor: 1, patch: 0 };
    await expect(db.insert(projectVersions).values(same)).rejects.toMatchObject({
      cause: { constraint: "project_versions_number_key" },
    });
    await expect(db.insert(projectVersions).values({ ...same, minor: 2 })).resolves.toBeDefined();
  });
});
