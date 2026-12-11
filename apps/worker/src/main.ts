import { createDatabase, createPool, runMigrations } from "@koklo/db";
import { defaultCodecs, SYNC_QUEUE, type SyncJob } from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { gitFactoryFromEnv } from "./git-factory.ts";
import { runSync } from "./run-sync.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante");

const pool = createPool(databaseUrl);
const db = createDatabase(pool);
await runMigrations(db);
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

const shutdown = async () => {
  await boss.stop({ graceful: true });
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
