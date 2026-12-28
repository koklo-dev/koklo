import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  coreSpaces,
  createDatabase,
  createPool,
  type Database,
  invitations,
  organizations,
  projectClientInvitations,
  projectCreations,
  projects,
  runMigrations,
  users,
} from "@koklo/db";
import {
  GitAuthExpiredError,
  type GitProvider,
  GitProviderUnavailableError,
  RepoCreationForbiddenError,
} from "@koklo/domain";
import { InMemoryGitProvider } from "@koklo/github/testing";
import { readCreation } from "@koklo/sync";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { githubRepositoryHost } from "../src/github-host.ts";
import { localRepositoryHost, localRepositoryPath } from "../src/local-host.ts";
import { createProjectRepository } from "../src/project-creation.ts";
import type { RepositoryHost } from "../src/repository-host.ts";

const exec = promisify(execFile);

/** Its own database: the packages' tests run in parallel. */
const BASE = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
const URL_OF = (name: string) => BASE.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);

let pool: ReturnType<typeof createPool>;
let db: Database;
let root: string;

beforeAll(async () => {
  const admin = createPool(URL_OF("postgres"));
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_worker'",
  );
  if (!rowCount) await admin.query("create database koklo_test_worker");
  await admin.end();
  pool = createPool(URL_OF("koklo_test_worker"));
  db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
});

afterAll(async () => {
  await pool.end();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "koklo-creation-"));
  await db.execute(sql`truncate organizations, users cascade`);
  await db
    .insert(organizations)
    .values({ id: "org", name: "Atelier Lumière", slug: "atelier-lumiere" });
  await db
    .insert(users)
    .values({ id: "awa", name: "Awa Diallo", email: "awa@example.com", emailVerified: true });
});

/** A project the API has just created: the row, its creation record and nothing else. */
async function newProject(
  over: {
    mode?: "create" | "link";
    description?: string | null;
    installationId?: number | null;
    repoName?: string;
    specPath?: string | null;
  } = {},
): Promise<string> {
  const [space] = await db
    .insert(coreSpaces)
    .values({ organizationId: "org", template: "product" })
    .returning({ id: coreSpaces.id });
  const [row] = await db
    .insert(projects)
    .values({
      organizationId: "org",
      spaceId: space?.id ?? "",
      name: "Portail de réservation",
      description: over.description === undefined ? "Un portail de réservation." : over.description,
      repoOwner: "atelier-lumiere",
      repoName: over.repoName ?? "portail-de-reservation",
      branch: "main",
      specPath: over.specPath ?? null,
      installationId: over.installationId ?? null,
    })
    .returning({ id: projects.id });
  if (!row) throw new Error("project");
  await db.insert(projectCreations).values({
    projectId: row.id,
    mode: over.mode ?? "create",
    createdBy: "awa",
    clientName: "Marie Lefèvre",
    clientEmail: "marie@salon-lumiere.fr",
  });
  // The API invites her when it makes the project (KO-304): by the time the worker runs, the invitation is there.
  await db.insert(invitations).values({
    id: `inv-${row.id}`,
    organizationId: "org",
    email: "marie@salon-lumiere.fr",
    role: "client",
    status: "pending",
    expiresAt: new Date(Date.now() + 86_400_000),
    inviterId: "awa",
  });
  await db.insert(projectClientInvitations).values({
    invitationId: `inv-${row.id}`,
    organizationId: "org",
    projectId: row.id,
    name: "Marie Lefèvre",
    company: "Salon Lumière",
  });
  return row.id;
}

const deps = (host: RepositoryHost, synced: string[] = []) => ({
  db,
  host,
  requestSync: async (id: string) => {
    synced.push(id);
  },
  now: () => new Date("2026-02-02T10:00:00.000Z"),
});

