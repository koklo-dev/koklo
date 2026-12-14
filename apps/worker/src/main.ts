import { createDatabase, createPool, runMigrations } from "@koklo/db";
import { eventCatalogOf, startSubscriptionWorker } from "@koklo/events";
import { defaultCodecs, SYNC_QUEUE, type SyncJob } from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { gitFactoryFromEnv } from "./git-factory.ts";
import { installedModules, loadModules } from "./modules.ts";
import { runSync } from "./run-sync.ts";
import { jsonLogger, loadSubscriptionContext } from "./subscription-context.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante");

// Before touching the database: an invalid module manifest must stop the worker with a readable list of issues.
const modules = loadModules();
const pool = createPool(databaseUrl);
const db = createDatabase(pool);
await runMigrations(db, installedModules);
const codecs = defaultCodecs();
const gitFor = gitFactoryFromEnv();

const boss = new PgBoss(databaseUrl);
boss.on("error", (error) => console.error("pg-boss", error));
await boss.start();
await boss.createQueue(SYNC_QUEUE, { policy: "stately" }).catch(() => undefined);

await boss.work<SyncJob>(
  SYNC_QUEUE,
  { pollingIntervalSeconds: 0.5, localConcurrency: 4 },
  async ([job]) => {
    if (!job) return;
    const { projectId } = job.data;
    const started = Date.now();
    const outcome = await runSync({ db, codecs, gitFor }, projectId);
    console.log(
      JSON.stringify({ msg: "sync", projectId, outcome: outcome.kind, ms: Date.now() - started }),
    );
    if (outcome.kind === "retry") {
      await boss.send(
        SYNC_QUEUE,
        { projectId },
        { singletonKey: projectId, startAfter: Math.ceil(outcome.delayMs / 1000) },
      );
    } else if (outcome.kind === "committed" && outcome.more) {
      await boss.send(SYNC_QUEUE, { projectId }, { singletonKey: projectId });
    }
  },
);
console.log("Worker de synchronisation prêt");

// Module events (KO-007): each subscriber has its own queue, 5 tries, then the delivery is marked failed.
const subscriptions = await startSubscriptionWorker({
  db,
  boss,
  catalog: eventCatalogOf(modules),
  contextFor: loadSubscriptionContext,
  log: jsonLogger,
  databaseUrl,
});

const shutdown = async () => {
  await subscriptions.stop();
  await boss.stop({ graceful: true });
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
