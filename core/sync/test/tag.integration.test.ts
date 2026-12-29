import { type Database, projectVersions } from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultCodecs,
  readVersions,
  recordTagFailure,
  signVersion,
  syncProject,
  TransientGitError,
  tagsToSet,
  tagVersion,
  writeEntity,
  writeEvolution,
  writeVersionsFile,
} from "../src/index.ts";
import { MemoryGit } from "../src/testing/index.ts";
import { alice, createProject, feature, freshDatabase } from "./helpers.ts";

/** KO-606: the tag `spec-vX.Y.Z` goes on the commit that holds the signature, never moved, set again safely. */
const codecs = defaultCodecs();
let db: Database;
let pool: pg.Pool;
let projectId: string;
let git: MemoryGit;
let v1: string;
let v2: string;

const sync = () => syncProject({ db, codecs, git, versioned: true }, projectId);
const tag = () => tagVersion({ db, codecs, git }, { projectId, versionId: v1 });
const MAIN = "spec/features/F-001-fonctionnalite-f-001.md";
const AT = new Date("2027-02-09T10:00:00.000Z");

const version = async (id: string) =>
  (await db.select().from(projectVersions).where(eq(projectVersions.id, id)))[0];

async function sign(versionId: string) {
  return db.transaction((tx) =>
    signVersion(tx, codecs, {
      organizationId: "org",
      projectId,
      versionId,
      author: { ...alice, name: "Marie Lefèvre" },
      at: AT,
      sealed: async ({ fingerprint }) => {
        await tx
          .update(projectVersions)
          .set({ state: "validated", validatedAt: AT, fingerprint })
          .where(eq(projectVersions.id, versionId));
        await writeVersionsFile(tx, codecs, projectId, alice);
      },
    }),
  );
}

/** Syncs until nothing is left, as the worker does while a commit says there is more. */
async function syncAll() {
  for (let round = 0; round < 5; round++) {
    const outcome = await sync();
    if (outcome.kind !== "committed" || !outcome.more) return;
  }
}

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  git = new MemoryGit({ "README.md": "# demo\n" });
  await sync();
  const [first] = await readVersions(db, projectId);
  v1 = first?.id ?? "";
  await db
    .update(projectVersions)
    .set({ title: "Réserver", goal: "Réserver et payer en ligne." })
    .where(eq(projectVersions.id, v1));
  const [second] = await db
    .insert(projectVersions)
    .values({ organizationId: "org", projectId, major: 0, minor: 2, patch: 0, state: "framing" })
    .returning();
  v2 = second?.id ?? "";
  await writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author: alice,
    data: feature("F-001", { description: "Le SMS part la veille." }),
    plannedVersionId: v1,
  });
  await writeEvolution(db, codecs, {
    op: "upsert",
    projectId,
    kind: "feature",
    key: "F-001",
    versionId: v2,
    author: alice,
    baseVersion: 0,
    data: feature("F-001", { description: "Le SMS commence par le prénom." }),
  });
});

afterEach(async () => {
  await pool.end();
});

describe("tagVersion (KO-606)", () => {
  it("waits for the sync, then sets spec-v0.1.0 on the commit that holds content.yaml, with its release", async () => {
    const signature = await sign(v1);
    expect(await tag()).toEqual({ kind: "waiting" });
    expect(git.calls.tags).toBe(0);

    await syncAll();
    const outcome = await tag();
    const tagged = git.tagged.get("spec-v0.1.0");
    expect(outcome).toMatchObject({ kind: "set", tag: "spec-v0.1.0", already: false });
    // The tagged commit holds what Marie signed and its content.yaml; the head has moved on to v0.2.0's content.
    const files = git.files(tagged?.sha);
    expect(files.get("spec/versions/v0.1.0/content.yaml")).toContain(
      `fingerprint: ${signature.fingerprint}`,
    );
    expect(files.get(MAIN)).toContain("Le SMS part la veille.");
    expect(git.files().get(MAIN)).toContain("Le SMS commence par le prénom.");
    expect(tagged?.message).toBe(
      `Spec v0.1.0 signed by Marie Lefèvre on 2027-02-09\n\nFingerprint: ${signature.fingerprint}\n`,
    );
    const release = git.releases.get("spec-v0.1.0");
    expect(release?.name).toBe("v0.1.0 · Réserver");
    expect(release?.body).toContain("Réserver et payer en ligne.");
    expect(release?.body).toContain("Signed by Marie Lefèvre on 2027-02-09.");
    expect(release?.body).toContain("Content: 1 element\n- feature: 1");
    expect(release?.body).toContain("`spec/versions/v0.1.0/content.yaml`");

    expect(await version(v1)).toMatchObject({
      tagState: "set",
      tagSha: tagged?.sha,
      tagError: null,
      handTagSha: null,
    });
    // versions.yaml says the tag at the next commit.
    await syncAll();
    expect(git.files().get("spec/versions.yaml")).toContain("tag: spec-v0.1.0\n");
    expect(await tagsToSet(db, projectId)).toEqual([]);
  });

  it("runs again without moving anything: a tag already on the commit is Koklo's, the release stays", async () => {
    await sign(v1);
    await syncAll();
    // The tag went on, then the worker stopped before writing it down.
    git.failures.push({ op: "createRelease", error: new TransientGitError("GitHub is down") });
    await expect(tag()).rejects.toThrow("GitHub is down");
    expect(git.tagged.has("spec-v0.1.0")).toBe(true);
    expect((await version(v1))?.tagState).toBe("pending");

    expect(await tag()).toMatchObject({ kind: "set", already: true });
    expect(await tag()).toMatchObject({ kind: "set", already: true });
    expect(git.calls.createTag).toBe(1);
    expect(git.releases.size).toBe(1);
  });

  it("GitHub down: the tag stays pending with the reason, failed once no try is left, and is queued again", async () => {
    await sign(v1);
    await syncAll();
    git.failures.push({ op: "tags", error: new TransientGitError("GitHub is down") });
    await expect(tag()).rejects.toThrow("GitHub is down");
    await recordTagFailure(db, v1, { error: "GitHub is down", final: false });
    expect(await version(v1)).toMatchObject({ tagState: "pending", tagError: "GitHub is down" });
    await recordTagFailure(db, v1, { error: "GitHub is down", final: true });
    expect(await version(v1)).toMatchObject({ tagState: "failed" });
    // The next commit of the sync queues it again; this time it goes through.
    expect(await tagsToSet(db, projectId)).toEqual([v1]);
    expect(await tag()).toMatchObject({ kind: "set" });
    expect(await version(v1)).toMatchObject({ tagState: "set", tagError: null });
    // A late failure report never undoes a tag that is set.
    await recordTagFailure(db, v1, { error: "late", final: true });
    expect((await version(v1))?.tagState).toBe("set");
  });

  it("never moves a spec-v tag set by hand: its own name taken fails, another version's is reported", async () => {
    await sign(v1);
    await syncAll();
    const first = git.commits.keys().next().value as string;
    git.tagByHand("spec-v0.1.0", first);
    git.tagByHand("spec-v0.2.0");
    expect(await tag()).toEqual({ kind: "taken", tag: "spec-v0.1.0", sha: first });
    expect(git.tagged.get("spec-v0.1.0")?.sha).toBe(first);
    expect(await version(v1)).toMatchObject({
      tagState: "failed",
      tagError: "taken",
      handTagSha: first,
    });
    expect((await version(v2))?.handTagSha).toBe(git.headSha);
  });

  it("skips a version that is not signed", async () => {
    expect(await tag()).toEqual({ kind: "skipped" });
  });
});
