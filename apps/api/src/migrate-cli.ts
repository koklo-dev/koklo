import { createDatabase, createPool, runMigrations } from "@koklo/db";
import { installedModules, loadModules } from "./modules.ts";

/** `pnpm db:migrate`: the core's migrations, then each installed module's, in dependency order (KO-008). */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing.");
loadModules();
const pool = createPool(url);
await runMigrations(createDatabase(pool), installedModules);
await pool.end();
console.log("Migrations applied.");
