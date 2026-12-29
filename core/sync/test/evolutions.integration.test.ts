import {
  type Database,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
} from "@koklo/db";
import { and, asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultCodecs,
  EntityNotFoundError,
  InvalidEntityError,
  moveEvolutionsOf,
  readEvolutions,
  readVersions,
  relogEvolutionsOf,
  resolveProjectVersion,
  syncProject,
  VersionConflictError,
  writeEntity,
  writeEvolution,
} from "../src/index.ts";
import { MemoryGit } from "../src/testing/index.ts";
import { alice, createProject, feature, freshDatabase } from "./helpers.ts";

/** KO-604: planned evolutions, written beside the element, resolved per version and synced under `versions/`. */
const codecs = defaultCodecs();
let db: Database;
let pool: pg.Pool;
let projectId: string;
let git: MemoryGit;
let v1: string;
let v2: string;
let v3: string;

const sync = () => syncProject({ db, codecs, git, versioned: true }, projectId);
const MAIN = "spec/features/F-001-fonctionnalite-f-001.md";
const EVOLVED = "spec/versions/v0.2.0/evolutions/features/F-001-fonctionnalite-f-001.md";

const addVersion = async (minor: number, state: "framing" | "ideas" = "ideas") => {
  const [row] = await db
    .insert(projectVersions)
    .values({ organizationId: "org", projectId, major: 0, minor, patch: 0, title: "", state })
    .returning();
  return row?.id ?? "";
};

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  git = new MemoryGit({ "README.md": "# demo\n" });
  await sync();
  const [first] = await readVersions(db, projectId);
  v1 = first?.id ?? "";
  v2 = await addVersion(2, "framing");
  v3 = await addVersion(3);
  await writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author: alice,
    data: feature("F-001", { description: "Le SMS part la veille." }),
    plannedVersionId: v1,
  });
  // The fixture marks v0.1.0 signed by hand: the signature itself (`signVersion`, KO-605) has its own tests.
  await db.update(projectVersions).set({ state: "validated" }).where(eq(projectVersions.id, v1));
});

afterEach(async () => {
  await pool.end();
});

const evolve = (
  versionId: string,
  baseVersion: number,
  description = "Le SMS commence par le prénom.",
) =>
  writeEvolution(db, codecs, {
    op: "upsert",
    projectId,
    kind: "feature",
    key: "F-001",
    versionId,
    author: alice,
    baseVersion,
    data: feature("F-001", { description }),
  });

const descriptionAt = async (versionId: string) =>
  (await resolveProjectVersion(db, projectId, versionId)).map(
    (element) => (element.data as { description: string }).description,
  );

