import { parseArgs } from "node:util";
import { createDatabase, createPool, migrationOrder, runMigrations } from "@koklo/db";
import { seedStatesOf } from "@koklo/kit";
import { loadDevEnv } from "../dev-env.ts";
import { enabledModuleIds, installedModules, loadModules } from "../modules.ts";
import { DEMO_PEOPLE_SEED } from "./demo.ts";
import { runSeed, seedRefusal } from "./seed.ts";

/**
 * `pnpm seed [--state <name>]`: resets the database and builds a named state (`default` unless given).
 * `pnpm seed --list` prints the known states. Development and tests only (KO-016).
 */
loadDevEnv();
const { values } = parseArgs({
  options: { state: { type: "string", default: "default" }, list: { type: "boolean" } },
});
// The seed follows the instance: a preview module that is off seeds nothing (`KOKLO_PREVIEW_MODULES`).
const modules = loadModules(installedModules, enabledModuleIds()).modules;

if (values.list) {
  for (const state of seedStatesOf(migrationOrder(modules))) {
    console.log(`${state.name.padEnd(24)} ${state.summary} (${state.owner})`);
  }
  process.exit(0);
}

const refusal = seedRefusal(process.env);
if (refusal) {
  console.error(`pnpm seed empties the database: refused because ${refusal}.`);
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing.");

const pool = createPool(url);
try {
  const db = createDatabase(pool);
  await runMigrations(db, installedModules);
  const result = await runSeed(db, modules, values.state);
  console.log(`Seeded state ${result.state}.`);
  if (result.world) {
    const publicUrl = (process.env.PUBLIC_URL ?? "http://localhost:5173").replace(/\/+$/, "");
    console.log(`\n${result.world.project.name} — sign in as (pnpm dev running):`);
    for (const [key, person] of Object.entries(DEMO_PEOPLE_SEED)) {
      console.log(
        `  ${person.name.padEnd(14)} ${person.role.padEnd(9)} ${publicUrl}/api/dev/sign-in/${key}`,
      );
    }
  }
} finally {
  await pool.end();
}
