import { formatVersion, isSigned, parseVersion } from "@koklo/contract";
import {
  createKitDatabase,
  type Database,
  type Executor,
  migrationOrder,
  projectVersions,
  versionDeliverables,
} from "@koklo/db";
import { type AnyModule, type SeedSpec, type SeedWorld, seedPlanOf } from "@koklo/kit";
import {
  defaultCodecs,
  readVersions,
  writeEntity,
  writeEvolution,
  writeVersionsFile,
} from "@koklo/sync";
import { eq, sql } from "drizzle-orm";
import { seedWorld } from "./demo.ts";

/**
 * `pnpm seed` empties the database. It refuses anywhere but on a developer's machine or in tests: `NODE_ENV` must not
 * be `production` and `APP_ENV` must be `development` or `test` (KO-016).
 */
export function seedRefusal(env: NodeJS.ProcessEnv): string | undefined {
  if (env.NODE_ENV === "production") return "NODE_ENV is production";
  const appEnv = env.APP_ENV ?? "development";
  if (appEnv !== "development" && appEnv !== "test") return `APP_ENV is ${appEnv}`;
  return undefined;
}

/** Empties every table of the core and of the modules; migrations (schema `drizzle`) and queues are kept. */
export async function resetDatabase(db: Executor): Promise<void> {
  const rows = await db.execute<{ name: string }>(
    sql`select quote_ident(tablename) as name from pg_tables where schemaname = 'public' order by tablename`,
  );
  if (rows.rows.length === 0) return;
  const tables = rows.rows.map((row) => `public.${row.name}`).join(", ");
  await db.execute(sql.raw(`truncate table ${tables} restart identity cascade`));
}

export interface SeedResult {
  readonly state: string;
  /** `undefined` for `empty`. */
  readonly world: SeedWorld | undefined;
  /** The module steps that ran, `module:label`. */
  readonly steps: readonly string[];
}

/**
 * Resets the database, then builds the named state: the demo world, each module's seed in dependency order, then the
 * states from `default` down to the one asked for. All in one transaction: a failing module seed leaves the database
 * as it was. Running it twice gives the same data (fixed ids), which the tests check.
 */
export async function runSeed(
  db: Database,
  modules: readonly AnyModule[],
  state = "default",
): Promise<SeedResult> {
  const plan = seedPlanOf(migrationOrder(modules), state);
  return db.transaction(async (tx) => {
    await resetDatabase(tx);
    if (!plan.world) return { state, world: undefined, steps: [] };
    const world = await seedWorld(tx);
    const kitDb = createKitDatabase(tx, {
      organizationId: world.organizationId,
      spaceId: world.spaces.product,
      spaces: "organization",
    });
    const author = world.people.awa;
    const codecs = defaultCodecs();
    // Spec elements go through `writeEntity`, as on the three doors: the codec validates them, the worker commits them.
    const projectId = world.project.id;
    /** The id of one of the demo project's versions, by its number (`0.2.0`). */
    const versionId = async (number: string) => {
      const found = (await readVersions(tx, projectId)).find(
        (row) => formatVersion(row) === number,
      );
      if (!found) throw new Error(`The demo project has no version ${number}`);
      return found.id;
    };
    const spec: SeedSpec = {
      create: async (kind, data, plannedFor) => {
        await writeEntity(tx, codecs, {
          op: "create",
          kind,
          data,
          projectId,
          author,
          ...(plannedFor === undefined
            ? {}
            : { plannedVersionId: plannedFor === null ? null : await versionId(plannedFor) }),
        });
      },
      // Opened, or moved to another state when it exists: a seed plans its elements, then signs the version.
      version: async (number, state) => {
        const parsed = parseVersion(number);
        if (!parsed) throw new Error(`${number} is no version number`);
        const signed = isSigned(state) ? { validatedAt: new Date() } : {};
        const existing = (await readVersions(tx, projectId)).find(
          (row) => formatVersion(row) === number,
        );
        if (existing) {
          await tx
            .update(projectVersions)
            .set({ state, ...signed })
            .where(eq(projectVersions.id, existing.id));
        } else {
          await tx.insert(projectVersions).values({
            organizationId: world.organizationId,
            projectId,
            ...parsed,
            state,
            ...signed,
          });
        }
        await writeVersionsFile(tx, codecs, projectId, author);
      },
      evolve: async (kind, key, version, data) => {
        await writeEvolution(tx, codecs, {
          op: "upsert",
          projectId,
          kind,
          key,
          versionId: await versionId(version),
          author,
          baseVersion: 0,
          data,
        });
      },
      deliverable: async (number, deliverable, settled, at) => {
        await tx.insert(versionDeliverables).values({
          versionId: await versionId(number),
          organizationId: world.organizationId,
          deliverable: deliverable as (typeof versionDeliverables.$inferInsert)["deliverable"],
          state: settled,
          changedBy: author.id,
          changedAt: new Date(at),
        });
      },
    };
    for (const step of plan.steps) await step.run({ world, db: kitDb, state, spec });
    return { state, world, steps: plan.steps.map((step) => `${step.moduleId}:${step.label}`) };
  });
}
