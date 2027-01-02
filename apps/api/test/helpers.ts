import {
  createDatabase,
  createPool,
  type Database,
  members,
  organizations,
  runMigrations,
  users,
} from "@koklo/db";
import {
  LlmAuthError,
  type LlmProvider,
  type LlmProviderId,
  LlmQuotaExceededError,
  LlmTimeoutError,
  revealLlmCredential,
  unvalidated,
} from "@koklo/domain";
import type { ProposalJob } from "@koklo/functional";
import { createTokenCipher } from "@koklo/github";
import type { AnyModule, KitLogger, MessageCatalog, ValidatedModules } from "@koklo/kit";
import { checkAiKey } from "@koklo/llm";
import { deliverMail, type MailJobData, type MailQueue, type MailTransport } from "@koklo/mail";
import { type CheckRunJob, defaultCodecs, type VersionTagJob } from "@koklo/sync";
import { sql } from "drizzle-orm";
import pg from "pg";
import { type AppOptions, createApp } from "../src/app.ts";
import { createAuth, type Mailer } from "../src/auth.ts";
import type { ApiConfig } from "../src/config.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { createDevLinks, devSignIn } from "../src/dev-sign-in.ts";
import type { EventHub } from "../src/event-hub.ts";
import type { GithubAccess } from "../src/github-app.ts";
import type { Limits } from "../src/limits/config.ts";
import type { OperationMiddleware } from "../src/operations/invoke.ts";
import { sessionActorOf } from "../src/session.ts";

/** Database of the API tests (the sync tests have their own: turbo runs them in parallel). */
const BASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
export const TEST_URL = BASE_URL.replace(/\/[^/?]+(\?|$)/, "/koklo_test_api$1");

async function ensureDatabase() {
  const admin = new pg.Client({
    connectionString: BASE_URL.replace(/\/[^/?]+(\?|$)/, "/postgres$1"),
  });
  await admin.connect();
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_api'",
  );
  if (!rowCount) await admin.query("create database koklo_test_api");
  await admin.end();
}

export async function freshDatabase(
  modules: readonly AnyModule[] = [],
): Promise<{ db: Database; pool: pg.Pool }> {
  await ensureDatabase();
  const pool = createPool(TEST_URL);
  const db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db, modules);
  return { db, pool };
}

export const SECRET = "secret-de-test-assez-long-pour-better-auth-0123456789";
export const PUBLIC_URL = "http://koklo.test";

export const cipher = createTokenCipher(Buffer.alloc(32, 7));

/** Fake hub: no LISTEN in these tests. */
const hub = {
  subscribe: () => () => undefined,
  subscribePerson: () => () => undefined,
} as unknown as EventHub;

export async function seedMember(
  db: Database,
  user: { id: string; name: string },
  organization: { id: string; role: string } | null,
) {
  await db
    .insert(users)
    .values({ id: user.id, name: user.name, email: `${user.id}@example.com` })
    .onConflictDoNothing();
  if (!organization) return;
  await db
    .insert(organizations)
    .values({ id: organization.id, name: organization.id, slug: organization.id })
    .onConflictDoNothing();
  await db.insert(members).values({
    id: `${organization.id}-${user.id}`,
    organizationId: organization.id,
    userId: user.id,
    role: organization.role,
  });
}

export type Harness = {
  app: ReturnType<typeof createApp>;
  /** What the app was built with, to build another door over the same services. */
  deps: ApiDeps;
  mail: { to: string; subject: string; text: string; html?: string }[];
  /** Emails queued for the worker (KO-108), in order, whether or not they could be sent. */
  queuedMail: MailJobData[];
  synced: string[];
  /** The projects handed to the worker to create their repository (KO-106), in order. */
  creations: string[];
  /** The runs `functional.propose` queued for the worker (KO-405). */
  proposals: ProposalJob[];
  /** GDPR requests handed to the job (KO-027); run them with `prepareRequest`. */
  privacyRequests: string[];
  /** The signed versions queued for their tag (`version-tag`, KO-605). */
  tags: VersionTagJob[];
  /** The check runs queued for the worker (KO-1011). */
  checks: CheckRunJob[];
  mailer: Mailer;
  /** The keys the fake AI provider was asked to try (KO-104), in order: what reached "the provider". */
  keyChecks: { provider: string; model: string; baseUrl: string | undefined; apiKey: string }[];
};

/**
 * A fake AI provider for the key check (KO-104): a key that contains `refused`, `quota` or `slow` fails the way the
 * provider would (401, no credit, no answer in time); any other key writes the test sentence. Nothing leaves the test.
 */
