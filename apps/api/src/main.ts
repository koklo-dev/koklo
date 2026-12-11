import { serve } from "@hono/node-server";
import { createDatabase, createPool, runMigrations } from "@koklo/db";
import { defaultCodecs, SYNC_DEBOUNCE_SECONDS, SYNC_QUEUE } from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { devActorOf } from "./dev-actor.ts";
import { EventHub } from "./event-hub.ts";

const config = readConfig();
const pool = createPool(config.databaseUrl);
const db = createDatabase(pool);
await runMigrations(db);

const boss = new PgBoss(config.databaseUrl);
await boss.start();
await boss.createQueue(SYNC_QUEUE, { policy: "stately" }).catch(() => undefined);

const hub = new EventHub(config.databaseUrl);
await hub.start();

const app = createApp({
  db,
  codecs: defaultCodecs(),
  hub,
  webhookSecret: config.webhookSecret,
  actorOf: devActorOf(config.appEnv),
  requestSync: async (projectId, options) => {
    const id = await boss.send(
      SYNC_QUEUE,
      { projectId },
      { singletonKey: projectId, startAfter: options?.immediate ? 0 : SYNC_DEBOUNCE_SECONDS },
    );
    if (id !== null) return true;
    // Une tâche attend déjà (regroupement en cours ou nouvel essai planifié) : on l'avance si c'est demandé.
    if (options?.immediate) {
      await boss
        .update(SYNC_QUEUE, undefined, { singletonKey: projectId, startAfter: new Date() })
        .catch(() => undefined);
    }
    return true;
  },
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`API Koklo sur http://localhost:${info.port}`);
});

const shutdown = async () => {
  server.close();
  await hub.stop();
  await boss.stop();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
