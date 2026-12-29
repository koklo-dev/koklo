import {
  coreSpaces,
  createDatabase,
  createPool,
  type Database,
  organizations,
  projects,
  projectVersions,
  runMigrations,
} from "@koklo/db";
import { type GitProvider, GitProviderUnavailableError } from "@koklo/domain";
import { InMemoryGitProvider } from "@koklo/github/testing";
import {
  defaultCodecs,
  PermanentGitError,
  readVersions,
  signVersion,
  writeEntity,
  writeVersionsFile,
} from "@koklo/sync";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { githubSpecGit } from "../src/github-git.ts";
import { runSync } from "../src/run-sync.ts";
import { runVersionTag, TagNotSetError } from "../src/version-tag.ts";

/** KO-606: the `version-tag` job against a fake GitHub (the in-memory provider), which can go down and come back. */
const BASE = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
const URL_OF = (name: string) => BASE.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
const owner = { kind: "organization", login: "atelier" } as const;
const repo = { owner, name: "portail-spec" };
const codecs = defaultCodecs();
const AT = new Date("2027-02-09T10:00:00.000Z");
const marie = { id: "marie", name: "Marie Lefèvre", email: "marie@example.com" };

let pool: ReturnType<typeof createPool>;
let db: Database;
let projectId: string;
let versionId: string;
let inner: InMemoryGitProvider;
let provider: GitProvider;
let down: Set<string>;
let syncs: string[];

beforeAll(async () => {
  const admin = createPool(URL_OF("postgres"));
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_worker_tag'",
  );
  if (!rowCount) await admin.query("create database koklo_test_worker_tag");
  await admin.end();
  pool = createPool(URL_OF("koklo_test_worker_tag"));
  db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
});

afterAll(async () => {
  await pool.end();
});

const gitFor = async () =>
  githubSpecGit({ provider, installation: { id: "42", owner }, repo, branch: "main" });
const deps = () => ({
  db,
  codecs,
  gitFor,
  requestSync: async (id: string) => {
    syncs.push(id);
  },
});
const job = () => ({ projectId, versionId });
const sync = () => runSync({ db, codecs, gitFor, versioned: true }, projectId);
const version = async () =>
  (await db.select().from(projectVersions).where(eq(projectVersions.id, versionId)))[0];

beforeEach(async () => {
  await db.execute(sql`truncate organizations cascade`);
  await db.insert(organizations).values({ id: "org", name: "Atelier Lumière", slug: "atelier" });
  const [space] = await db
    .insert(coreSpaces)
    .values({ organizationId: "org", template: "product" })
    .returning({ id: coreSpaces.id });
  const [project] = await db
    .insert(projects)
    .values({
      organizationId: "org",
      spaceId: space?.id ?? "",
      name: "Portail",
      repoOwner: owner.login,
      repoName: repo.name,
      installationId: 42,
    })
    .returning({ id: projects.id });
  projectId = project?.id ?? "";
  const [first] = await readVersions(db, projectId);
  versionId = first?.id ?? "";

  let ids = 0;
  inner = new InMemoryGitProvider({
    now: () => new Date("2027-02-09T10:00:00.000Z"),
    nextId: () => String(++ids),
  });
  down = new Set();
  syncs = [];
  provider = new Proxy(inner, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof key !== "string" || typeof value !== "function") return value;
      return (...args: unknown[]) =>
        down.has(key)
          ? Promise.reject(new GitProviderUnavailableError({ operation: key }))
          : value.apply(target, args);
    },
  }) as GitProvider;
  await inner.createRepo({
    auth: await inner.authenticate({ installation: { id: "42", owner } }),
    owner,
    name: repo.name,
    visibility: "private",
  });
  await sync();

  await writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: "feature",
    author: marie,
    data: {
      id: "F-001",
      titre: "Réserver",
      statut: "brouillon",
      priorite: "must",
      tables: [],
      endpoints: [],
      ecrans: [],
      roles: [],
      regles: [],
      nfr: [],
      description: "Réserver un créneau.",
      criteres: [],
    },
    plannedVersionId: versionId,
  });
  await db.transaction((tx) =>
    signVersion(tx, codecs, {
      organizationId: "org",
      projectId,
      versionId,
      author: marie,
      at: AT,
      sealed: async ({ fingerprint }) => {
        await tx
          .update(projectVersions)
          .set({ state: "validated", validatedAt: AT, validatedBy: null, fingerprint })
          .where(eq(projectVersions.id, versionId));
        await writeVersionsFile(tx, codecs, projectId, marie);
      },
    }),
  );
});

describe("the version-tag job (KO-606)", () => {
  it("waits for the sync, then sets spec-v0.1.0 on GitHub with its release", async () => {
    await expect(runVersionTag(deps(), job())).rejects.toBeInstanceOf(TagNotSetError);
    expect(syncs).toEqual([projectId]);
    expect(await version()).toMatchObject({ tagState: "pending", tagError: "sync" });

    await sync();
    const outcome = await runVersionTag(deps(), job());
    expect(outcome).toMatchObject({ kind: "set", tag: "spec-v0.1.0", already: false });
    const auth = await inner.authenticate({ installation: { id: "42", owner } });
    const [tag] = await inner.listTags({ auth, repo, prefix: "spec-v" });
    expect(tag?.name).toBe("spec-v0.1.0");
    const files = await inner.listFiles({ auth, repo, ref: "spec-v0.1.0" });
    expect(files.files.map((file) => file.path)).toContain("versions/v0.1.0/content.yaml");
    const made = inner.tagOf(repo, "spec-v0.1.0");
    expect(made.message).toContain("Spec v0.1.0 signed by Marie Lefèvre on 2027-02-09");
    expect(made.release?.body).toContain("Signed by Marie Lefèvre on 2027-02-09.");
    expect(await version()).toMatchObject({ tagState: "set", tagSha: tag?.sha, tagError: null });
    // `versions.yaml` says the tag at the next commit, which the job asked for.
    expect(syncs).toEqual([projectId, projectId]);
  });

  it("GitHub down: pending with the reason, failed after the last try, set once GitHub answers again", async () => {
    await sync();
    down.add("listTags");
    await expect(runVersionTag(deps(), job(), 0)).rejects.toBeInstanceOf(TagNotSetError);
    expect(await version()).toMatchObject({ tagState: "pending", tagError: "unreachable" });
    await expect(runVersionTag(deps(), job(), 12)).rejects.toBeInstanceOf(TagNotSetError);
    expect(await version()).toMatchObject({ tagState: "failed", tagError: "unreachable" });

    down.clear();
    expect(await runVersionTag(deps(), job(), 0)).toMatchObject({ kind: "set" });
    expect(await version()).toMatchObject({ tagState: "set", tagError: null });
  });

  it("a repository Koklo can no longer write to fails the tag at once", async () => {
    await sync();
    const blocked = {
      ...deps(),
      gitFor: () => Promise.reject(new PermanentGitError("access removed")),
    };
    expect(await runVersionTag(blocked, job())).toEqual({ kind: "skipped" });
    expect(await version()).toMatchObject({ tagState: "failed", tagError: "blocked" });
  });
});
