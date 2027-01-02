import { isModuleEnabled, previewModulesOf } from "@koklo/contract";
import { createAccess, createDatabase, createPool, projects, runMigrations } from "@koklo/db";
import type { LlmProvider } from "@koklo/domain";
import {
  clearGithubTokenExpired,
  eventCatalogOf,
  markGithubTokenExpired,
  startSubscriptionWorker,
} from "@koklo/events";
import { PROPOSAL_QUEUE, PROPOSAL_QUEUE_OPTIONS, type ProposalJob } from "@koklo/functional";
import { keyRingFromEnv, keyRingOf, parseEncryptionKey } from "@koklo/github";
import { createAccessPolicy, createTranslator, kitMessages } from "@koklo/kit";
import { llmModeOf } from "@koklo/llm";
import { MAIL_QUEUE, mailTransportFromEnv, startMailWorker } from "@koklo/mail";
import {
  CHECK_RUN_QUEUE,
  CHECK_RUN_QUEUE_OPTIONS,
  type CheckRunJob,
  CREATION_QUEUE,
  type CreationJob,
  defaultCodecs,
  SYNC_QUEUE,
  type SyncJob,
  tagsToSet,
  VERSION_TAG_QUEUE,
  VERSION_TAG_QUEUE_OPTIONS,
  type VersionTagJob,
} from "@koklo/sync";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { runCheckRun } from "./check-run.ts";
import { budgetFromEnv, runFunctionalJob } from "./functional-run.ts";
import { gitFactoryFromEnv, repositoryHostFromEnv } from "./git-factory.ts";
import { inJobSpan } from "./job-tracing.ts";
import { logger } from "./logger.ts";
import { installedMessages, installedModules, loadModules } from "./modules.ts";
import { createProjectRepository } from "./project-creation.ts";
import { startRetention } from "./retention.ts";
import { runSync } from "./run-sync.ts";
import { jsonLogger, loadSubscriptionContext } from "./subscription-context.ts";
import { startTelemetry } from "./telemetry.ts";
import { runVersionTag } from "./version-tag.ts";

export interface WorkerOptions {
  /** The simulated AI (`KOKLO_LLM=fake`), given by the development stack: shipped code never imports a fake. */
  readonly llm?: LlmProvider;
}

