import { type Database, specEntities } from "@koklo/db";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";
import { syncProject } from "../src/sync.ts";
import { MemoryGit } from "../src/testing/memory-git.ts";
import { createProject, freshDatabase } from "./helpers.ts";

/** KO-403: the Functional spec is read from git only while `functional` is previewed. */
let db: Database;
let pool: pg.Pool;
let projectId: string;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
});

afterAll(async () => {
  await pool?.end();
});

const GROUP = "spec/functional/rappels/_group.md";
const content = "---\nid: rappels\ntitle: Rappels\nposition: 1\n---\n# Rappels\n";

describe("functional files pushed to git (KO-403)", () => {
  it.each([
    [false, 0],
    [true, 1],
  ])("functional previewed: %s reads %i element", async (functional, count) => {
    const git = new MemoryGit();
    git.push({ [GROUP]: content });
    await syncProject({ db, codecs: defaultCodecs(), git, functional }, projectId);
    expect(await db.select().from(specEntities)).toHaveLength(count);
  });

  it("leaves what it holds alone once the preview is turned off, whatever the files say", async () => {
    const git = new MemoryGit();
    git.push({ [GROUP]: content });
    const sync = (functional: boolean) =>
      syncProject({ db, codecs: defaultCodecs(), git, functional }, projectId);
    await sync(true);
    git.push({ [GROUP]: null });
    await sync(false);
    const [row] = await db.select().from(specEntities);
    expect(row?.deletedAt).toBeNull();
  });
});
