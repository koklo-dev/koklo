import { createKitDatabase, type Database, type Executor, migrationOrder } from "@koklo/db";
import { type AnyModule, type SeedSpec, type SeedWorld, seedPlanOf } from "@koklo/kit";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { sql } from "drizzle-orm";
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
    const spec: SeedSpec = {
      create: async (kind, data) => {
        await writeEntity(tx, codecs, {
          op: "create",
          kind,
          data,
          projectId: world.project.id,
          author,
        });
      },
    };
    for (const step of plan.steps) await step.run({ world, db: kitDb, state, spec });
    return { state, world, steps: plan.steps.map((step) => `${step.moduleId}:${step.label}`) };
  });
}