describe("creating a project's repository with GIT_MODE=local (KO-106)", () => {
  it("with framing previewed, lays the spec down in format 3 with its version (KO-401)", async () => {
    const id = await newProject();
    const host = localRepositoryHost(root);
    expect(await createProjectRepository({ ...deps(host), versioned: true }, id)).toBe("done");
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    const show = async (file: string) =>
      (await exec("git", ["--git-dir", path, "show", `main:${file}`])).stdout;
    expect(await show("koklo.project.yaml")).toContain("spec_version: 3\n");
    expect(await show("versions.yaml")).toBe(
      'versions:\n  - number: v0.1.0\n    title: ""\n    goal: ""\n    state: framing\n',
    );
  });

  it("creates a bare repository under the git root, lays down the spec and the idea, then asks for the sync", async () => {
    const id = await newProject();
    const synced: string[] = [];
    const outcome = await createProjectRepository(deps(localRepositoryHost(root), synced), id);

    expect(outcome).toBe("done");
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    await stat(path);
    expect(
      (await exec("git", ["--git-dir", path, "rev-parse", "--is-bare-repository"])).stdout,
    ).toBe("true\n");
    const files = (await exec("git", ["--git-dir", path, "ls-tree", "-r", "--name-only", "main"]))
      .stdout;
    expect(files).toContain("koklo.project.yaml");
    expect(files).toContain("idea/besoin.md");
    const need = (await exec("git", ["--git-dir", path, "show", "main:idea/besoin.md"])).stdout;
    expect(need).toContain("Un portail de réservation.");
    expect(need).toContain("Awa Diallo");
    expect(synced).toEqual([id]);

    // Framing off: the repository is v0.1.0's, without versions.yaml and in format 2.
    expect(files).not.toContain("versions.yaml");
    const manifest = (await exec("git", ["--git-dir", path, "show", "main:koklo.project.yaml"]))
      .stdout;
    expect(manifest).toBe(
      'projet: "portail-de-reservation"\norganisation: "atelier-lumiere"\nspec_version: 2\nextends: []\nrepos: []\n',
    );

    const status = await readCreation(db, id);
    expect(status).toMatchObject({
      state: "done",
      steps: [
        { id: "project", state: "done" },
        { id: "repository", state: "done" },
        { id: "spec", state: "done" },
        { id: "client", state: "done" },
      ],
      failure: null,
    });
  });

  it("writes nothing of the idea when no sentence was given, and the spec under the folder of a linked project", async () => {
    const id = await newProject({ mode: "link", description: null, specPath: "spec" });
    await createProjectRepository(deps(localRepositoryHost(root)), id);
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    const files = (await exec("git", ["--git-dir", path, "ls-tree", "-r", "--name-only", "main"]))
      .stdout;
    expect(files).toContain("spec/koklo.project.yaml");
    expect(files).not.toContain("idea/");
  });

  it("is safe to run twice: a repository that already holds the spec is left as it is", async () => {
    const id = await newProject();
    const host = localRepositoryHost(root);
    await createProjectRepository(deps(host), id);
    await db
      .update(projectCreations)
      .set({ repository: "waiting", spec: "waiting" })
      .where(eq(projectCreations.projectId, id));
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    const before = (await exec("git", ["--git-dir", path, "rev-list", "--count", "main"])).stdout;
    expect(await createProjectRepository(deps(host), id)).toBe("done");
    expect((await exec("git", ["--git-dir", path, "rev-list", "--count", "main"])).stdout).toBe(
      before,
    );
  });

  it("names the idea's contributor Koklo when the author has no name, and writes the spec in the project's language", async () => {
    // Someone who signed up with an e-mail address has an empty name until she gives one.
    await db.update(users).set({ name: "  " }).where(eq(users.id, "awa"));
    const id = await newProject();
    await db.update(projects).set({ contentLocale: "en" }).where(eq(projects.id, id));
    await createProjectRepository(deps(localRepositoryHost(root)), id);
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    const show = async (file: string) =>
      (await exec("git", ["--git-dir", path, "show", `main:${file}`])).stdout;
    expect(await show("idea/besoin.md")).toContain("Koklo");
    expect(await show("README.md")).toContain("Specification repository managed by Koklo");
  });

  it("writes the spec's texts in French for a French project", async () => {
    const id = await newProject();
    await db.update(projects).set({ contentLocale: "fr" }).where(eq(projects.id, id));
    await createProjectRepository(deps(localRepositoryHost(root)), id);
    const path = localRepositoryPath(root, "atelier-lumiere", "portail-de-reservation");
    const readme = (await exec("git", ["--git-dir", path, "show", "main:README.md"])).stdout;
    expect(readme).toContain("Dépôt de spécification géré par Koklo");
  });

  it("does nothing for a project that has no creation record", async () => {
    expect(
      await createProjectRepository(deps(localRepositoryHost(root)), crypto.randomUUID()),
    ).toBe("nothing");
  });
});

