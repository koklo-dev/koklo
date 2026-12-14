import { serve } from "@hono/node-server";
import { createDatabase, createPool, runMigrations } from "@koklo/db";
import { keyRingOf } from "@koklo/github";
import { defaultCodecs, SYNC_DEBOUNCE_SECONDS, SYNC_QUEUE } from "@koklo/sync";
import { PgBoss } from "pg-boss";
import { createApp } from "./app.ts";
import { consoleMailer, createAuth, disabledMailer } from "./auth.ts";
import { readConfig } from "./config.ts";
import { EventHub } from "./event-hub.ts";
import { githubAccess } from "./github-app.ts";
import { installedModules, loadModules } from "./modules.ts";
import { sessionActorOf } from "./session.ts";

const config = readConfig();
// Before touching the database: an invalid module manifest must stop the API with a readable list of issues.
loadModules();
const pool = createPool(config.databaseUrl);
const db = createDatabase(pool);
// The core first, then every installed module, in dependency order (KO-008).
await runMigrations(db, installedModules);

const boss = new PgBoss(config.databaseUrl);
await boss.start();
await boss.createQueue(SYNC_QUEUE, { policy: "stately" }).catch(() => undefined);

const hub = new EventHub(config.databaseUrl);
await hub.start();

// Envoi d'e-mails réels : à brancher (SMTP ou fournisseur). En développement, ils s'affichent dans le terminal.
const mailer = config.appEnv === "development" ? consoleMailer() : disabledMailer;
const auth = createAuth(config, db, mailer);
const github = config.githubApp ? githubAccess(config.githubApp) : undefined;
if (config.githubApp && !github) {
  console.warn(
    "Application GitHub incomplète : GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID et GITHUB_APP_CLIENT_SECRET sont nécessaires pour l'installer depuis Koklo.",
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
  },
  {
    authHandler: (request) => auth.handler(request),
    authSecret: config.authSecret,
    publicUrl: config.publicUrl,
    loginMethods: { github: config.githubLogin !== undefined, magicLink: mailer.enabled },
  },
);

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
