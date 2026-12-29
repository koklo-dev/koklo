import {
  type Database,
  projectVersions,
  specChanges,
  specEntities,
  syncConflicts,
  users,
  versionFollows,
} from "@koklo/db";
import { emitFeatureMarkdown, FeatureSchema } from "@koklo/schema";
import { and, asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultCodecs,
  InvalidEntityError,
  readVersions,
  resolveConflict,
  resolveProjectVersion,
  syncProject,
  VERSIONS_KIND,
  writeEntity,
  writeVersionsFile,
} from "../src/index.ts";
import { MemoryGit } from "../src/testing/index.ts";
import { alice, createProject, feature, freshDatabase } from "./helpers.ts";

/** KO-401: `planned_for` in element files, `versions.yaml`, and where an element is planned. */
const codecs = defaultCodecs();
let db: Database;
let pool: pg.Pool;
let projectId: string;
let git: MemoryGit;
let v1: string;
let v2: string;

const sync = () => syncProject({ db, codecs, git, versioned: true }, projectId);
const FILE = "spec/features/F-001-fonctionnalite-f-001.md";
const file = () => git.files().get(FILE) ?? "";

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  git = new MemoryGit({ "README.md": "# demo\n" });
  await sync();
  const [first] = await readVersions(db, projectId);
  v1 = first?.id ?? "";
  const [second] = await db
    .insert(projectVersions)
    .values({ organizationId: "org", projectId, major: 0, minor: 2, patch: 0, title: "Payer" })
    .returning();
  v2 = second?.id ?? "";
});

afterEach(async () => {
  await pool.end();
});

const create = (patch: { plannedVersionId?: string | null } = {}) =>
  writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author: alice,
    data: feature("F-001"),
    ...patch,
  });

const update = (
  baseVersion: number,
  patch: { plannedVersionId?: string | null; retiredInVersionId?: string | null },
  data: Record<string, unknown> = {},
) =>
  writeEntity(db, codecs, {
    op: "update",
    projectId,
    kind: "feature",
    key: "F-001",
    baseVersion,
    author: alice,
    data: feature("F-001", data),
    ...patch,
  });

const stored = async () => {
  const [row] = await db
    .select()
    .from(specEntities)
    .where(and(eq(specEntities.projectId, projectId), eq(specEntities.key, "F-001")));
  return row!;
};

const contentOf = async (versionId: string) =>
  (await resolveProjectVersion(db, projectId, versionId)).map((element) => element.key);