/** GitHub as a test double: the in-memory provider, which can go down and come back, and counts what it was asked. */
function outage() {
  let ids = 0;
  const inner = new InMemoryGitProvider({
    now: () => new Date("2026-02-02T10:00:00.000Z"),
    nextId: () => String(++ids),
  });
  const state = { down: new Set<string>(), calls: [] as string[] };
  const provider = new Proxy(inner, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof key !== "string" || typeof value !== "function") return value;
      return (...args: unknown[]) => {
        state.calls.push(key);
        if (state.down.has(key)) {
          return Promise.reject(new GitProviderUnavailableError({ operation: key }));
        }
        return value.apply(target, args);
      };
    },
  }) as GitProvider;
  return { provider, state, inner };
}

describe("a GitHub outage while a project is created (KO-106)", () => {
  it("flags the repository step, keeps the project and what was typed, and a retry creates it once", async () => {
    const { provider, state } = outage();
    const id = await newProject({ installationId: 42 });
    const host = githubRepositoryHost({ provider });

    state.down.add("createRepo");
    expect(await createProjectRepository(deps(host), id)).toBe("failed");
    expect(await readCreation(db, id)).toMatchObject({
      state: "failed",
      failure: { step: "repository", code: "unavailable" },
      steps: [
        { id: "project", state: "done" },
        { id: "repository", state: "failed" },
        { id: "spec", state: "waiting" },
        { id: "client", state: "waiting" },
      ],
      client: { name: "Marie Lefèvre", email: "marie@salon-lumiere.fr" },
    });
    const [kept] = await db.select().from(projects).where(eq(projects.id, id));
    expect(kept).toMatchObject({
      name: "Portail de réservation",
      description: "Un portail de réservation.",
    });

    state.down.clear();
    const synced: string[] = [];
    expect(await createProjectRepository(deps(host, synced), id)).toBe("done");
    expect(state.calls.filter((call) => call === "createRepo")).toHaveLength(2);
    expect(await readCreation(db, id)).toMatchObject({ state: "done", failure: null });
    expect(synced).toEqual([id]);
  });

  it("flags only the spec step when the repository was made, and does not make it twice", async () => {
    const { provider, state, inner } = outage();
    const id = await newProject({ installationId: 42 });
    const host = githubRepositoryHost({ provider });

    state.down.add("writeCommit");
    expect(await createProjectRepository(deps(host), id)).toBe("failed");
    expect(await readCreation(db, id)).toMatchObject({
      failure: { step: "spec", code: "unavailable" },
      steps: [
        { id: "project", state: "done" },
        { id: "repository", state: "done" },
        { id: "spec", state: "failed" },
        { id: "client", state: "waiting" },
      ],
    });

    state.down.clear();
    expect(await createProjectRepository(deps(host), id)).toBe("done");
    expect(state.calls.filter((call) => call === "createRepo")).toHaveLength(1);
    const files = await inner.listFiles({
      auth: await inner.authenticate({
        installation: { id: "42", owner: { kind: "organization", login: "atelier-lumiere" } },
      }),
      repo: {
        owner: { kind: "organization", login: "atelier-lumiere" },
        name: "portail-de-reservation",
      },
      ref: "main",
    });
    expect(files.files.map((file) => file.path)).toEqual(
      expect.arrayContaining(["koklo.project.yaml", "idea/besoin.md"]),
    );
  });

  it("takes another name when GitHub already holds this one, and the project follows it", async () => {
    const { provider, inner } = outage();
    const owner = { kind: "organization", login: "atelier-lumiere" } as const;
    const auth = await inner.authenticate({ installation: { id: "42", owner } });
    await inner.createRepo({ auth, owner, name: "portail-de-reservation", visibility: "private" });
    const id = await newProject({ installationId: 42 });
    expect(await createProjectRepository(deps(githubRepositoryHost({ provider })), id)).toBe(
      "done",
    );
    const [row] = await db.select().from(projects).where(eq(projects.id, id));
    expect(row?.repoName).toBe("portail-de-reservation-2");
  });

  it("adopts the untouched repository an earlier run made before it crashed, and numbers nothing", async () => {
    const { provider, inner } = outage();
    const owner = { kind: "organization", login: "atelier-lumiere" } as const;
    const auth = await inner.authenticate({ installation: { id: "42", owner } });
    // The earlier run: GitHub made the repository, the job died before writing that down.
    await inner.createRepo({ auth, owner, name: "portail-de-reservation", visibility: "private" });
    const id = await newProject({ installationId: 42 });
    await db
      .update(projectCreations)
      .set({ attempts: 1, repository: "running" })
      .where(eq(projectCreations.projectId, id));
    expect(await createProjectRepository(deps(githubRepositoryHost({ provider })), id)).toBe(
      "done",
    );
    const [row] = await db.select().from(projects).where(eq(projects.id, id));
    expect(row?.repoName).toBe("portail-de-reservation");
    expect(
      (
        await inner.listFiles({
          auth,
          repo: { owner, name: "portail-de-reservation" },
          ref: "main",
        })
      ).files.map((file) => file.path),
    ).toContain("koklo.project.yaml");
    await expect(
      inner.getRepo({ auth, repo: { owner, name: "portail-de-reservation-2" } }),
    ).rejects.toThrow();
  });

  it("never adopts a repository that holds files, and skips a name another project holds", async () => {
    const { provider, inner } = outage();
    const owner = { kind: "organization", login: "atelier-lumiere" } as const;
    const auth = await inner.authenticate({ installation: { id: "42", owner } });
    await inner.createRepo({ auth, owner, name: "portail-de-reservation", visibility: "private" });
    await inner.writeCommit({
      auth,
      repo: { owner, name: "portail-de-reservation" },
      branch: "main",
      files: [{ path: "README.md", content: "someone's" }],
      author: { name: "x", email: "x@example.com" },
      message: "init",
    });
    // Another project already holds the second name.
    await newProject({ repoName: "portail-de-reservation-2" });
    const id = await newProject({ installationId: 42 });
    await db
      .update(projectCreations)
      .set({ attempts: 1 })
      .where(eq(projectCreations.projectId, id));
    expect(await createProjectRepository(deps(githubRepositoryHost({ provider })), id)).toBe(
      "done",
    );
    const [row] = await db.select().from(projects).where(eq(projects.id, id));
    expect(row?.repoName).toBe("portail-de-reservation-3");
  });

  it("says the access was refused when GitHub does not let Koklo create the repository", async () => {
    const { provider } = outage();
    const refusing = {
      authenticate: provider.authenticate.bind(provider),
      createRepo: () =>
        Promise.reject(
          new RepoCreationForbiddenError({
            operation: "createRepo",
            owner: { kind: "organization", login: "atelier-lumiere" },
            reason: "resource-not-accessible",
          }),
        ),
    } as unknown as GitProvider;
    const id = await newProject({ installationId: 42 });
    expect(
      await createProjectRepository(deps(githubRepositoryHost({ provider: refusing })), id),
    ).toBe("failed");
    expect(await readCreation(db, id)).toMatchObject({
      failure: { step: "repository", code: "refused" },
    });
  });

  it("tells the organization when GitHub refuses the installation a token", async () => {
    const told: number[] = [];
    const expired = {
      authenticate: () =>
        Promise.reject(
          new GitAuthExpiredError({
            operation: "authenticate",
            kind: "installation",
            refreshable: false,
          }),
        ),
    } as unknown as GitProvider;
    const host = githubRepositoryHost({
      provider: expired,
      onTokenExpired: async (installation) => {
        told.push(installation.installationId);
      },
    });
    const id = await newProject({ installationId: 42 });
    expect(await createProjectRepository(deps(host), id)).toBe("failed");
    expect(told).toEqual([42]);
    expect(await readCreation(db, id)).toMatchObject({
      failure: { step: "repository", code: "refused" },
    });
  });

  it("says a linked repository is missing when GitHub does not know it", async () => {
    const { provider } = outage();
    const id = await newProject({ installationId: 42, mode: "link", repoName: "nowhere" });
    expect(await createProjectRepository(deps(githubRepositoryHost({ provider })), id)).toBe(
      "failed",
    );
    expect(await readCreation(db, id)).toMatchObject({
      failure: { step: "repository", code: "missing" },
    });
  });
});
