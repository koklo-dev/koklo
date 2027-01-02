import { EMPTY_OPERATOR, KokloContext, type Operator, type PreviewModuleId } from "@koklo/contract";
import { githubInstallations, projects, specChanges, verifications } from "@koklo/db";
import { eventCatalogOf } from "@koklo/events";
import { verifyWebhookSignature } from "@koklo/github";
import {
  createTranslator,
  kitMessages,
  type MessageCatalog,
  RateLimited,
  type ValidatedModules,
} from "@koklo/kit";
import { AiCapReachedError } from "@koklo/llm";
import { readSyncStatus } from "@koklo/sync";
import { RPCHandler } from "@orpc/server/fetch";
import { ResponseHeadersPlugin } from "@orpc/server/plugins";
import { and, asc, eq, gt, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { createAccess } from "./access.ts";
import { createConfirmationGate } from "./agents/confirmations.ts";
import { oauthRoutes, resourceMetadataUrlOf } from "./agents/oauth.ts";
import type { MetadataFetcher } from "./agents/oauth-clients.ts";
import { agentOperationsOf } from "./agents/operations.ts";
import { agentSessionOf } from "./agents/tokens.ts";
import type { CodeKind } from "./auth.ts";
import type { ApiDeps } from "./deps.ts";
import type { RelayedEvent } from "./event-hub.ts";
import { deliverToAcceptance, type GithubAcceptanceDeps } from "./github-acceptance.ts";
import { createStateSigner } from "./github-app.ts";
import {
  deliverToDelivery,
  type GithubDeliveryDeps,
  startDeliveryHealth,
} from "./github-delivery.ts";
import { deliverToTickets, type GithubTicketsDeps } from "./github-tickets.ts";
import { invitationPageRoutes } from "./invitation-page.ts";
import { clientStandingOf } from "./koklo-agent/client-standing.ts";
import { kokloOperations, scopeOf as kokloScopeOf } from "./koklo-agent/operations.ts";
import { proposalAgentOf } from "./koklo-agent/proposal-agent.ts";
import { kokloAgentToolsOf } from "./koklo-agent/tools.ts";
import { createKokloTurns } from "./koklo-agent/turns.ts";
import { aiBudgetOf } from "./limits/ai-usage-meter.ts";
import { limitedAuthHandler } from "./limits/auth-limits.ts";
import { type Limits, readLimits } from "./limits/config.ts";
import {
  aiBudgetRefusals,
  aiKeyCheckLimits,
  operationRateLimits,
  secondsToNextMonth,
} from "./limits/operation-limits.ts";
import { pgRateLimitStore, type RateLimitStore } from "./limits/rate-limit-store.ts";
import { logger } from "./logger.ts";
import { mcpDoor } from "./mcp/server.ts";
import { accessPolicyOf, enabledModuleIds, installedModules, loadModules } from "./modules.ts";
import { clientDesktopOperations } from "./operations/client-desktop.ts";
import { coreOperations } from "./operations/core.ts";
import { framingOperations } from "./operations/framing.ts";
import { functionalOperations } from "./operations/functional.ts";
import { createOperationInvoker, type OperationMiddleware } from "./operations/invoke.ts";
import { projectCreationOperations } from "./operations/project-creation.ts";
import { projectOperations } from "./operations/projects.ts";
import { createOperationRegistry } from "./operations/registry.ts";
import { reviewOperations } from "./operations/review.ts";
import { operationsRouter, screenSessionOf, toRpcError } from "./operations/rpc.ts";
import { temporaryModules } from "./operations/temporary-modules.ts";
import { operationTracing } from "./operations/tracing.ts";
import { usageOperations } from "./operations/usage.ts";
import { markVersionDelivered, versionsModule, versionsOperations } from "./operations/versions.ts";
import { preferencesResolverOf } from "./preferences.ts";
import { downloadableArchive } from "./privacy/jobs.ts";
import { privacyOperations } from "./privacy/operations.ts";
import { requestIds } from "./request-id.ts";
import { releaseVersion } from "./version.ts";

/** What the streaming route takes: the operation `koklo.openTurn`'s own input. */
const KokloChatBody = z.object({
  projectId: z.uuid(),
  conversationId: z.uuid().optional(),
  message: z.string().min(1).max(8000),
  context: KokloContext.optional(),
  retry: z.boolean().optional(),
});

const HEARTBEAT_MS = 25_000;
const REPLAY_LIMIT = 1_000;

export type AppOptions = {
  /** Better Auth handler (`auth.handler`), mounted on `/api/auth/*`. */
  readonly authHandler: (request: Request) => Promise<Response>;
  readonly authSecret: string;
  readonly publicUrl: string;
  /** Sign-in methods offered by the sign-in screen. */
  readonly loginMethods: { github: boolean; magicLink: boolean };
  /** `invite-only` (`KOKLO_SIGNUP`): the sign-in screen says that only invited people can create an account. */
  readonly signup?: "open" | "invite-only";
  /** Who runs this Koklo (`KOKLO_OPERATOR`), served to the legal pages; default: nothing claimed. */
  readonly operator?: Operator;
  /** What `/health` answers as the version; default `releaseVersion()` (the release's `version.txt`, KO-309). */
  readonly version?: string;
  /**
   * Development only (KO-016): the sign-in link of a demo person (`awa`…), or undefined. Absent: the route
   * `/api/dev/sign-in/<person>` does not exist.
   */
  readonly devSignIn?: (person: string) => Promise<string | undefined>;
  /** The modules whose operations are served (KO-003); defaults to every installed module. */
  readonly modules?: ValidatedModules;
  /**
   * The preview modules this instance turns on (`KOKLO_PREVIEW_MODULES`); default: none. The versions operations are
   * served when `framing` is one of them, and the screen reads the list from `/api/config`.
   */
  readonly previewModules?: readonly PreviewModuleId[];
  /**
   * Runs Delivery's site check every 20 seconds (KO-1105), when the module is on: the server turns it on, tests call
   * `sweepDeliveryHealth` themselves.
   */
  readonly watchDeliveries?: boolean;
  /** The modules' message catalogs, for `ctx.t`; the Kit's own always comes first. */
  readonly messages?: readonly MessageCatalog[];
  /** Wrap every operation call, on every door, inside its trace (KO-017): rate limits (KO-026). */
  readonly middlewares?: readonly OperationMiddleware[];
  /** Rate limits and the monthly AI budget (KO-026); defaults to `readLimits(process.env)`. */
  readonly limits?: Limits;
  /** Where rate limit counters live; defaults to PostgreSQL. */
  readonly rateLimits?: RateLimitStore;
  /** Issues a client's 6-digit sign-in code (`Auth.issueCode`, KO-305); absent: the invitation page sends none. */
  readonly issueCode?: (email: string, kind: CodeKind) => Promise<string | undefined>;
  /** The least time the code route takes, so a real invitation and an unknown id answer alike (milliseconds). */
  readonly codeMinimumMs?: number;
  /** Fetches an OAuth client's metadata document (KO-910); default: over the network, public hosts only. */
  readonly fetchClientMetadata?: MetadataFetcher;
};

/** The node server's socket address, absent when the app is called directly (tests). */
function socketAddressOf(env: unknown): string | undefined {
  return (env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
    ?.socket?.remoteAddress;
}

/**
 * The three doors of the operations, generated from the enabled modules and the platform's own operations (ADR 0005:
 * agent tokens, the bell, search ⌘K): the screen's `/rpc/<module>/<name>`, the agents' `/mcp` (KO-004) and the Koklo
 * agent's tools (KO-005). The parity test checks that they serve the same set.
 */
export function operationDoorsOf(deps: ApiDeps, options: AppOptions) {
  const preview = options.previewModules ?? [];
  const modules =
    options.modules ?? loadModules(installedModules, enabledModuleIds(installedModules, preview));
  // The temporary modules (KO-019): their permissions go through `can` like any module's.
  const ported = [
    // `modules/functional` (KO-403) takes the place of the minimal Functional app of v0.1.0 when it is previewed.
    ...temporaryModules({ api: deps, authSecret: options.authSecret }).filter(
      (module) => !modules.modules.some((served) => served.id === module.id),
    ),
    // Versions (KO-401): served only while the framing they are planned in is turned on, and by the Versions module
    // (KO-506) when it is on.
    ...(preview.includes("framing") && !modules.modules.some((module) => module.id === "versions")
      ? [versionsModule(deps)]
      : []),
  ];
  const access = createAccess(deps.db, accessPolicyOf([...modules.modules, ...ported]));
  const kindOwners = new Map(
    [...modules.modules, ...ported].flatMap((module) =>
      (module.entities ?? []).map((entity) => [entity.kind, module.id] as const),
    ),
  );
  const limits = options.limits ?? readLimits();
  const translator = createTranslator([kitMessages, ...(options.messages ?? [])]);
  /** The monthly AI budget that features asking Koklo to propose call providers within (`budgetedProvider`). */
  const aiBudget = aiBudgetOf(deps.db, limits.aiMonthlyBudgetMicroUsd);
  // Koklo's conversation (KO-206): the turns are shared by its operations and the streaming route.
  const turns = createKokloTurns({
    db: deps.db,
    translator,
    budget: aiBudget,
    cipher: deps.cipher,
    conversationModel: deps.conversationModel,
    providerFor: deps.providerFor,
    tools: () => agentTools,
    // A client of the agency talks to her own Koklo (KO-308), within her own share of the agency's key.
    standing: () => clientStanding,
    clientMessages: () => ({ store: rateLimits, limits }),
    // Her click on a card runs what Koklo stored, on the server (no model, none of her share).
    agent: () => ({ invoker, preferences }),
    canRead: (scope, projectId) =>
      access.can({ kind: "person", userId: scope.userId }, "project.read", {
        type: "project",
        id: projectId,
      }),
  });
  const rateLimits = options.rateLimits ?? pgRateLimitStore(deps.db);
  const registry = createOperationRegistry(
    modules,
    [
      ...agentOperationsOf(
        (ctx, confirmationId, approve) => turns.decide(kokloScopeOf(ctx), confirmationId, approve),
        modules.modules,
        options.publicUrl,
      ),
      ...kokloOperations(turns, () => registry),
      ...coreOperations({
        db: deps.db,
        modules: modules.modules,
        publicUrl: options.publicUrl,
        rateLimits,
        limits,
      }),
      ...projectOperations({ api: deps, access, kindOwners }),
      ...clientDesktopOperations({ api: deps, access }),
      ...projectCreationOperations({ api: deps, access }, deps.creationQueue),
      ...usageOperations({ capMicroUsd: limits.aiMonthlyBudgetMicroUsd }),
      ...privacyOperations({ access, queue: deps.privacyQueue }),
      ...ported.flatMap((module) => module.operations),
      // The framing module's operations read core tables, so they are implemented here (KO-402), when it is on.
      ...(modules.modules.some((module) => module.id === "framing")
        ? framingOperations(
            deps,
            modules.modules.some((module) => module.id === "functional"),
            modules.modules.some((module) => module.id === "design"),
            modules.modules,
          )
        : []),
      // The Review asks every module that takes part for its counts (KO-501), when it is on.
      ...(modules.modules.some((module) => module.id === "review")
        ? reviewOperations(modules.modules)
        : []),
      // The Versions module's operations read and write core tables (KO-506), when it is on.
      ...(modules.modules.some((module) => module.id === "versions")
        ? versionsOperations(deps, modules.modules, options.publicUrl)
        : []),
    ],
    modules.modules.some((module) => module.id === "functional")
      ? functionalOperations(deps, aiBudget, rateLimits, limits)
      : [],
  );
  const invoker = createOperationInvoker({
    db: deps.db,
    registry,
    access,
    translator,
    middlewares: [
      operationTracing(),
      operationRateLimits(rateLimits, limits),
      aiKeyCheckLimits(rateLimits, limits),
      aiBudgetRefusals(),
      ...(options.middlewares ?? []),
    ],
    confirmations: createConfirmationGate(deps.db),
    specWrites: {
      codecs: deps.codecs,
      requestSync: (projectId) => deps.requestSync(projectId),
    },
    ...(deps.mailQueue ? { mail: deps.mailQueue } : {}),
    ...(deps.checkQueue ? { checks: deps.checkQueue } : {}),
    // `<module>.propose` (KO-208): the organization's key and provider, within its monthly AI budget.
    agent: (scope) =>
      proposalAgentOf(
        {
          db: deps.db,
          cipher: deps.cipher,
          budget: aiBudget,
          llm: deps.llm,
          providerFor: deps.providerFor,
        },
        {
          organizationId: scope.organizationId,
          userId: scope.actor.kind === "system" ? null : scope.actor.userId,
        },
      ),
  });
  const router = operationsRouter(registry, invoker);
  // `Retry-After` on a rate-limited call (KO-026), set by the route through `resHeaders`.
  const handler = new RPCHandler(router, { plugins: [new ResponseHeadersPlugin()] });
  /** True when the path names a module with operations, e.g. `/rpc/example/hello`. */
  const serves = (path: string) => registry.owners.has(path.split("/")[2] ?? "");
  const mcp = mcpDoor({
    registry,
    invoker,
    translator,
    authenticate: agentSessionOf(deps.db),
    resourceMetadata: resourceMetadataUrlOf(options.publicUrl),
  });
  /** The Koklo agent's tools for the person talking to it; its conversation (sprint 9) calls this. */
  const preferences = preferencesResolverOf(deps.db);
  const agentTools = kokloAgentToolsOf({ registry, invoker, translator, preferences });
  const clientStanding = clientStandingOf({ db: deps.db, access, registry: () => registry });
  const auth = limitedAuthHandler(options.authHandler, {
    store: rateLimits,
    rule: limits.auth,
    translator,
  });
  // GitHub's events reach the tickets of the projects they concern (KO-907), when the module is on.
  const githubTickets: GithubTicketsDeps | null = modules.modules.some(
    (module) => module.id === "tickets",
  )
    ? { db: deps.db, catalog: eventCatalogOf(registry.modules), translator }
    : null;
  // A release pull request's `koklo/version` (KO-1011), when the Acceptance module is on and check runs can be queued.
  const githubAcceptance: GithubAcceptanceDeps | null =
    deps.checkQueue && modules.modules.some((module) => module.id === "acceptance")
      ? {
          db: deps.db,
          catalog: eventCatalogOf(registry.modules),
          translator,
          access,
          checks: deps.checkQueue,
        }
      : null;
  // What Delivery records of GitHub (KO-1102) and its site check (KO-1105), when the module is on.
  const githubDelivery: GithubDeliveryDeps | null = modules.modules.some(
    (module) => module.id === "delivery",
  )
    ? {
        db: deps.db,
        catalog: eventCatalogOf(registry.modules),
        translator,
        access,
        github: deps.github,
        markDelivered: (projectId, version) => markVersionDelivered(deps, projectId, version),
      }
    : null;
  return {
    githubTickets,
    githubAcceptance,
    githubDelivery,
    registry,
    access,
    router,
    handler,
    serves,
    mcp,
    agentTools,
    preferences,
    aiBudget,
    auth,
    invoker,
    turns,
    rateLimits,
    limits,
  };
}

export function createApp(deps: ApiDeps, options: AppOptions): Hono {
  const app = new Hono();
  const operations = operationDoorsOf(deps, options);
  if (options.watchDeliveries && operations.githubDelivery)
    startDeliveryHealth(operations.githubDelivery);

  app.use(requestIds());

  const version = options.version ?? releaseVersion();
  app.get("/health", (c) => c.json({ ok: true, version }));
  /** The same check where the web server forwards it (`/api/*`): the screen asks it while the connection is lost. */
  app.get("/api/health", (c) => c.json({ ok: true, version }));

  app.on(["GET", "POST"], "/api/auth/*", (c) => operations.auth(c.req.raw, socketAddressOf(c.env)));

  // The page of an invitation's link (KO-303): read and "ask for a new one", before anyone is signed in.
  app.route(
    "/",
    invitationPageRoutes({
      db: deps.db,
      rateLimits: operations.rateLimits,
      limits: operations.limits,
      publicUrl: options.publicUrl,
      mailQueue: deps.mailQueue,
      issueCode: options.issueCode,
      ...(options.codeMinimumMs !== undefined ? { minimumMs: options.codeMinimumMs } : {}),
    }),
  );

  const { devSignIn } = options;
  if (devSignIn) {
    app.get("/api/dev/sign-in/:person", async (c) => {
      const link = await devSignIn(c.req.param("person"));
      if (!link) return c.text("Unknown demo person, or no demo data: run pnpm seed.", 404);
      return c.redirect(link);
    });
  }

  /** What the sign-in screen must offer, readable without a session. */
  app.get("/api/config", (c) =>
    c.json({
      login: options.loginMethods,
      gitMode: deps.gitMode,
      signup: options.signup ?? "open",
      previewModules: options.previewModules ?? [],
    }),
  );

  /** The operator's facts for the privacy and legal notices (KO-309), public like the pages that print them. */
  app.get("/api/legal/operator", (c) => c.json(options.operator ?? EMPTY_OPERATOR));

  /**
   * Return from GitHub after the app is installed. The signed state names the person and the organization; it
   * works only once. The `code` proves that the signed-in person sees the installation with their own account.
   */
  app.get("/api/github/callback", async (c) => {
    const back = (result: string) =>
      c.redirect(`${options.publicUrl}/?w=settings&github=${encodeURIComponent(result)}`);
    const actor = await deps.actorOf(c.req.raw);
    const claim = createStateSigner(options.authSecret).verify(c.req.query("state") ?? "");
    if (!actor || !claim || claim.userId !== actor.id) return back("etat-invalide");
    const [consumed] = await deps.db
      .delete(verifications)
      .where(and(eq(verifications.id, claim.nonce), eq(verifications.identifier, "github-install")))
      .returning();
    if (!consumed || consumed.expiresAt.getTime() < Date.now()) return back("etat-invalide");
    if (c.req.query("setup_action") === "request") return back("demande-envoyee");
    const installationId = Number(c.req.query("installation_id"));
    const code = c.req.query("code");
    if (!deps.github || !Number.isSafeInteger(installationId) || !code) return back("code-absent");
    const verified = await deps.github.verifyInstallation(code, installationId).catch(() => null);
    if (!verified) return back("installation-refusee");
    await deps.db
      .insert(githubInstallations)
      .values({
        organizationId: claim.organizationId,
        installationId,
        accountLogin: verified.accountLogin,
        accountType: verified.accountType,
        installedBy: actor.id,
      })
      .onConflictDoUpdate({
        target: [githubInstallations.organizationId, githubInstallations.installationId],
        set: {
          accountLogin: verified.accountLogin,
          accountType: verified.accountType,
          suspendedAt: null,
          // Installing the app again renews the access the worker found refused (KO-105).
          tokenExpiredAt: null,
        },
      });
    // A new installation id for the same account replaces the old one (installed again after an uninstall): the mark
    // of the old one would otherwise keep asking for a renewal that was done.
    await deps.db
      .update(githubInstallations)
      .set({ tokenExpiredAt: null })
      .where(
        and(
          eq(githubInstallations.organizationId, claim.organizationId),
          eq(githubInstallations.accountLogin, verified.accountLogin),
          ne(githubInstallations.installationId, installationId),
        ),
      );
    return back("ok");
  });

  /**
   * The archive of a GDPR export (KO-027), from the link sent by email: for its recipient, signed in, with the link's
   * token, until it expires. Anything else is not found.
   */
  app.get("/api/privacy/exports/:id", async (c) => {
    const actor = await deps.actorOf(c.req.raw);
    if (!actor) return c.text("Not signed in", 401);
    const requestId = c.req.param("id");
    const token = c.req.query("token") ?? "";
    if (!z.uuid().safeParse(requestId).success) return c.notFound();
    const archive = await downloadableArchive(deps.db, { requestId, token, userId: actor.id });
    if (!archive) return c.notFound();
    c.header("Content-Disposition", `attachment; filename="koklo-export-${requestId}.json"`);
    c.header("Cache-Control", "no-store");
    return c.json(archive);
  });

  /** The MCP door (KO-004): every operation as a tool, for a local agent with a personal token. */
  app.all("/mcp", (c) => operations.mcp(c.req.raw));

  /** Koklo's authorization server for the MCP door (KO-910): an agent connects without anyone copying a token. */
  app.route(
    "/",
    oauthRoutes({
      db: deps.db,
      publicUrl: options.publicUrl,
      authSecret: options.authSecret,
      actorOf: deps.actorOf,
      rateLimits: operations.rateLimits,
      ...(options.fetchClientMetadata ? { fetchMetadata: options.fetchClientMetadata } : {}),
    }),
  );

  /** The screen door (KO-003): one route per operation, `/rpc/<module>/<name>`; nothing else is served there. */
  app.all("/rpc/*", async (c) => {
    if (!operations.serves(c.req.path)) return c.notFound();
    const actor = await deps.actorOf(c.req.raw);
    const session = await screenSessionOf(actor, c.req.raw, operations.preferences);
    const served = await operations.handler.handle(c.req.raw, {
      prefix: "/rpc",
      context: { session },
    });
    return served.matched ? c.newResponse(served.response.body, served.response) : c.notFound();
  });

  /**
   * Koklo's streamed answer (KO-206): the screen reads this stream (AI SDK UI message protocol). It is the second half of a conversation turn, never a
   * door of its own: the first half is the operation `koklo.openTurn`, called here through the same pipeline as the
   * screen's (session, organization, project access, rate limits, AI budget, the refusal of a pasted AI key). Only a turn
   * that call accepted is streamed, in the person's own conversation, and Koklo's tools are the person's operations.
   */
  app.post("/api/koklo/chat", async (c) => {
    const actor = await deps.actorOf(c.req.raw);
    const session = await screenSessionOf(actor, c.req.raw, operations.preferences);
    if (!session) return c.json({ code: "UNAUTHORIZED", key: "kit.error.signedOut" }, 401);
    // A form post from another site cannot carry this type without a preflight: only the app's own fetch reaches the turn.
    if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      return c.json({ code: "BAD_REQUEST", key: "kit.error.invalidInput" }, 415);
    }
    const body = KokloChatBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ code: "BAD_REQUEST", key: "kit.error.invalidInput" }, 400);
    try {
      const opened = (await operations.invoker.invoke(
        "screen",
        "koklo.openTurn",
        body.data,
        session,
      )) as { conversationId: string; refused: boolean; notice: string | null };
      const scope = {
        organizationId: session.organizationId ?? "",
        userId: session.actor.userId,
        locale: session.locale,
        sessionId: session.sessionId,
      };
      if (opened.refused) {
        // No model ran: the answer is Koklo's own sentence, as the one-message stream the screen reads.
        return operations.turns.refusalResponse(opened.conversationId, opened.notice ?? "");
      }
      return await operations.turns.stream(
        scope,
        { ...body.data, conversationId: opened.conversationId },
        c.req.raw.signal,
      );
    } catch (caught) {
      // The budget can run out between opening the turn and streaming it: the same answer as when it ran out before.
      const error =
        caught instanceof AiCapReachedError
          ? new RateLimited({
              key: "kit.error.aiBudgetReached",
              retryAfterSeconds: secondsToNextMonth(new Date()),
              message: "Monthly AI budget of the organization reached",
              cause: caught,
            })
          : caught;
      const failure = toRpcError(error, "koklo.openTurn");
      const data = failure.data as { key?: string; params?: unknown } | undefined;
      if (error instanceof RateLimited) c.header("retry-after", String(error.retryAfterSeconds));
      return c.json(
        {
          code: failure.code,
          key: data?.key ?? "kit.error.unexpected",
          params: data?.params ?? {},
        },
        failure.status as 400,
      );
    }
  });

  /**
   * Real-time stream: `GET /events?projects=<id>,<id>`. One stream per tab, whatever the number of windows.
   * On reconnection, the browser sends `Last-Event-ID` (change number) back and receives what it missed.
   * Module events (KO-007) arrive as `module.event` notices (ids, no payload) for the followed projects; they are not
   * replayed: a screen reloads what it shows when it reconnects.
   */
  app.get("/events", async (c) => {
    const actor = await deps.actorOf(c.req.raw);
    if (!actor) return c.text("Non connecté", 401);
    const ids = z
      .array(z.uuid())
      .min(1)
      .max(20)
      .safeParse((c.req.query("projects") ?? "").split(",").filter(Boolean));
    if (!ids.success) return c.text("Paramètre projects invalide", 400);
    // Only the projects of the active organization that the person may read: a client follows the one project shared with
    // her, never another of the organization (same answer as for a project that does not exist).
    const visible = actor.organizationId
      ? await operations.access.visibleProjectIds(
          { kind: "person", userId: actor.id },
          actor.organizationId,
        )
      : new Set<string>();
    if (!ids.data.every((id) => visible.has(id))) return c.text("Projet introuvable", 404);
    // The spec's changes, the module notices and the sync state are the agency's (`team.members` on the project): a client
    // follows none of them (what she may see of the spec arrives with KO-307), only her own notifications.
    const agency = actor.organizationId
      ? await operations.access.projectIdsWith(
          { kind: "person", userId: actor.id },
          actor.organizationId,
          "team.members",
        )
      : new Set<string>();
    const followed = ids.data.filter((id) => agency.has(id));
    const lastHeader = c.req.header("last-event-id") ?? c.req.query("lastEventId");
    const lastEventId = Number.isSafeInteger(Number(lastHeader)) ? Number(lastHeader ?? 0) : 0;

    return streamSSE(c, async (stream) => {
      const buffer: RelayedEvent[] = [];
      const pendingNotices: (() => Promise<void>)[] = [];
      let live = false;
      let sentUpTo = lastEventId;
      const send = async (event: RelayedEvent) => {
        if (event.type === "entity.changed") {
          if (event.changeId <= sentUpTo) return;
          sentUpTo = event.changeId;
          await stream.writeSSE({
            id: String(event.changeId),
            event: event.type,
            data: JSON.stringify(event),
          });
        } else {
          await stream.writeSSE({ event: event.type, data: JSON.stringify(event) });
        }
      };
      const unsubscribers = followed.map((projectId) =>
        deps.hub.subscribe(projectId, (event) => {
          if (live) void send(event).catch(() => undefined);
          else buffer.push(event);
        }),
      );
      // The person's own notifications (KO-011), in the organization she is signed in to.
      unsubscribers.push(
        deps.hub.subscribePerson(actor.id, (notice) => {
          if (notice.organizationId !== actor.organizationId) return;
          const event = { type: notice.type, notificationId: notice.notificationId };
          const write = () => stream.writeSSE({ event: event.type, data: JSON.stringify(event) });
          if (live) void write().catch(() => undefined);
          else pendingNotices.push(write);
        }),
      );
      stream.onAbort(() => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      });

      if (lastEventId > 0 && followed.length > 0) {
        const missed = await deps.db
          .select()
          .from(specChanges)
          .where(and(inArray(specChanges.projectId, followed), gt(specChanges.id, lastEventId)))
          .orderBy(asc(specChanges.id))
          .limit(REPLAY_LIMIT);
        for (const change of missed) {
          await send({
            type: "entity.changed",
            projectId: change.projectId,
            changeId: change.id,
            kind: change.kind,
            key: change.key,
            version: change.version,
            deleted: change.op === "delete",
            origin: change.origin,
            ...(change.targetVersionId === null ? {} : { targetVersionId: change.targetVersionId }),
          });
        }
        if (missed.length === REPLAY_LIMIT) await stream.writeSSE({ event: "reset", data: "{}" });
      }
      for (const projectId of followed) await send(await readSyncStatus(deps.db, projectId));
      for (const event of buffer.splice(0)) await send(event);
      for (const write of pendingNotices.splice(0)) await write();
      live = true;
      while (!stream.aborted) {
        await stream.sleep(HEARTBEAT_MS);
        if (!stream.aborted) await stream.write(": ping\n\n");
      }
    });
  });

  /**
   * Push on a followed branch: immediate synchronization (imports the changes made outside Koklo). Pull requests, their
   * reviews and check runs, and pushes also reach the tickets (KO-907).
   */
  app.post("/webhooks/github", async (c) => {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    let valid = false;
    try {
      valid = verifyWebhookSignature({
        secret: deps.webhookSecret,
        rawBody: raw,
        header: c.req.header("x-hub-signature-256"),
      });
    } catch {
      return c.text("Webhook secret not configured", 503);
    }
    if (!valid) return c.text("Invalid signature", 401);
    const eventName = c.req.header("x-github-event") ?? "";
    let payload: {
      ref?: string;
      repository?: { name?: string; owner?: { login?: string; name?: string } };
    };
    try {
      payload = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return c.text("Invalid payload", 400);
    }
    // A ticket's pull request, its reviews, the check runs of its head and its branch (KO-907): the tickets module reads
    // them when it is on. A failure there never holds back the spec's sync.
    if (operations.githubTickets) {
      await deliverToTickets(
        operations.githubTickets,
        eventName,
        c.req.header("x-github-delivery") ?? "",
        payload,
      ).catch((error: unknown) => {
        logger.warn(
          { event: eventName, error: error instanceof Error ? error.message : String(error) },
          "A GitHub event could not be applied to the tickets",
        );
      });
    }
    // A pull request towards the default branch gets `koklo/version` on its head commit (KO-1011).
    if (operations.githubAcceptance) {
      await deliverToAcceptance(
        operations.githubAcceptance,
        eventName,
        c.req.header("x-github-delivery") ?? "",
        payload,
      ).catch((error: unknown) => {
        logger.warn(
          { event: eventName, error: error instanceof Error ? error.message : String(error) },
          "A GitHub event could not be applied to the acceptance",
        );
      });
    }
    // A deployment workflow's run, the release pull request and its `koklo/version` check (KO-1102).
    if (operations.githubDelivery) {
      await deliverToDelivery(operations.githubDelivery, eventName, payload).catch(
        (error: unknown) => {
          logger.warn(
            { event: eventName, error: error instanceof Error ? error.message : String(error) },
            "A GitHub event could not be applied to the delivery",
          );
        },
      );
    }
    if (eventName !== "push") return c.body(null, 204);
    const branch = payload.ref?.startsWith("refs/heads/")
      ? payload.ref.slice("refs/heads/".length)
      : undefined;
    const owner = payload.repository?.owner?.login ?? payload.repository?.owner?.name;
    const name = payload.repository?.name;
    if (!branch || !owner || !name) return c.body(null, 204);
    const targets = await deps.db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.repoOwner, owner),
          eq(projects.repoName, name),
          eq(projects.branch, branch),
        ),
      );
    for (const target of targets) await deps.requestSync(target.id, { immediate: true });
    return c.body(null, 204);
  });

  return app;
}
