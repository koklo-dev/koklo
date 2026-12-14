import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as accessSchema from "./access-schema.ts";
import * as agentsSchema from "./agents-schema.ts";
import * as authSchema from "./auth-schema.ts";
import * as eventsSchema from "./events-schema.ts";
import * as specSchema from "./schema.ts";

const schema = {
  ...authSchema,
  ...accessSchema,
  ...agentsSchema,
  ...specSchema,
  ...eventsSchema,
};

export type Database = NodePgDatabase<typeof schema>;
/** Base ou transaction en cours : les fonctions d'écriture acceptent les deux. */
export type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export function createPool(url: string): pg.Pool {
  return new pg.Pool({ connectionString: url, max: 10 });
}

export function createDatabase(pool: pg.Pool): Database {
  return drizzle(pool, { schema });
}
