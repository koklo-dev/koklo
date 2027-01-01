import {
  coreSpaces,
  createDatabase,
  createPool,
  type Database,
  type Executor,
  organizations,
  projects,
  runMigrations,
  users,
} from "@koklo/db";
import {
  createFormatter,
  createTranslator,
  defineModule,
  defineOperation,
  kitMessages,
  type OperationContext,
  z,
} from "@koklo/kit";
import { sql } from "drizzle-orm";
import pg from "pg";

/** This package's own database: turbo runs the test suites of several packages at once. */
const BASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
export const TEST_URL = BASE_URL.replace(/\/[^/?]+(\?|$)/, "/koklo_test_events$1");

async function ensureDatabase() {
  const admin = new pg.Client({
    connectionString: BASE_URL.replace(/\/[^/?]+(\?|$)/, "/postgres$1"),
  });
  await admin.connect();
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_events'",
  );
  if (!rowCount) await admin.query("create database koklo_test_events");
  await admin.end();
}

export async function freshDatabase(): Promise<{ db: Database; pool: pg.Pool }> {
  await ensureDatabase();
  const pool = createPool(TEST_URL);
  const db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema if exists pgboss cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
  return { db, pool };
}

export interface Seed {
  readonly organizationId: string;
  readonly spaceId: string;
  readonly projectId: string;
  readonly userId: string;
}

export async function seed(db: Database): Promise<Seed> {
  await db.insert(organizations).values({ id: "org", name: "Acme", slug: "acme" });
  await db.insert(users).values({ id: "u-awa", name: "Awa", email: "awa@example.com" });
  const [space] = await db
    .insert(coreSpaces)
    .values({ organizationId: "org", template: "product" })
    .returning({ id: coreSpaces.id });
  if (!space) throw new Error("space");
  const [project] = await db
    .insert(projects)
    .values({
      organizationId: "org",
      spaceId: space.id,
      name: "Demo",
      repoOwner: "acme",
      repoName: "demo",
    })
    .returning({ id: projects.id });
  if (!project) throw new Error("project");
  return { organizationId: "org", spaceId: space.id, projectId: project.id, userId: "u-awa" };
}

const notWired = () => Promise.reject(new Error("not wired in this test"));

/** A context on the given executor; the ports these tests do not use refuse to work. */
export function contextFor(at: Seed, overrides: Partial<OperationContext> = {}) {
  return (_db: Executor): OperationContext => {
    const kitDb: OperationContext["db"] = {
      select: notWired,
      get: notWired,
      insert: notWired,
      update: notWired,
      delete: notWired,
      transaction: (work) => work(kitDb),
      unscoped: () => kitDb,
      tryLock: () => Promise.resolve(true),
    };
    const noop = () => undefined;
    return {
      actor: { kind: "agent", userId: at.userId, agentId: "claude-code" },
      can: () => Promise.resolve(true),
      organizationId: at.organizationId,
      spaceId: at.spaceId,
      projectId: at.projectId,
      locale: "fr-FR",
      timeZone: "Europe/Paris",
      t: createTranslator([kitMessages]).forLocale("fr-FR"),
      format: createFormatter("fr-FR", "Europe/Paris"),
      db: kitDb,
      call: notWired,
      emit: notWired,
      jobs: { enqueue: () => Promise.resolve(null) },
      storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
      vault: { read: notWired, write: notWired, delete: notWired },
      spec: {
        list: () => Promise.resolve([]),
        keys: () => Promise.resolve([]),
        versions: () => Promise.resolve([]),
        evolutions: () => Promise.resolve([]),
        snapshot: () => Promise.resolve([]),
        file: () => Promise.resolve(null),
        lock: () => Promise.resolve(),
        write: notWired,
      },
      mail: { send: notWired },
      people: { names: notWired, organizationName: notWired, notify: notWired },
      log: { debug: noop, info: noop, warn: noop, error: noop },
      ...overrides,
    };
  };
}

export const Published = z.object({ title: z.string(), version: z.string() });

export const publishIdea = defineOperation({
  id: "idea.publish",
  summary: "Publishes the idea.",
  permission: "idea.write",
  input: z.object({ title: z.string(), fail: z.boolean().default(false) }),
  output: z.object({ version: z.string() }),
  effect: "write",
  async run({ input, ctx }) {
    await ctx.emit("idea.published", { title: input.title, version: "0.1.0" });
    // Fails after emit: the event must vanish with the rest of the action.
    if (input.fail) throw new Error("publishing failed");
    return { version: "0.1.0" };
  },
  log: ({ input, output }) => ({
    key: "idea.log.published",
    params: { title: input.title, version: output.version },
  }),
});

export const readIdea = defineOperation({
  id: "idea.read",
  summary: "Reads the idea.",
  permission: "idea.read",
  input: z.object({ emit: z.boolean().default(false) }),
  output: z.object({ title: z.string() }),
  effect: "read",
  async run({ input, ctx }) {
    if (input.emit) await ctx.emit("idea.published", { title: "x", version: "0" });
    return { title: "Koklo" };
  },
});

export const ideaModule = defineModule({
  id: "idea",
  name: "Idea",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: ["idea.read", "idea.write"],
  operations: [publishIdea, readIdea],
  events: { "idea.published": Published },
});

/** Waits until `check` returns a value, or fails after `timeoutMs`. */
export async function eventually<T>(check: () => Promise<T | undefined>, timeoutMs = 20_000) {
  const start = Date.now();
  for (;;) {
    const value = await check();
    if (value !== undefined) return value;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
