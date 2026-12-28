import { type Database, projectSync, specChanges, specEntities, syncConflicts } from "@koklo/db";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { featureCodec } from "../src/codecs.ts";
import {
  defaultCodecs,
  PermanentGitError,
  readSyncStatus,
  resolveConflict,
  syncProject,
  TransientGitError,
  VersionConflictError,
  writeEntity,
} from "../src/index.ts";
import { MemoryGit } from "../src/testing/index.ts";
import { alice, bob, createProject, feature, freshDatabase } from "./helpers.ts";

const codecs = defaultCodecs();
let db: Database;
let pool: pg.Pool;
let projectId: string;
let git: MemoryGit;

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  git = new MemoryGit({ "README.md": "# demo\n" });
  // First pass: the database learns the repository's head (nothing to import).
  await syncProject({ db, codecs, git }, projectId);
});

afterEach(async () => {
  await pool.end();
});

const create = (id: string, author = alice, patch = {}) =>
  writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author,
    data: feature(id, patch),
  });

const update = (id: string, baseVersion: number, patch: Record<string, unknown>, author = alice) =>
  writeEntity(db, codecs, {
    op: "update",
    projectId,
    kind: "feature",
    key: id,
    baseVersion,
    author,
    data: feature(id, patch),
  });

const sync = () => syncProject({ db, codecs, git }, projectId);
const entity = async (key: string) =>
  (
    await db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.projectId, projectId), eq(specEntities.key, key)))
  )[0];
const fileOf = (key: string, title = `Fonctionnalité ${key}`) =>
  `spec/${featureCodec.pathOf(key, { titre: title })}`;

