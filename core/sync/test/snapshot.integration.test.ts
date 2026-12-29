import {
  type Database,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
  versionEntities,
} from "@koklo/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  contentFingerprint,
  defaultCodecs,
  elementFingerprint,
  readSnapshot,
  readSpecSnapshot,
  readSpecVersions,
  readVersions,
  resolveProjectVersion,
  signVersion,
  syncProject,
  writeEntity,
  writeEvolution,
  writeVersionsFile,
} from "../src/index.ts";
import { MemoryGit } from "../src/testing/index.ts";
import { alice, createProject, feature, freshDatabase } from "./helpers.ts";

/** KO-605: signing a version copies its content with a fingerprint and folds the next version's evolutions in. */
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
const LATER = "spec/versions/v0.3.0/evolutions/features/F-001-fonctionnalite-f-001.md";

const addVersion = async (minor: number, state: "framing" | "ideas" = "ideas") => {
  const [row] = await db
    .insert(projectVersions)
    .values({ organizationId: "org", projectId, major: 0, minor, patch: 0, title: "", state })
    .returning();
  return row?.id ?? "";
};

const create = (key: string, plannedVersionId: string, description: string) =>
  writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author: alice,
    data: feature(key, { description }),
    plannedVersionId,
  });

const evolve = (versionId: string, description: string) =>
  writeEvolution(db, codecs, {
    op: "upsert",
    projectId,
    kind: "feature",
    key: "F-001",
    versionId,
    author: alice,
    baseVersion: 0,
    data: feature("F-001", { description }),
  });

/** What `versions.approve` does around the signature: the copy and the fold, then the version moves to validated. */
async function sign(versionId: string) {
  const at = new Date("2027-02-09T10:00:00.000Z");
  return db.transaction((tx) =>
    signVersion(tx, codecs, {
      organizationId: "org",
      projectId,
      versionId,
      author: alice,
      at,
      sealed: async ({ fingerprint }) => {
        await tx
          .update(projectVersions)
          .set({ state: "validated", validatedAt: at, fingerprint })
          .where(eq(projectVersions.id, versionId));
        await writeVersionsFile(tx, codecs, projectId, alice);
      },
    }),
  );
}

const descriptionsAt = async (versionId: string) =>
  (await resolveProjectVersion(db, projectId, versionId)).map(
    (element) => `${element.key}: ${(element.data as { description: string }).description}`,
  );

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  git = new MemoryGit({ "README.md": "# demo\n" });
  await sync();
  const [first] = await readVersions(db, projectId);
  v1 = first?.id ?? "";
  v2 = await addVersion(2, "framing");
  v3 = await addVersion(3);
  await create("F-001", v1, "Le SMS part la veille.");
  await create("F-002", v2, "La carte de fidélité.");
});

afterEach(async () => {
  await pool.end();
});

