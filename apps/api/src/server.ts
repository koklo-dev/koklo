import { serve } from "@hono/node-server";
import { createDatabase, createPool, runMigrations } from "@koklo/db";
import type { LlmProvider } from "@koklo/domain";
import { PROPOSAL_QUEUE, PROPOSAL_QUEUE_OPTIONS } from "@koklo/functional";
import { keyRingOf } from "@koklo/github";
import {
  AI_KEY_CHECK_MODELS,
  type AiKeyCheck,
  type AiKeyCheckInput,
  type KokloLanguageModel,
} from "@koklo/llm";
import { createMailQueue, mailTransportFromEnv, pgBossMailQueue } from "@koklo/mail";
import {
  CHECK_RUN_QUEUE,
  CHECK_RUN_QUEUE_OPTIONS,
  CREATION_QUEUE,
  defaultCodecs,
  SYNC_DEBOUNCE_SECONDS,
  SYNC_QUEUE,
  VERSION_TAG_QUEUE,
  VERSION_TAG_QUEUE_OPTIONS,
} from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { readConfig } from "./config.ts";
import { createDevLinks, devSignIn } from "./dev-sign-in.ts";
import { EventHub } from "./event-hub.ts";
import { githubAccess } from "./github-app.ts";
import { readLimits } from "./limits/config.ts";
import { logger } from "./logger.ts";
import { enabledModuleIds, installedMessages, installedModules, loadModules } from "./modules.ts";
import { PRIVACY_QUEUE, prepareRequest } from "./privacy/jobs.ts";
import { sessionActorOf } from "./session.ts";
import { startTelemetry } from "./telemetry.ts";

export type StartOptions = {
  /**
   * The simulated AI (`KOKLO_LLM=fake`), given only by the development stack (`src/testing/dev-stack.ts`): shipped
   * code never imports the fakes (ADR 0011).
   */
  readonly llm?: LlmProvider;
  /** The simulated conversation model of the same stack: Koklo's chat answers from it without a key. */
  readonly conversationModel?: () => KokloLanguageModel;
};