describe("write to the database", () => {
  it("answers without calling GitHub, with the new version", async () => {
    const before = { ...git.calls };
    const result = await create("F-001");
    expect(result.version).toBe(1);
    expect(git.calls).toEqual(before);
    const status = await readSyncStatus(db, projectId);
    expect(status).toMatchObject({ status: "pending", pending: 1 });
  });

  it("refuses a stale version on the same item, but lets another item through", async () => {
    await create("F-001");
    await create("F-002");
    await update("F-001", 1, { titre: "Alice" }, alice);
    await expect(update("F-001", 1, { titre: "Bob" }, bob)).rejects.toBeInstanceOf(
      VersionConflictError,
    );
    await expect(update("F-002", 1, { titre: "Bob" }, bob)).resolves.toMatchObject({ version: 2 });
  });

  it("refuses an invalid value without writing anything", async () => {
    await expect(
      writeEntity(db, codecs, {
        op: "create",
        projectId,
        kind: "feature",
        author: alice,
        data: { id: "X" },
      }),
    ).rejects.toThrow();
    expect(await db.select().from(specChanges)).toHaveLength(0);
  });

  it("stays under 100 ms at the 95th percentile over 200 writes", async () => {
    const durations: number[] = [];
    for (let i = 0; i < 200; i++) {
      const start = performance.now();
      await create(`F-${String(i + 100).padStart(3, "0")}`);
      durations.push(performance.now() - start);
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95)] ?? Infinity;
    console.info(`write: median ${durations[100]?.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
    expect(p95).toBeLessThan(100);
  });
});

describe("grouped synchronization", () => {
  it("a burst of 50 changes gives a single commit", async () => {
    for (let i = 1; i <= 10; i++) await create(`F-${String(i).padStart(3, "0")}`);
    for (let round = 0; round < 4; round++) {
      for (let i = 1; i <= 10; i++) {
        const key = `F-${String(i).padStart(3, "0")}`;
        await update(key, round + 1, { description: `version ${round + 2}` }, i % 2 ? alice : bob);
      }
    }
    const commitsBefore = git.calls.commit;
    const outcome = await sync();
    expect(outcome).toMatchObject({ kind: "committed", changes: 50, files: 10, more: false });
    expect(git.calls.commit - commitsBefore).toBe(1);
    const content = git.files().get(fileOf("F-003"));
    expect(content).toContain("version 5");
    const message = git.commits.get(git.headSha)?.message ?? "";
    expect(message).toContain("Co-authored-by: Alice");
    expect(message).toContain("Co-authored-by: Bob");
    const status = await readSyncStatus(db, projectId);
    expect(status).toMatchObject({ status: "idle", pending: 0, committedSha: git.headSha });
  });

  it("a deletion removes the file", async () => {
    await create("F-001");
    await sync();
    expect(git.files().has(fileOf("F-001"))).toBe(true);
    await writeEntity(db, codecs, {
      op: "delete",
      projectId,
      kind: "feature",
      key: "F-001",
      baseVersion: 1,
      author: alice,
    });
    await sync();
    expect(git.files().has(fileOf("F-001"))).toBe(false);
  });

  it("creating then deleting before the commit writes nothing to git", async () => {
    await create("F-001");
    await writeEntity(db, codecs, {
      op: "delete",
      projectId,
      kind: "feature",
      key: "F-001",
      baseVersion: 1,
      author: alice,
    });
    const commitsBefore = git.calls.commit;
    expect(await sync()).toMatchObject({ kind: "committed", files: 0 });
    expect(git.calls.commit).toBe(commitsBefore);
  });

  it("nothing pending: no commit", async () => {
    expect(await sync()).toEqual({ kind: "idle" });
  });
});

describe("changes made outside Koklo", () => {
  it("an existing repository is imported on the first pass", async () => {
    const other = new MemoryGit({
      "spec/features/F-010-import.md": featureCodec.emit(feature("F-010", { titre: "Import" })),
    });
    const otherProject = await createProject(db, "spec", "other");
    await syncProject({ db, codecs, git: other }, otherProject);
    const [row] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.projectId, otherProject));
    expect(row).toMatchObject({ key: "F-010", path: "features/F-010-import.md" });
    expect(row?.data).toMatchObject({ titre: "Import" });
  });

  it("an item changed only on GitHub takes GitHub's value", async () => {
    await create("F-001");
    await sync();
    const readsBefore = git.calls.readFile;
    git.push({ [fileOf("F-001")]: featureCodec.emit(feature("F-001", { priorite: "could" })) });
    await sync();
    expect((await entity("F-001"))?.data).toMatchObject({ priorite: "could" });
    expect((await entity("F-001"))?.version).toBe(2);
    expect(git.calls.readFile - readsBefore).toBe(1);
  });

  it("merges two different fields and commits the result", async () => {
    await create("F-001");
    await sync();
    git.push({ [fileOf("F-001")]: featureCodec.emit(feature("F-001", { priorite: "could" })) });
    await update("F-001", 1, { description: "Écrit dans Koklo." });
    const outcome = await sync();
    expect(outcome.kind).toBe("committed");
    const content = git.files().get(fileOf("F-001")) ?? "";
    expect(content).toContain("Écrit dans Koklo.");
    expect(content).toContain("could");
    expect(await db.select().from(syncConflicts)).toHaveLength(0);
  });

  it('same field on both sides: conflict, then "keep Koklo"', async () => {
    await create("F-001");
    await sync();
    git.push({ [fileOf("F-001")]: featureCodec.emit(feature("F-001", { description: "GitHub" })) });
    await update("F-001", 1, { description: "Koklo" });
    await sync();
    const [conflict] = await db.select().from(syncConflicts);
    expect(conflict).toMatchObject({ fields: ["description"] });
    expect((await entity("F-001"))?.data).toMatchObject({ description: "Koklo" });
    expect(git.files().get(fileOf("F-001"))).toContain("GitHub");
    expect(await readSyncStatus(db, projectId)).toMatchObject({ conflicts: 1, pending: 0 });

    await resolveConflict(db, {
      projectId,
      conflictId: conflict?.id ?? "",
      choice: "ours",
      author: alice,
    });
    await sync();
    expect(git.files().get(fileOf("F-001"))).toContain("Koklo");
    expect(await readSyncStatus(db, projectId)).toMatchObject({
      conflicts: 0,
      pending: 0,
      status: "idle",
    });
  });

  it('conflict resolved with "keep GitHub"', async () => {
    await create("F-001");
    await sync();
    git.push({ [fileOf("F-001")]: featureCodec.emit(feature("F-001", { description: "GitHub" })) });
    await update("F-001", 1, { description: "Koklo" });
    await sync();
    const [conflict] = await db.select().from(syncConflicts);
    await resolveConflict(db, {
      projectId,
      conflictId: conflict?.id ?? "",
      choice: "theirs",
      author: alice,
    });
    expect((await entity("F-001"))?.data).toMatchObject({ description: "GitHub" });
    const commitsBefore = git.calls.commit;
    expect(await sync()).toEqual({ kind: "idle" });
    expect(git.calls.commit).toBe(commitsBefore);
  });

  it("the branch moves between reading the head and the commit: import then commit", async () => {
    await create("F-001");
    await create("F-002");
    await sync();
    await update("F-001", 1, { description: "Koklo" });
    const original = git.commit.bind(git);
    let pushed = false;
    git.commit = async (request) => {
      if (!pushed) {
        pushed = true;
        git.push({ [fileOf("F-002")]: featureCodec.emit(feature("F-002", { priorite: "wont" })) });
      }
      return original(request);
    };
    expect((await sync()).kind).toBe("committed");
    expect(git.files().get(fileOf("F-001"))).toContain("Koklo");
    expect((await entity("F-002"))?.data).toMatchObject({ priorite: "wont" });
  });
});

describe("failures and recovery", () => {
  it("transient failure: retry scheduled, nothing is undone", async () => {
    await create("F-001");
    git.failures.push({ op: "commit", error: new TransientGitError("GitHub répond 502") });
    const outcome = await sync();
    expect(outcome).toMatchObject({ kind: "retry", delayMs: 5_000 });
    expect(await readSyncStatus(db, projectId)).toMatchObject({
      status: "retrying",
      pending: 1,
      lastError: "GitHub répond 502",
    });
    expect((await entity("F-001"))?.data).toMatchObject({ titre: "Fonctionnalité F-001" });
    expect((await sync()).kind).toBe("committed");
    expect(await readSyncStatus(db, projectId)).toMatchObject({ status: "idle", lastError: null });
  });

  it("the delays increase on each failure", async () => {
    await create("F-001");
    const delays: number[] = [];
    for (let i = 0; i < 3; i++) {
      git.failures.push({ op: "head", error: new TransientGitError("réseau") });
      const outcome = await sync();
      if (outcome.kind === "retry") delays.push(outcome.delayMs);
    }
    expect(delays).toEqual([5_000, 15_000, 60_000]);
  });

  it("lasting failure: synchronization blocked, writing goes on", async () => {
    await create("F-001");
    git.failures.push({
      op: "head",
      error: new PermanentGitError("Application GitHub retirée du dépôt"),
    });
    expect(await sync()).toMatchObject({ kind: "blocked" });
    expect(await readSyncStatus(db, projectId)).toMatchObject({ status: "blocked" });
    await expect(update("F-001", 1, { titre: "Encore" })).resolves.toMatchObject({ version: 2 });
    expect((await sync()).kind).toBe("committed");
  });

  it("worker stopped right after the commit: finalized without a second commit", async () => {
    await create("F-001");
    git.failures.push({ op: "commit", error: new Error("worker tué"), afterWrite: true });
    expect((await sync()).kind).toBe("retry");
    const [state] = await db.select().from(projectSync).where(eq(projectSync.projectId, projectId));
    expect(state?.inflight).not.toBeNull();
    const commitsBefore = git.calls.commit;
    const headBefore = git.headSha;
    expect(await sync()).toEqual({ kind: "idle" });
    expect(git.calls.commit).toBe(commitsBefore);
    expect(git.headSha).toBe(headBefore);
    const changes = await db.select().from(specChanges);
    expect(
      changes.every((change) => change.sync === "committed" && change.commitSha === headBefore),
    ).toBe(true);
  });
});

describe("a published idea version is frozen (KO-203)", () => {
  const version = {
    number: 1,
    publishedAt: "2026-02-02T10:15:00.000Z",
    pages: [{ id: "besoin", version: 2, contentMd: "Réserver en ligne." }],
  };
  const versionFile = "spec/idea/versions/1.yaml";
  const codec = codecs.get("idea-version");
  const publish = async () => {
    await writeEntity(db, codecs, {
      op: "create",
      projectId,
      kind: "idea-version",
      author: alice,
      data: version,
    });
    await sync();
  };

  it("does not apply a push that rewrites it: a conflict is recorded and Koklo's text stays", async () => {
    await publish();
    expect(git.files().get(versionFile)).toBe(codec.emit(version, "0.1.0"));
    git.push({
      [versionFile]: codec.emit({
        ...version,
        pages: [{ id: "besoin", version: 2, contentMd: "Forged." }],
      }),
    });
    await sync();
    expect((await entity("1"))?.data).toEqual(version);
    expect((await entity("1"))?.version).toBe(1);
    const [conflict] = await db.select().from(syncConflicts);
    expect(conflict).toMatchObject({ fields: ["*"] });
    expect(await readSyncStatus(db, projectId)).toMatchObject({ conflicts: 1 });

    // "Keep Koklo" writes the frozen text back over the pushed one.
    await resolveConflict(db, {
      projectId,
      conflictId: conflict?.id ?? "",
      choice: "ours",
      author: alice,
    });
    await sync();
    expect(git.files().get(versionFile)).toBe(codec.emit(version, "0.1.0"));
    expect(await readSyncStatus(db, projectId)).toMatchObject({ conflicts: 0 });
  });

  it("does not apply the deletion of its file either", async () => {
    await publish();
    git.push({ [versionFile]: null });
    await sync();
    expect((await entity("1"))?.deletedAt).toBeNull();
    expect(await db.select().from(syncConflicts)).toHaveLength(1);
  });
});
