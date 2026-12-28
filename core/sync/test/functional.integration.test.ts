import {
  type Database,
  projects,
  projectVersions,
  specChanges,
  specEntities,
  syncConflicts,
  versionDeliverables,
} from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { defaultCodecs, featureCodec } from "../src/codecs.ts";
import { resolveConflict } from "../src/conflicts.ts";
import { LockedVersionError } from "../src/locks.ts";
import { syncProject } from "../src/sync.ts";
import { MemoryGit } from "../src/testing/memory-git.ts";
import { writeEntity } from "../src/write.ts";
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

describe("an instance without the functional preview (KO-403)", () => {
  const LEGACY = "spec/features/F-001-ancienne.md";
  const legacy = featureCodec.emit({
    id: "F-001",
    titre: "Ancienne",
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
  });

  it("soft-deletes a renamed legacy feature file, as v0.1.0 does", async () => {
    const git = new MemoryGit();
    const sync = () => syncProject({ db, codecs: defaultCodecs(), git }, projectId);
    git.push({ [LEGACY]: legacy });
    await sync();
    git.push({ [LEGACY]: null, "spec/features/F-001-nouvelle.md": legacy });
    await sync();
    const rows = await db.select().from(specEntities);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.deletedAt).not.toBeNull();
  });

  it("writes no functional file: the changes stay pending until the preview is on again", async () => {
    const git = new MemoryGit();
    git.push({ "spec/koklo.yaml": "name: x\n" });
    const codecs = defaultCodecs();
    const sync = (functional: boolean) => syncProject({ db, codecs, git, functional }, projectId);
    await sync(false);
    await writeEntity(db, codecs, {
      projectId,
      kind: "functional.group",
      author: { id: "awa", name: "Awa", email: "awa@example.com" },
      op: "create",
      data: { id: "rappels", title: "Rappels", description: "", position: 1 },
    });
    await sync(false);
    const written = () => [...git.files().keys()].filter((path) => path.includes("functional/"));
    const state = async () => (await db.select().from(specChanges)).map((change) => change.sync);
    expect(written()).toEqual([]);
    expect(await state()).toEqual(["pending"]);
    await sync(true);
    expect(written()).toEqual([GROUP]);
    expect(await state()).toEqual(["committed"]);
  });
});

describe.each(["frozen", "signed"])("a push into a %s version (KO-407)", (lock) => {
  const codecs = defaultCodecs();
  const codec = codecs.get("functional.feature");
  const PATH = "spec/functional/rappels/F-001-rappel.md";
  const file = (title: string, plannedFor: string | null = "0.1.0") =>
    codec.emit(
      { id: "F-001", group: "rappels", title, summary: "", description: "", criteria: [] },
      plannedFor,
    );
  const git = new MemoryGit();
  const sync = () => syncProject({ db, codecs, git, functional: true, versioned: true }, projectId);
  const rows = () => db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
  const lockFirstVersion = async () => {
    const [version] = await db.select().from(projectVersions);
    if (lock === "signed") {
      await db.update(projectVersions).set({ state: "validated" });
      return;
    }
    const [project] = await db.select().from(projects);
    await db.insert(versionDeliverables).values({
      versionId: version!.id,
      organizationId: project!.organizationId,
      deliverable: "functional",
      state: "frozen",
    });
  };

  beforeEach(async () => {
    git.push({ [PATH]: null, [GROUP]: null });
  });

  it("is a conflict that only Koklo's value can settle", async () => {
    git.push({ [GROUP]: content, [PATH]: file("Rappel") });
    await sync();
    await lockFirstVersion();
    git.push({ [PATH]: file("Changed in git", null), [GROUP]: content.replace("Rappels", "Git") });
    await sync();
    const [feature] = await rows();
    expect(feature?.data).toMatchObject({ title: "Rappel" });
    expect(feature?.plannedVersionId).not.toBeNull();
    const conflicts = await db.select().from(syncConflicts);
    expect(conflicts).toHaveLength(2);
    expect(conflicts.map((conflict) => conflict.fields)).toEqual([["*"], ["*"]]);
    const author = { id: "awa", name: "Awa", email: "awa@example.com" };
    for (const conflict of conflicts) {
      const input = { projectId, conflictId: conflict.id, author, functional: true };
      await expect(resolveConflict(db, { ...input, choice: "theirs" })).rejects.toThrow(
        LockedVersionError,
      );
      await resolveConflict(db, { ...input, choice: "ours" });
    }
    await sync();
    expect(git.files().get(PATH)).toContain("title: Rappel\n");
  });

  it("keeps a new file for Later", async () => {
    await lockFirstVersion();
    git.push({ [PATH]: file("New") });
    await sync();
    const [feature] = await rows();
    expect(feature?.plannedVersionId).toBeNull();
    await sync();
    expect(git.files().get(PATH)).toContain("planned_for:\n---");
  });
});