/** Starts the API: `src/main.ts` in production, `src/testing/dev-stack.ts` with `pnpm dev` (KO-016). */
export async function startApi(start: StartOptions = {}): Promise<void> {
  const config = readConfig();
  // Read again: `pnpm dev` loads `.env` after the modules were imported.
  logger.level = process.env.LOG_LEVEL || "info";
  // Traces leave the process only when OTEL_EXPORTER_OTLP_ENDPOINT is set (KO-017).
  const telemetry = startTelemetry("koklo-api");
  if (config.llm === "fake" && start.llm === undefined) {
    throw new Error("KOKLO_LLM=fake is served by the development stack only (pnpm dev).");
  }
  // Before touching the database: an invalid module manifest must stop the API with a readable list of issues.
  const modules = loadModules(
    installedModules,
    enabledModuleIds(installedModules, config.previewModules),
  );
  const pool = createPool(config.databaseUrl);
  const db = createDatabase(pool);
  // The core first, then every installed module, in dependency order (KO-008).
  await runMigrations(db, installedModules);

  const boss = new PgBoss(config.databaseUrl);
  await boss.start();
  await boss.createQueue(SYNC_QUEUE, { policy: "stately" }).catch(() => undefined);
  // Project creation (KO-106): the worker takes these jobs; the queue exists before the first project is made.
  await boss.createQueue(CREATION_QUEUE, { policy: "stately" }).catch(() => undefined);
  // The tag of a signed version (KO-606): the worker sets it once the sync committed the signature.
  await boss.createQueue(VERSION_TAG_QUEUE, VERSION_TAG_QUEUE_OPTIONS).catch(() => undefined);
  // Check runs on a project's commits (KO-1011): the worker publishes them on GitHub.
  await boss.createQueue(CHECK_RUN_QUEUE, CHECK_RUN_QUEUE_OPTIONS).catch(() => undefined);
  // Koklo's proposal runs (KO-405): the worker writes them.
  await boss.createQueue(PROPOSAL_QUEUE, PROPOSAL_QUEUE_OPTIONS).catch(() => undefined);
  // GDPR requests (KO-027): a request waits for its operation's commit, so a run that does not see it yet retries.
  await boss
    .createQueue(PRIVACY_QUEUE, { retryLimit: 8, retryDelay: 5, retryBackoff: true })
    .catch(() => undefined);

  const hub = new EventHub(config.databaseUrl);
  await hub.start();

  // Emails (KO-108): the API only queues them, the worker sends them (SMTP, `KOKLO_SMTP_URL`). Without a server,
  // development prints them in its terminal, and a deployed instance offers no sign-in by email.
  await createMailQueue(boss);
  const mailQueue = pgBossMailQueue(boss);
  const mailer = mailTransportFromEnv();
  const devLinks = config.devSignIn ? createDevLinks() : undefined;
  const auth = createAuth(
    config,
    db,
    mailQueue,
    devLinks,
    mailer.enabled,
    readLimits().authEmailAddress,
  );
  // The privacy jobs run here, next to the mailer and the installed modules' privacy handlers.
  await boss.work<{ requestId: string }>(PRIVACY_QUEUE, async ([job]) => {
    if (!job) return;
    await prepareRequest(
      // Every installed module: what a preview module stored is exported and erased even once it is turned off.
      { db, modules: installedModules, mailer, publicUrl: config.publicUrl },
      job.data.requestId,
    );
  });
  const github = config.githubApp ? githubAccess(config.githubApp) : undefined;
  if (config.githubApp && !github) {
    console.warn(
      "Incomplete GitHub App: GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET are needed to install it from Koklo.",
    );
  }

  const app = createApp(
    {
      db,
      codecs: defaultCodecs(),
      hub,
      webhookSecret: config.webhookSecret,
      actorOf: sessionActorOf(auth, db),
      cipher: keyRingOf({ encryptionKeyring: config.keyRing }),
      gitMode: config.gitMode,
      github,
      ...(start.llm
        ? {
            llm: start.llm,
            ...(start.conversationModel ? { conversationModel: start.conversationModel } : {}),
            // The simulated AI accepts any key: nothing leaves the machine in development.
            aiKeyCheck: async (input: AiKeyCheckInput): Promise<AiKeyCheck> => ({
              ok: true,
              model: input.model || AI_KEY_CHECK_MODELS[input.provider] || "simulated",
              sentence: "Simulated answer.",
            }),
          }
        : {}),
      mailQueue,
      creationQueue: {
        // A retry sends the same project again: pg-boss keeps one waiting job per project (`singletonKey`).
        send: async ({ projectId }) => {
          await boss.send(CREATION_QUEUE, { projectId }, { singletonKey: projectId });
        },
      },
      proposalQueue: {
        send: async (job) => {
          // A run survives a worker restarting: it resumes at the first group not written.
          await boss.send(PROPOSAL_QUEUE, job, {
            singletonKey: job.runId,
            retryLimit: 1,
            expireInSeconds: 1800,
          });
        },
      },
      tagQueue: {
        // One waiting job per version: the worker's sync asks again after each commit while the tag is still to set.
        send: async (job) => {
          await boss.send(VERSION_TAG_QUEUE, job, { singletonKey: job.versionId });
        },
      },
      checkQueue: {
        // No singleton: a newer state of the same check (green after running) must never wait behind an older one.
        send: async (job) => {
          await boss.send(CHECK_RUN_QUEUE, job);
        },
      },
      privacyQueue: {
        send: async ({ requestId }) => {
          await boss.send(PRIVACY_QUEUE, { requestId });
        },
      },
      requestSync: async (projectId, options) => {
        const id = await boss.send(
          SYNC_QUEUE,
          { projectId },
          { singletonKey: projectId, startAfter: options?.immediate ? 0 : SYNC_DEBOUNCE_SECONDS },
        );
        if (id !== null) return true;
        // A job is already waiting (batching in progress or retry scheduled): move it forward if asked.
        if (options?.immediate) {
          await boss
            .update(SYNC_QUEUE, undefined, { singletonKey: projectId, startAfter: new Date() })
            .catch(() => undefined);
        }
        return true;
      },
    },
    {
      authHandler: (request) => auth.handler(request),
      issueCode: auth.issueCode,
      authSecret: config.authSecret,
      publicUrl: config.publicUrl,
      loginMethods: { github: config.githubLogin !== undefined, magicLink: mailer.enabled },
      signup: config.signup,
      operator: config.operator,
      modules,
      // Every installed module's catalog: a log line, a module's text or an error over MCP in the reader's language.
      messages: installedMessages,
      previewModules: config.previewModules,
      watchDeliveries: true,
      ...(devLinks ? { devSignIn: devSignIn(auth, db, devLinks) } : {}),
    },
  );

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    console.log(`Koklo API on http://localhost:${info.port}`);
    if (devLinks) {
      console.log(
        `Development sign-in as a demo person: ${config.publicUrl}/api/dev/sign-in/awa (or moussa, karim, lea, marie)`,
      );
    }
    if (start.llm) console.log("Simulated AI (KOKLO_LLM=fake): recorded answers, no key.");
  });

  const shutdown = async () => {
    server.close();
    await hub.stop();
    await boss.stop();
    await pool.end();
    await telemetry?.shutdown();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
