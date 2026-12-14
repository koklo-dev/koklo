import { moduleSchemaIssues } from "@koklo/db";
import { moduleMigrationIssues } from "@koklo/db/generate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { installedModules } from "../src/modules.ts";
import { freshDatabase } from "./helpers.ts";

/**
 * The migration test (KO-008) for the modules this API serves: their migrations are up to date with their tables, and
 * once applied every table has `organization_id` and, unless organization-wide, `space_id`.
 */
let ready: Awaited<ReturnType<typeof freshDatabase>>;

beforeAll(async () => {
  ready = await freshDatabase(installedModules);
});

afterAll(async () => {
  await ready.pool.end();
});

describe("installed module tables (KO-008)", () => {
  it("have migrations that match their declaration", () => {
    expect(moduleMigrationIssues(installedModules)).toEqual([]);
  });

  it("carry their scoping columns once migrated", async () => {
    expect(await moduleSchemaIssues(ready.db, installedModules)).toEqual([]);
  });
});