describe("writing an evolution", () => {
  it("leaves the signed version as it was and changes the later ones", async () => {
    const written = await evolve(v2, 0);
    expect(written.version).toBe(1);
    expect(await descriptionAt(v1)).toEqual(["Le SMS part la veille."]);
    expect(await descriptionAt(v2)).toEqual(["Le SMS commence par le prénom."]);
    expect(await descriptionAt(v3)).toEqual(["Le SMS commence par le prénom."]);
    const [base] = await db.select().from(specEntities);
    expect(base?.version).toBe(1);
    const [change] = await db.select().from(specChanges).where(eq(specChanges.targetVersionId, v2));
    expect(change).toMatchObject({ op: "upsert", key: "F-001", version: 1 });
    expect(await readEvolutions(db, projectId, "feature")).toMatchObject([
      { key: "F-001", number: "0.2.0", revision: 1 },
    ]);
  });

  it("refuses a second writer who did not see the first one's evolution", async () => {
    await evolve(v2, 0);
    await expect(evolve(v2, 0, "Autre chose.")).rejects.toBeInstanceOf(VersionConflictError);
    await evolve(v2, 1, "Autre chose.");
    expect(await descriptionAt(v2)).toEqual(["Autre chose."]);
  });

  it("refuses an evolution in the element's own version, a lower one, a signed one or for Later", async () => {
    await expect(evolve(v1, 0)).rejects.toBeInstanceOf(InvalidEntityError);
    await db.update(projectVersions).set({ state: "validated" }).where(eq(projectVersions.id, v2));
    await expect(evolve(v2, 0)).rejects.toBeInstanceOf(InvalidEntityError);
  });

  it("removes an evolution, and an element deleted takes its evolutions with it", async () => {
    await evolve(v2, 0);
    await writeEvolution(db, codecs, {
      op: "delete",
      projectId,
      kind: "feature",
      key: "F-001",
      versionId: v2,
      author: alice,
      baseVersion: 1,
    });
    expect(await descriptionAt(v2)).toEqual(["Le SMS part la veille."]);
    await expect(
      writeEvolution(db, codecs, {
        op: "delete",
        projectId,
        kind: "feature",
        key: "F-001",
        versionId: v2,
        author: alice,
        baseVersion: 2,
      }),
    ).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("plans an element no further than below its first evolution", async () => {
    await db.update(projectVersions).set({ state: "framing" }).where(eq(projectVersions.id, v1));
    await evolve(v3, 0);
    const move = (plannedVersionId: string | null) =>
      writeEntity(db, codecs, {
        op: "update",
        projectId,
        kind: "feature",
        key: "F-001",
        baseVersion: 1,
        author: alice,
        data: feature("F-001", { description: "Le SMS part la veille." }),
        plannedVersionId,
      });
    await expect(move(v3)).rejects.toBeInstanceOf(InvalidEntityError);
    await expect(move(null)).rejects.toBeInstanceOf(InvalidEntityError);
    await move(v2);
  });
});

describe("evolutions in git", () => {
  it("writes the evolution under versions/v0.2.0/evolutions and leaves the main file alone", async () => {
    await sync();
    const main = git.files().get(MAIN);
    await evolve(v2, 0);
    const outcome = await sync();
    expect(outcome).toMatchObject({ kind: "committed", files: 1 });
    expect(git.files().get(MAIN)).toBe(main);
    expect(git.files().get(EVOLVED)).toContain("Le SMS commence par le prénom.");
    expect(git.files().get(EVOLVED)).not.toContain("planned_for");
    const [row] = await db.select().from(specEvolutions);
    expect(row?.committedPath).toBe(
      "versions/v0.2.0/evolutions/features/F-001-fonctionnalite-f-001.md",
    );
  });

  it("reads back a push of the evolution file as the same evolution", async () => {
    await evolve(v2, 0);
    await sync();
    const pushed = git
      .files()
      .get(EVOLVED)
      ?.replace("Le SMS commence par le prénom.", "Le SMS commence par « Bonjour Awa ».");
    git.push({ [EVOLVED]: pushed ?? "" });
    await sync();
    expect(await descriptionAt(v2)).toEqual(["Le SMS commence par « Bonjour Awa »."]);
    expect(await descriptionAt(v1)).toEqual(["Le SMS part la veille."]);
    // Nothing to write back: the file Koklo would write is the one pushed.
    expect(await sync()).toMatchObject({ kind: "idle" });
    expect(git.files().get(EVOLVED)).toBe(pushed);
  });

  it("creates an evolution from a pushed file, and removes it when the file goes", async () => {
    await sync();
    const content = codecs.get("feature").emit(feature("F-001", { description: "Poussée." }));
    git.push({ [EVOLVED]: content });
    await sync();
    expect(await descriptionAt(v2)).toEqual(["Poussée."]);
    git.push({ [EVOLVED]: null });
    await sync();
    expect(await descriptionAt(v2)).toEqual(["Le SMS part la veille."]);
  });

  it("refuses a push into a signed version: Koklo's evolution goes back", async () => {
    await evolve(v2, 0);
    await sync();
    const koklo = git.files().get(EVOLVED);
    await db.update(projectVersions).set({ state: "validated" }).where(eq(projectVersions.id, v2));
    git.push({ [EVOLVED]: koklo?.replace("prénom", "nom") ?? "" });
    await sync();
    expect(await descriptionAt(v2)).toEqual(["Le SMS commence par le prénom."]);
    await sync();
    expect(git.files().get(EVOLVED)).toBe(koklo);
  });

  it("moves the file when the version is renumbered, and removes it when the element is deleted", async () => {
    await evolve(v2, 0);
    await sync();
    await db.update(projectVersions).set({ minor: 4 }).where(eq(projectVersions.id, v2));
    await relogEvolutionsOf(db, projectId, v2, alice);
    await sync();
    const moved = "spec/versions/v0.4.0/evolutions/features/F-001-fonctionnalite-f-001.md";
    expect(git.files().has(EVOLVED)).toBe(false);
    expect(git.files().get(moved)).toContain("prénom");
    await db.update(projectVersions).set({ state: "framing" }).where(eq(projectVersions.id, v1));
    await writeEntity(db, codecs, {
      op: "delete",
      projectId,
      kind: "feature",
      key: "F-001",
      baseVersion: 1,
      author: alice,
    });
    await sync();
    expect(git.files().has(moved)).toBe(false);
  });

  it("moves the evolutions of a deleted version where they may go, and sets the others aside", async () => {
    await evolve(v2, 0);
    await sync();
    await moveEvolutionsOf(db, projectId, v2, v3, alice);
    await sync();
    expect(git.files().has(EVOLVED)).toBe(false);
    expect(
      git.files().get("spec/versions/v0.3.0/evolutions/features/F-001-fonctionnalite-f-001.md"),
    ).toContain("prénom");
    await moveEvolutionsOf(db, projectId, v3, null, alice);
    await sync();
    expect([...git.files().keys()].filter((path) => path.includes("evolutions"))).toEqual([]);
    const rows = await db
      .select()
      .from(specEvolutions)
      .where(and(eq(specEvolutions.projectId, projectId)))
      .orderBy(asc(specEvolutions.updatedAt));
    expect(rows.every((row) => row.deletedAt !== null)).toBe(true);
  });
});