function fakeProvider(id: LlmProviderId, seen: Harness["keyChecks"]): LlmProvider {
  return {
    id,
    complete: async (request) => {
      const apiKey = revealLlmCredential(request.credential);
      seen.push({ provider: id, model: request.model, baseUrl: request.baseUrl, apiKey });
      const diagnostic = { operation: "complete", provider: id };
      if (apiKey.includes("refused")) throw new LlmAuthError(diagnostic);
      if (apiKey.includes("quota")) throw new LlmQuotaExceededError(diagnostic);
      if (apiKey.includes("slow")) throw new LlmTimeoutError(diagnostic);
      return {
        output: unvalidated("I am ready to help."),
        stop: "end",
        usage: { inputTokens: 5, outputTokens: 6 },
        provider: id,
        model: request.model,
      };
    },
    stream: () => {
      throw new Error("not used");
    },
  };
}

/**
 * The full application, with real authentication (Better Auth on the test database). `as` replaces the
 * session with a fixed identity, for access tests.
 */
export function harness(
  db: Database,
  options: {
    as?: (request: Request) => Actor | undefined;
    github?: GithubAccess;
    gitMode?: "github" | "local";
    withCipher?: boolean;
    /** Serves `/api/dev/sign-in/<person>`, as `pnpm dev` does (KO-016). */
    devSignIn?: boolean;
    modules?: ValidatedModules;
    /** `KOKLO_PREVIEW_MODULES` (KO-401); none by default. */
    previewModules?: AppOptions["previewModules"];
    messages?: readonly MessageCatalog[];
    middlewares?: readonly OperationMiddleware[];
    /** Rate limits and AI budget (KO-026); the small-instance defaults otherwise. */
    limits?: Limits;
    /**
     * The mail server behind the queue. With it, the harness only queues (`queuedMail`): nothing is sent until the test
     * plays the worker itself (`deliverMail`), as a request never does. Without it, the harness plays the worker at
     * once, so a test reads `mail` right after the request.
     */
    mailTransport?: MailTransport;
    /** `KOKLO_SIGNUP=invite-only`: only invited addresses can create an account (KO-101). */
    signup?: "open" | "invite-only";
    /** Sign-in with GitHub, answered by the test (KO-101): the OAuth App's credentials. */
    githubLogin?: { clientId: string; clientSecret: string };
    /** The GitHub App's webhook secret, for `/webhooks/github` (KO-907); none by default. */
    webhookSecret?: string;
    /** `false`: no mail server, so GitHub may be the only way in (KO-101). */
    emailSignIn?: boolean;
    /** Replaces the harness's own queue, to run the real path (`pgBossMailQueue`) behind Better Auth. */
    mailQueue?: MailQueue;
    /** The code route's least duration; 0 by default so tests are not slowed down. */
    codeMinimumMs?: number;
    /** Makes the queue refuse the jobs this says yes to (the mail server or the queue is down). */
    refuseMail?: (job: MailJobData) => boolean;
    /** Replaces the fake AI provider that tries the keys (KO-104). */
    aiKeyCheck?: ApiDeps["aiKeyCheck"];
    /** The simulated AI of `KOKLO_LLM=fake` (KO-016), as the development stack gives it. */
    llm?: ApiDeps["llm"];
    /** Runs when the API asks for a git sync, after the entry is pushed to `synced`; may reject (queue down). */
    onSync?: (projectId: string) => Promise<void>;
    /** Adapters in place of the SDK's, to drive the real router without a network (KO-208). */
    providerFor?: ApiDeps["providerFor"];
    /** A scripted language model for Koklo's conversation (KO-206). */
    conversationModel?: ApiDeps["conversationModel"];
    /** Where the app says it is served (the MCP authorization's addresses, KO-910); `PUBLIC_URL` otherwise. */
    publicUrl?: string;
    /** Answers OAuth clients' metadata documents in place of the network (KO-910). */
    fetchClientMetadata?: AppOptions["fetchClientMetadata"];
  } = {},
): Harness {
  const mail: Harness["mail"] = [];
  const keyChecks: Harness["keyChecks"] = [];
  const synced: string[] = [];
  const creations: string[] = [];
  const proposals: ProposalJob[] = [];
  const privacyRequests: string[] = [];
  const tags: VersionTagJob[] = [];
  const checks: CheckRunJob[] = [];
  const mailer: Mailer = {
    enabled: true,
    send: async ({ to, subject, text, html }) => {
      mail.push({ to, subject, text, ...(html ? { html } : {}) });
    },
  };
  const queuedMail: MailJobData[] = [];
  const transport: MailTransport = options.mailTransport ?? mailer;
  const quiet: KitLogger = { debug: noop, info: noop, warn: noop, error: noop };
  const mailQueue: MailQueue = options.mailQueue ?? {
    enqueue: async (job) => {
      if (options.refuseMail?.(job)) throw new Error("The mail queue is down");
      queuedMail.push(job);
      if (!options.mailTransport) await deliverMail({ db, transport, log: quiet }, job).catch(noop);
    },
  };
  const config = {
    publicUrl: PUBLIC_URL,
    authSecret: SECRET,
    githubLogin: options.githubLogin,
    signup: options.signup ?? "open",
  } as unknown as ApiConfig;
  const devLinks = options.devSignIn ? createDevLinks() : undefined;
  const auth = createAuth(
    config,
    db,
    mailQueue,
    devLinks,
    options.emailSignIn ?? true,
    options.limits?.authEmailAddress,
  );
  const fromSession = sessionActorOf(auth, db);
  const deps: ApiDeps = {
    db,
    codecs: defaultCodecs(),
    hub,
    webhookSecret: options.webhookSecret,
    requestSync: async (projectId) => {
      synced.push(projectId);
      await options.onSync?.(projectId);
      return true;
    },
    actorOf: async (request) => (options.as ? options.as(request) : fromSession(request)),
    cipher: options.withCipher === false ? null : cipher,
    gitMode: options.gitMode ?? "local",
    github: options.github,
    mailQueue,
    ...(options.llm ? { llm: options.llm } : {}),
    ...(options.providerFor ? { providerFor: options.providerFor } : {}),
    ...(options.conversationModel ? { conversationModel: options.conversationModel } : {}),
    aiKeyCheck:
      options.aiKeyCheck ??
      ((input) => checkAiKey(input, { providerFor: (id) => fakeProvider(id, keyChecks) })),
    creationQueue: {
      send: async ({ projectId }) => {
        creations.push(projectId);
      },
    },
    proposalQueue: {
      send: async (job) => {
        proposals.push(job);
      },
    },
    privacyQueue: {
      send: async ({ requestId }) => {
        privacyRequests.push(requestId);
      },
    },
    tagQueue: {
      send: async (job) => {
        tags.push(job);
      },
    },
    checkQueue: {
      send: async (job) => {
        checks.push(job);
      },
    },
  };
  const app = createApp(deps, {
    authHandler: (request) => auth.handler(request),
    issueCode: auth.issueCode,
    codeMinimumMs: options.codeMinimumMs ?? 0,
    authSecret: SECRET,
    publicUrl: options.publicUrl ?? PUBLIC_URL,
    ...(options.fetchClientMetadata ? { fetchClientMetadata: options.fetchClientMetadata } : {}),
    loginMethods: { github: options.githubLogin !== undefined, magicLink: true },
    signup: options.signup ?? "open",
    ...(devLinks ? { devSignIn: devSignIn(auth, db, devLinks) } : {}),
    ...(options.modules ? { modules: options.modules } : {}),
    ...(options.previewModules ? { previewModules: options.previewModules } : {}),
    ...(options.messages ? { messages: options.messages } : {}),
    ...(options.middlewares ? { middlewares: options.middlewares } : {}),
    ...(options.limits ? { limits: options.limits } : {}),
  });
  return {
    app,
    deps,
    mail,
    queuedMail,
    synced,
    creations,
    proposals,
    privacyRequests,
    tags,
    checks,
    mailer,
    keyChecks,
  };
}

