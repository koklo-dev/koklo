import { createDatabase, createPool } from "./client.ts";
import { runMigrations } from "./migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manquante");
const pool = createPool(url);
await runMigrations(createDatabase(pool));
await pool.end();
console.log("migrations appliquées");
