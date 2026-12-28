import { previewModulesOf } from "@koklo/contract";
import { createDatabase, createPool, runMigrations } from "@koklo/db";
import {
  clearGithubTokenExpired,
  eventCatalogOf,
  markGithubTokenExpired,
  startSubscriptionWorker,
} from "@koklo/events";
import { MAIL_QUEUE, mailTransportFromEnv, startMailWorker } from "@koklo/mail";
import {
  CREATION_QUEUE,
  type CreationJob,
  defaultCodecs,
  SYNC_QUEUE,
  type SyncJob,
} from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { gitFactoryFromEnv, repositoryHostFromEnv } from "./git-factory.ts";
import { inJobSpan } from "./job-tracing.ts";
import { logger } from "./logger.ts";
import { installedMessages, installedModules, loadModules } from "./modules.ts";
import { createProjectRepository } from "./project-creation.ts";
import { startRetention } from "./retention.ts";
import { runSync } from "./run-sync.ts";
import { jsonLogger, loadSubscriptionContext } from "./subscription-context.ts";
import { startTelemetry } from "./telemetry.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante");
// Traces leave the process only when OTEL_EXPORTER_OTLP_ENDPOINT is set (KO-017).
const telemetry = startTelemetry("koklo-worker");

// Before touching the database: an invalid module manifest must stop the worker with a readable list of issues.
const modules = loadModules();
const pool = createPool(databaseUrl);
const db = createDatabase(pool);
await runMigrations(db, installedModules);
const codecs = defaultCodecs();
// Repositories are written in format 3 (versions) only while framing is previewed (KO-401).
const previewed = previewModulesOf(process.env.KOKLO_PREVIEW_MODULES);
const versioned = previewed.includes("framing");
const functional = previewed.includes("functional");
const gitFor = gitFactoryFromEnv(process.env, {
  onTokenExpired: async (installation) => {
    if (await markGithubTokenExpired(db, installation)) {
      logger.warn(installation, "the GitHub installation lost its access");
    }
  },
  onTokenWorking: async (installation) => {
    if (await clearGithubTokenExpired(db, installation)) {
      logger.info(installation, "the GitHub installation works again");
    }
  },
});

const host = repositoryHostFromEnv(process.env, {
  onTokenExpired: async (installation) => {
    if (await markGithubTokenExpired(db, installation)) {
      logger.warn(installation, "the GitHub installation lost its access");
    }
  },
});

const boss = new PgBoss(databaseUrl);
boss.on("error", (error) => logger.error({ error: String(error) }, "pg-boss error"));
await boss.start();
await boss.createQueue(SYNC_QUEUE, { policy: "stately" }).catch(() => undefined);
await boss.createQueue(CREATION_QUEUE, { policy: "stately" }).catch(() => undefined);

await boss.work<SyncJob>(
  SYNC_QUEUE,
  { pollingIntervalSeconds: 0.5, localConcurrency: 4 },
  async ([job]) => {
    if (!job) return;
    const { projectId } = job.data;
    const traced = { queue: SYNC_QUEUE, id: job.id, retryCount: job.retryCount };
    const attributes = { "koklo.project_id": projectId };
    const started = Date.now();
    const outcome = await inJobSpan({ ...traced, attributes }, () =>
      runSync({ db, codecs, gitFor, versioned, functional }, projectId),
    );
    logger.info({ projectId, outcome: outcome.kind, ms: Date.now() - started }, "sync");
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
logger.info("sync worker ready");

// Project creation (KO-106): the repository and the initial spec, never inside a request. A failed step is written in
// the database for the screen (the retry button queues the job again), so the job itself ends normally.
await boss.work<CreationJob>(CREATION_QUEUE, { pollingIntervalSeconds: 0.5 }, async ([job]) => {
  if (!job) return;
  const { projectId } = job.data;
  const traced = { queue: CREATION_QUEUE, id: job.id, retryCount: job.retryCount };
  const outcome = await inJobSpan(
    { ...traced, attributes: { "koklo.project_id": projectId } },
    () =>
      createProjectRepository(
        {
          db,
          host,
          versioned,
          requestSync: async (id) => {
            await boss.send(SYNC_QUEUE, { projectId: id }, { singletonKey: id });
          },
          log: (entry) => logger.info(entry, "project creation step"),
        },
        projectId,
      ),
  );
  logger.info({ projectId, outcome }, "project creation");
});
logger.info("project creation worker ready");

// Retention (KO-027): expired sessions, email codes, invitations and export archives go once a day.
await startRetention(boss, db);

// Emails (KO-108): the API queues them, this sends them over SMTP (`KOKLO_SMTP_URL`). A mail server that is down fails
// the job, and pg-boss tries again later (8 tries over about two hours), so the action that asked for it never waited.
await startMailWorker(boss, {
  db,
  transport: mailTransportFromEnv(),
  log: jsonLogger,
  catalogs: installedMessages,
  around: (job, run) => inJobSpan({ queue: MAIL_QUEUE, ...job }, run),
});
logger.info("mail worker ready");

// Module events (KO-007): each subscriber has its own queue, 5 tries, then the delivery is marked failed.
const subscriptions = await startSubscriptionWorker({
  db,
  boss,
  catalog: eventCatalogOf(modules),
  contextFor: loadSubscriptionContext,
  log: jsonLogger,
  aroundJob: ({ subscriptionId, ...job }, run) =>
    inJobSpan({ ...job, attributes: { "koklo.subscription": subscriptionId } }, run),
  databaseUrl,
});

const shutdown = async () => {
  await subscriptions.stop();
  await boss.stop({ graceful: true });
  await pool.end();
  await telemetry?.shutdown();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