function noop() {}

/**
 * Creates the organization of the person holding `cookie` the way the screen does (`team.createOrganization`): the
 * plugin's own `/organization/create` route is closed (KO-103). Answers like that route did: 200 and the organization
 * (its `id`), or the status of the refusal.
 */
export async function createOrganizationAs(
  h: Harness,
  cookie: string,
  input: { name: string; slug: string; defaultLocale?: string },
): Promise<Response> {
  const response = await h.app.fetch(
    new Request(`${PUBLIC_URL}/rpc/team/createOrganization`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie },
      body: JSON.stringify({ json: input }),
    }),
  );
  const body = (await response.json()) as { json?: unknown };
  return new Response(JSON.stringify(body.json ?? null), { status: response.status });
}

/**
 * Invites people the way the screen does (`team.invite`): the plugin's own `/organization/invite-member` route is closed
 * (KO-302). Answers with the status of the call and its body.
 */
export async function inviteAs(
  h: Harness,
  cookie: string,
  invitations: readonly { email: string; role: string }[],
  headers: Record<string, string> = {},
): Promise<Response> {
  const response = await h.app.fetch(
    new Request(`${PUBLIC_URL}/rpc/team/invite`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie, ...headers },
      body: JSON.stringify({ json: { invitations } }),
    }),
  );
  const body = (await response.json()) as { json?: unknown };
  return new Response(JSON.stringify(body.json ?? null), { status: response.status });
}