describe("planning an element", () => {
  it("plans a new one for the current version and writes planned_for in its file", async () => {
    await create();
    expect((await stored()).plannedVersionId).toBe(v1);
    await sync();
    expect(file()).toContain("planned_for: v0.1.0\n---\n");
  });

  it("moves it as a logged change: v0.1.0 no longer holds it, v0.2.0 does, and git says so", async () => {
    await create();
    await sync();
    await update(1, { plannedVersionId: v2 });
    expect(await contentOf(v1)).toEqual([]);
    expect(await contentOf(v2)).toEqual(["F-001"]);
    const changes = await db.select().from(specChanges).orderBy(asc(specChanges.id));
    expect(changes.at(-1)?.before).toMatchObject({ planned_for: "0.1.0" });
    expect(changes.at(-1)?.after).toMatchObject({ planned_for: "0.2.0" });
    await sync();
    expect(file()).toContain("planned_for: v0.2.0\n");

    await update(2, { plannedVersionId: null });
    expect(await contentOf(v2)).toEqual([]);
    await sync();
    expect(file()).toContain("planned_for:\n---\n");
  });

  it("plans a new one for the version its author's desktop follows, unless the client signed it (KO-603)", async () => {
    await db.insert(users).values({ id: alice.id, name: alice.name, email: alice.email });
    await db
      .insert(versionFollows)
      .values({ userId: alice.id, organizationId: "org", projectId, versionId: v2 });
    await create();
    expect((await stored()).plannedVersionId).toBe(v2);
    // Asked explicitly, it goes where it is told.
    await db.delete(specEntities);
    await create({ plannedVersionId: v1 });
    expect((await stored()).plannedVersionId).toBe(v1);
    // A followed version the client signed takes nothing new: the current one does.
    await db.delete(specEntities);
    await db.update(projectVersions).set({ state: "validated" }).where(eq(projectVersions.id, v2));
    await create();
    expect((await stored()).plannedVersionId).toBe(v1);
  });

  it("retires it from a version on, lower versions keeping it", async () => {
    await create();
    await update(1, { retiredInVersionId: v2 });
    expect(await contentOf(v1)).toEqual(["F-001"]);
    expect(await contentOf(v2)).toEqual([]);
  });

  it("never touches a signed version, and takes only the project's versions", async () => {
    await create();
    await db.update(projectVersions).set({ state: "validated" }).where(eq(projectVersions.id, v1));
    await expect(update(1, { plannedVersionId: v2 })).rejects.toBeInstanceOf(InvalidEntityError);
    await expect(
      update(1, { retiredInVersionId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toBeInstanceOf(InvalidEntityError);
  });
});

describe("planned_for pushed from git", () => {
  const write = (plannedFor: string | null | undefined, patch: Record<string, unknown> = {}) =>
    codecs.get("feature").emit(feature("F-001", patch), plannedFor);

  it("reads a file without planned_for as planned for the first version", async () => {
    git.push({ [FILE]: write(undefined) });
    await sync();
    expect((await stored()).plannedVersionId).toBe(v1);
    expect((await stored()).data).not.toHaveProperty("planned_for");
  });

  it("plans a new file as it says, and follows a push that moves it", async () => {
    git.push({ [FILE]: write("0.2.0") });
    await sync();
    expect((await stored()).plannedVersionId).toBe(v2);
    git.push({ [FILE]: write(null) });
    await sync();
    expect((await stored()).plannedVersionId).toBeNull();
    expect((await stored()).data).not.toHaveProperty("planned_for");
    git.push({ [FILE]: write(undefined) });
    await sync();
    expect((await stored()).plannedVersionId).toBe(v1);
  });

  it("does not import a file that names a version the project does not have", async () => {
    git.push({ [FILE]: write("9.0.0") });
    await sync();
    expect(await db.select().from(specEntities)).toEqual([]);
  });

  it("keeps a move the team has not committed yet when a push changes another field", async () => {
    await create();
    await sync();
    await update(1, { plannedVersionId: v2 });
    git.push({ [FILE]: write("0.1.0", { priorite: "could" }) });
    await sync();
    const entity = await stored();
    expect(entity.plannedVersionId).toBe(v2);
    expect(entity.data).toMatchObject({ priorite: "could" });
    expect(file()).toContain("priorite: could");
    expect(file()).toContain("planned_for: v0.2.0");
  });

  it.each([
    ["ours", "v0.2.0"],
    ["theirs", null],
  ] as const)(
    "is a conflict when both sides moved it; keeping %s gives %s",
    async (choice, kept) => {
      await create();
      await sync();
      await update(1, { plannedVersionId: v2 });
      git.push({ [FILE]: write(null) });
      await sync();
      const [conflict] = await db.select().from(syncConflicts);
      expect(conflict?.fields).toEqual(["planned_for"]);
      await resolveConflict(db, {
        projectId,
        conflictId: conflict!.id,
        choice,
        author: alice,
      });
      await sync();
      const entity = await stored();
      expect(entity.plannedVersionId).toBe(kept === null ? null : v2);
      expect(entity.data).not.toHaveProperty("planned_for");
      expect(file()).toContain(kept === null ? "planned_for:\n" : `planned_for: ${kept}\n`);
    },
  );
});

describe("versions.yaml", () => {
  const writeVersions = () =>
    db.transaction((tx) => writeVersionsFile(tx, codecs, projectId, alice));
  const yaml = () => git.files().get("spec/versions.yaml") ?? "";

  it("lists the project's versions, planned for none, and follows their changes", async () => {
    await writeVersions();
    await sync();
    expect(yaml()).toContain("- number: v0.1.0\n");
    expect(yaml()).toContain("- number: v0.2.0\n    title: Payer\n");
    expect(yaml()).not.toContain("planned_for");
    const [entity] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.kind, VERSIONS_KIND));
    expect(entity?.plannedVersionId).toBeNull();

    await db.update(projectVersions).set({ title: "Régler" }).where(eq(projectVersions.id, v2));
    await writeVersions();
    await sync();
    expect(yaml()).toContain("title: Régler");
  });

  it("is written over when a push changes or removes it: the database is the source", async () => {
    await writeVersions();
    await sync();
    const ours = yaml();
    for (const theirs of ["versions: []\n", null]) {
      git.push({ "spec/versions.yaml": theirs });
      await sync();
      expect(yaml()).toBe(ours);
    }
    expect(await db.select().from(syncConflicts)).toEqual([]);
  });

  it("is not imported from a repository Koklo has not written it to", async () => {
    git.push({ "spec/versions.yaml": "versions:\n  - number: v7.0.0\n" });
    await sync();
    expect(await db.select().from(specEntities)).toEqual([]);
  });
});

describe("framing off: the repository is written as v0.1.0 wrote it", () => {
  const off = () => syncProject({ db, codecs, git }, projectId);
  const v010 = (patch: Record<string, unknown> = {}) =>
    emitFeatureMarkdown(FeatureSchema.parse(feature("F-001", patch)));
  const MANIFEST = "spec/koklo.project.yaml";
  const manifest = 'projet: "p"\norganisation: "o"\nspec_version: 2\n';

  it("commits a feature edit byte for byte as v0.1.0, and no versions.yaml", async () => {
    git.push({ [MANIFEST]: manifest });
    await off();
    await create();
    await off();
    expect(file()).toBe(v010());
    await update(1, {}, { priorite: "could" });
    await off();
    expect(file()).toBe(v010({ priorite: "could" }));
    expect(git.files().get(MANIFEST)).toBe(manifest);
    expect(git.files().has("spec/versions.yaml")).toBe(false);
  });

  it("reads past a pushed planned_for, and leaves versions.yaml alone", async () => {
    git.push({
      [FILE]: codecs.get("feature").emit(feature("F-001"), "9.0.0"),
      "spec/versions.yaml": "versions: []\n",
    });
    await off();
    expect((await stored()).plannedVersionId).toBe(v1);
    await update(1, {}, { priorite: "could" });
    await off();
    expect(file()).toBe(v010({ priorite: "could" }));
    expect(git.files().get("spec/versions.yaml")).toBe("versions: []\n");
  });
});

describe("framing turned on for a format 2 repository", () => {
  const MANIFEST = "spec/koklo.project.yaml";
  const manifest = 'projet: "p"\norganisation: "o"\nspec_version: 2\nextends: []\n';

  it("moves it to format 3 with the next commit: manifest and versions.yaml", async () => {
    git.push({ [MANIFEST]: manifest });
    await sync();
    expect(git.files().get(MANIFEST)).toBe(manifest);
    await create();
    expect(await sync()).toMatchObject({ kind: "committed", more: false });
    expect(git.files().get(MANIFEST)).toBe(manifest.replace("spec_version: 2", "spec_version: 3"));
    expect(git.files().get("spec/versions.yaml")).toContain("- number: v0.1.0\n");
    expect(file()).toContain("planned_for: v0.1.0\n");
    expect(await sync()).toMatchObject({ kind: "idle" });
  });

  it("leaves a format 1 repository's manifest alone", async () => {
    const old = 'projet: "p"\norganisation: "o"\n';
    git.push({ [MANIFEST]: old });
    await sync();
    await create();
    await sync();
    expect(git.files().get(MANIFEST)).toBe(old);
    expect(git.files().has("spec/versions.yaml")).toBe(false);
  });
});

describe("what is planned (KO-401)", () => {
  const page = {
    id: "besoin",
    title: "Le besoin",
    status: "draft",
    required: true,
    origin: "user",
    updatedAt: "2026-02-02",
    contributors: ["Alice"],
    contentMd: "Un portail.\n",
  };
  const write = (plannedVersionId?: string | null) =>
    writeEntity(db, codecs, {
      op: "create",
      projectId,
      kind: "idea-page",
      author: alice,
      data: page,
      ...(plannedVersionId === undefined ? {} : { plannedVersionId }),
    });

  it("is not the idea: its pages have no version and no planned_for", async () => {
    await expect(write(v1)).rejects.toBeInstanceOf(InvalidEntityError);
    await write();
    await sync();
    const [entity] = await db.select().from(specEntities).where(eq(specEntities.key, "besoin"));
    expect(entity?.plannedVersionId).toBeNull();
    expect(git.files().get("spec/idea/besoin.md")).not.toContain("planned_for");
  });

  it("keeps a new element in Later when asked to", async () => {
    await create({ plannedVersionId: null });
    expect((await stored()).plannedVersionId).toBeNull();
  });
});