/** The worker: its queues, their handlers, and a clean stop on a signal. */
export async function startWorker(options: WorkerOptions = {}): Promise<void> {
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
  // A module's spec files are synchronized only while it is on (KO-1301): the preview modules listed here, and every
  // module that is no preview module (none declares spec files yet).
  const modulesOn = installedModules
    .map((module) => module.id)
    .filter((id) => isModuleEnabled(id, previewed));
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
  await boss.createQueue(VERSION_TAG_QUEUE, VERSION_TAG_QUEUE_OPTIONS).catch(() => undefined);
  /** One waiting tag job per version: a signature, then each commit while its tag is still to set, ask for it. */
  const requestTag = (job: VersionTagJob) =>
    boss.send(VERSION_TAG_QUEUE, job, { singletonKey: job.versionId });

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
        runSync({ db, codecs, gitFor, versioned, modules: modulesOn }, projectId),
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
      // A commit that holds a signature lets its tag be set (KO-606), also one that failed while GitHub was down.
      if (outcome.kind === "committed") {
        for (const versionId of await tagsToSet(db, projectId)) {
          await requestTag({ projectId, versionId });
        }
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

  // The tag of a signed version on the spec repository (KO-606): `spec-vX.Y.Z` on the commit that holds what the
  // client signed, and its release. A try that cannot set it yet throws, and pg-boss tries again with backoff.
  await boss.work<VersionTagJob>(
    VERSION_TAG_QUEUE,
    { pollingIntervalSeconds: 1 },
    async ([job]) => {
      if (!job) return;
      const { projectId, versionId } = job.data;
      const traced = { queue: VERSION_TAG_QUEUE, id: job.id, retryCount: job.retryCount };
      const attributes = { "koklo.project_id": projectId, "koklo.version_id": versionId };
      const outcome = await inJobSpan({ ...traced, attributes }, () =>
        runVersionTag(
          {
            db,
            codecs,
            gitFor,
            requestSync: (id) =>
              boss.send(SYNC_QUEUE, { projectId: id }, { singletonKey: id, startAfter: 0 }),
          },
          job.data,
          job.retryCount,
        ),
      );
      logger.info({ projectId, versionId, outcome: outcome.kind }, "version tag");
    },
  );
  logger.info("version tag worker ready");

  // The check runs modules publish on a project's commits (KO-1011: Acceptance's `koklo/version`), in the project's
  // content language. A GitHub that does not answer fails the try, and pg-boss tries again with backoff.
  await boss.createQueue(CHECK_RUN_QUEUE, CHECK_RUN_QUEUE_OPTIONS).catch(() => undefined);
  const translator = createTranslator([kitMessages, ...installedMessages]);
  await boss.work<CheckRunJob>(CHECK_RUN_QUEUE, { pollingIntervalSeconds: 1 }, async ([job]) => {
    if (!job) return;
    const { projectId, name } = job.data;
    const traced = { queue: CHECK_RUN_QUEUE, id: job.id, retryCount: job.retryCount };
    const outcome = await inJobSpan(
      { ...traced, attributes: { "koklo.project_id": projectId } },
      () =>
        runCheckRun(
          {
            gitFor,
            translator,
            projectOf: async (id) =>
              (await db.select().from(projects).where(eq(projects.id, id)))[0],
          },
          job.data,
        ),
    );
    // The commit and repository too: an operator (and the acceptance journey, KO-1013) reads which commit got which state.
    logger.info(
      {
        projectId,
        name,
        repository: job.data.repository,
        sha: job.data.sha,
        state: job.data.state,
        outcome: outcome.kind,
      },
      "check run",
    );
  });
  logger.info("check run worker ready");

  // Koklo's proposals of the Functional spec (KO-405): group by group, within the organization's key and budget. With
  // `KOKLO_LLM=fake` and no simulated AI given (only the development stack gives one), no real key is ever used.
  if (modulesOn.includes("functional")) {
    const fake = llmModeOf(process.env) === "fake";
    const key = process.env.KOKLO_ENCRYPTION_KEY?.trim() || undefined;
    const deps = {
      db,
      codecs,
      requestSync: (projectId: string) =>
        boss.send(SYNC_QUEUE, { projectId }, { singletonKey: projectId }),
      llm: options.llm,
      cipher:
        fake && !options.llm
          ? null
          : keyRingOf({
              encryptionKeyring: keyRingFromEnv(
                key === undefined ? undefined : parseEncryptionKey(key),
                process.env.KOKLO_ENCRYPTION_KEY_VERSION?.trim() || undefined,
                process.env.KOKLO_ENCRYPTION_KEYS_PREVIOUS?.trim() || undefined,
              ),
            }),
      budget: budgetFromEnv(db, process.env),
      access: createAccess(db, createAccessPolicy({ modules })),
    };
    await boss.createQueue(PROPOSAL_QUEUE, PROPOSAL_QUEUE_OPTIONS).catch(() => undefined);
    await boss.work<ProposalJob>(
      PROPOSAL_QUEUE,
      { pollingIntervalSeconds: 0.5, localConcurrency: 2 },
      async ([job]) => {
        if (!job) return;
        const traced = { queue: PROPOSAL_QUEUE, id: job.id, retryCount: job.retryCount };
        const outcome = await inJobSpan(
          { ...traced, attributes: { "koklo.run_id": job.data.runId } },
          () => runFunctionalJob(deps, job.data, job.signal),
        );
        logger.info({ runId: job.data.runId, outcome: outcome.kind }, "functional proposal");
      },
    );
    logger.info("functional proposal worker ready");
  }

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
}