describe("signVersion (KO-605)", () => {
  it("copies the version's content with its fingerprint, and the copy is what the signed version reads", async () => {
    await evolve(v2, "Le SMS commence par le prénom.");
    const signature = await sign(v1);
    const copied = await readSnapshot(db, projectId, v1);
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatchObject({ kind: "feature", key: "F-001" });
    expect((copied[0]?.data as { description: string } | undefined)?.description).toBe(
      "Le SMS part la veille.",
    );
    expect(copied[0]?.fingerprint).toBe(elementFingerprint("feature", "F-001", copied[0]?.data));
    expect(signature).toMatchObject({ elements: 1, folded: 1, next: "0.2.0" });
    expect(signature.fingerprint).toBe(contentFingerprint(copied));
    expect(signature.fingerprint).toMatch(/^[0-9a-f]{64}$/);

    // v0.1.0 still reads as signed; the working copy holds v0.2.0's content.
    expect(await descriptionsAt(v1)).toEqual(["F-001: Le SMS part la veille."]);
    expect(await descriptionsAt(v2)).toEqual([
      "F-001: Le SMS commence par le prénom.",
      "F-002: La carte de fidélité.",
    ]);
    const [working] = await db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
    expect((working?.data as { description: string } | undefined)?.description).toBe(
      "Le SMS commence par le prénom.",
    );
    expect(working?.version).toBe(2);
    // The module's door reads the same copy.
    expect(await readSpecSnapshot(db, projectId, "feature", "v0.1.0")).toMatchObject([
      { key: "F-001", fingerprint: copied[0]?.fingerprint },
    ]);
    expect(await readSpecSnapshot(db, projectId, "feature", "0.2.0")).toEqual([]);
    expect((await readSpecVersions(db, projectId))[0]).toMatchObject({
      number: "0.1.0",
      signed: true,
      signature: { by: null },
    });
  });

  it("folds only the next version's evolution, logs every write, and the sync follows", async () => {
    await evolve(v2, "Le SMS commence par le prénom.");
    await evolve(v3, "Le SMS dit aussi l’heure.");
    await sync();
    expect(git.files().get(EVOLVED)).toContain("Le SMS commence par le prénom.");
    await sign(v1);

    const live = await db
      .select({ versionId: specEvolutions.versionId })
      .from(specEvolutions)
      .where(isNull(specEvolutions.deletedAt));
    expect(live).toEqual([{ versionId: v3 }]);
    expect(await descriptionsAt(v3)).toEqual([
      "F-001: Le SMS dit aussi l’heure.",
      "F-002: La carte de fidélité.",
    ]);
    const logged = await db
      .select({ op: specChanges.op, key: specChanges.key, target: specChanges.targetVersionId })
      .from(specChanges)
      .where(and(eq(specChanges.projectId, projectId), eq(specChanges.key, "F-001")))
      .orderBy(asc(specChanges.id));
    expect(logged.slice(-2)).toEqual([
      { op: "upsert", key: "F-001", target: null },
      { op: "delete", key: "F-001", target: v2 },
    ]);

    // The first commit stops at the signature (KO-606), the next one folds.
    expect(await sync()).toMatchObject({ kind: "committed", more: true });
    expect(git.files().get(MAIN)).toContain("Le SMS part la veille.");
    expect(await sync()).toMatchObject({ kind: "committed", more: false });
    expect(git.files().get(MAIN)).toContain("Le SMS commence par le prénom.");
    expect(git.files().has(EVOLVED)).toBe(false);
    expect(git.files().get(LATER)).toContain("Le SMS dit aussi l’heure.");
  });

  it("writes content.yaml before the fold, and the sync's commit that holds it holds what was signed (KO-606)", async () => {
    // Nothing synced since the change was planned: the signature's own commit still holds v0.1.0's content.
    await evolve(v2, "Le SMS commence par le prénom.");
    const before = await db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
    const signature = await sign(v1);
    const [version] = await db.select().from(projectVersions).where(eq(projectVersions.id, v1));
    expect(version).toMatchObject({ tagState: "pending", tagChangeId: signature.tagChangeId });

    const first = await sync();
    expect(first).toMatchObject({ kind: "committed", more: true });
    const tagged = git.files();
    expect(tagged.get(MAIN)).toContain("Le SMS part la veille.");
    const content = tagged.get("spec/versions/v0.1.0/content.yaml") ?? "";
    expect(content).toContain("version: v0.1.0\n");
    expect(content).toContain(`fingerprint: ${signature.fingerprint}\n`);
    expect(content).toContain("signed_by: Alice\n");
    expect(content).toContain("signed_at: 2027-02-09T10:00:00.000Z\n");
    expect(content).toContain(
      `  - kind: feature\n    id: F-001\n    fingerprint: ${elementFingerprint("feature", "F-001", before[0]?.data)}\n`,
    );
    expect(tagged.get("spec/versions.yaml")).toContain(
      "state: validated\n    signed_at: 2027-02-09T10:00:00.000Z\n",
    );
    // A planned change of a signed element waits for the next commit, which folds it into the main tree.
    expect(tagged.has(EVOLVED)).toBe(false);
    const [logged] = await db
      .select({ sync: specChanges.sync, commitSha: specChanges.commitSha })
      .from(specChanges)
      .where(eq(specChanges.id, signature.tagChangeId));
    expect(logged).toEqual({ sync: "committed", commitSha: git.headSha });

    await sync();
    expect(git.files().get(MAIN)).toContain("Le SMS commence par le prénom.");
    expect(git.files().has(EVOLVED)).toBe(false);
  });

  it("leaves the working copy alone when nothing is planned above, and gives the same fingerprint for the same content", async () => {
    const before = await db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
    const signature = await sign(v1);
    expect(signature).toMatchObject({ elements: 1, folded: 0, next: "0.2.0" });
    const after = await db.select().from(specEntities).where(eq(specEntities.key, "F-001"));
    expect(after[0]?.version).toBe(before[0]?.version);
    expect(signature.fingerprint).toBe(
      contentFingerprint([
        {
          kind: "feature",
          key: "F-001",
          fingerprint: elementFingerprint("feature", "F-001", before[0]?.data),
        },
      ]),
    );
    // v0.2.0 signed next copies both features: its own and v0.1.0's.
    await sign(v2);
    expect(
      (await db.select().from(versionEntities).where(eq(versionEntities.versionId, v2))).map(
        (row) => row.key,
      ),
    ).toEqual(["F-001", "F-002"]);
  });
});
