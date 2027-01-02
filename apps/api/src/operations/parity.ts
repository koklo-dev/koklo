import { operationRoute } from "@koklo/contract/operations";
import { isLazy, isProcedure } from "@orpc/server";

/**
 * Parity of the three doors (ADR 0005, KO-005): the operations, the screen's oRPC routes, the MCP tools and the Koklo
 * agent's tools must form the same set, and nothing in `apps/api` may serve an action that is not an operation. CI runs
 * this check on the real app (`test/parity.test.ts`); every problem names the route or tool at fault.
 */

/**
 * Hand-written oRPC routes still served without an operation. KO-019 ported the last of them (`router.ts` is gone), so
 * it is empty and must stay so: anything new is an operation. The check below still fails for a route listed here
 * that is no longer served or has become an operation.
 */
export const LEGACY_RPC_ROUTES: readonly string[] = [];

/**
 * The HTTP routes of `apps/api` that are not actions, so not operations: the doors themselves, the sign-in handshake,
 * streams and callbacks from outside. Each says why. An action someone could take in Koklo never belongs here.
 */
export const HTTP_ROUTES_OUTSIDE_OPERATIONS: Readonly<Record<string, string>> = {
  "GET /health": "Liveness probe of the deployment.",
  "GET /api/health":
    "The same probe where the web server forwards it: the screen asks it while the connection is lost (KO-028).",
  "GET /api/auth/*": "Better Auth's sign-in handshake: there is no person yet.",
  "POST /api/auth/*": "Better Auth's sign-in handshake: there is no person yet.",
  "GET /api/dev/sign-in/:person": "Development only (KO-016): signs a demo person in.",
  "GET /api/invitations/:id":
    "What the page of an invitation's link shows to whoever holds its id, before any sign-in (KO-303): reading, rate limited.",
  "POST /api/invitations/:id/ask":
    'The expired invitation\'s "ask the team for a new one" (KO-303): no person is signed in, so it is no operation; it only mails the person who invited, throttled, and changes nothing.',
  "POST /api/invitations/:id/code":
    'A client\'s "send me my code" on her invitation page (KO-305): nobody is signed in, so it is no operation; it sends the 6-digit sign-in code to the address of the invitation and no other, throttled per address and per network address, and answers the same for any id.',
  "GET /api/config": "What the sign-in screen offers, read before anyone is signed in.",
  "GET /api/legal/operator":
    "Who runs this Koklo, set on the server (`KOKLO_OPERATOR`), for the public privacy and legal notices: read before anyone is signed in.",
  "GET /api/github/callback": "GitHub sends the browser back here after installing the app.",
  "GET /api/privacy/exports/:id":
    "Downloads an archive prepared by account.exportData or organization.export, from the emailed link (KO-027): reading a file, not an action.",
  "ALL /mcp": "The MCP door itself: one tool per operation (KO-004).",
  "GET /.well-known/oauth-protected-resource/mcp":
    "The MCP door's protected resource metadata (RFC 9728, KO-910): where an agent finds Koklo's authorization server, read before any token exists.",
  "GET /.well-known/oauth-protected-resource":
    "The same metadata at the root address, which MCP clients try second (KO-910).",
  "GET /.well-known/oauth-authorization-server":
    "The authorization server's metadata (RFC 8414, KO-910), read by an agent before it has a token.",
  "POST /api/oauth/register":
    "An agent registers as an OAuth client (RFC 7591, KO-910): no person is involved and nothing is stored, the id is signed.",
  "GET /api/oauth/authorize":
    "An agent's authorization request (KO-910), opened in the person's browser: it records the request and shows the consent page; the person's answer is the operation agents.authorize or agents.refuse.",
  "GET /api/oauth/continue":
    "Sends the person's browser back to her agent once she answered (KO-910): the authorization code, or access_denied; it is the redirect of an OAuth flow, not an action.",
  "POST /api/oauth/device":
    "An agent without a browser asks for a device code (RFC 8628, KO-910): no person yet; she answers in Koklo with agents.authorize.",
  "POST /api/oauth/token":
    "The agent redeems its code for its personal token (KO-910): the agent holds no token yet, so this is the OAuth handshake, like the sign-in, not an operation.",
  "ALL /rpc/*": "The screen door itself: one route per operation (KO-003).",
  "GET /events": "The real-time stream of changes (server-sent events), not an action.",
  "POST /webhooks/github": "GitHub's signed webhooks, not a person's action.",
  "POST /api/koklo/chat":
    "Koklo's streamed answer for the screen (KO-206): an operation cannot stream, so this is the second half of the turn that `koklo.openTurn` opens (called here through the shared pipeline with the same checks); `koklo.ask` is the same turn for MCP, without streaming.",
};

/** What each door serves, read from the running app's wiring. */
export interface DoorInventory {
  /** Operation ids of the registry, e.g. `example.seal`. */
  readonly operations: readonly string[];
  /** Every oRPC route served under `/rpc`, generated or hand-written, e.g. `/rpc/example/seal`. */
  readonly rpcRoutes: readonly string[];
  /** MCP tool names, e.g. `example_seal`. */
  readonly mcpTools: readonly string[];
  /** The Koklo agent's tool names. */
  readonly agentTools: readonly string[];
  /**
   * Operations the Koklo agent deliberately has no tool for: a module's `<module>.propose`, which runs a model (nested
   * in the agent's own run, KO-208). The screen and MCP still serve them.
   */
  readonly agentExcluded?: readonly string[];
  /**
   * The human-only operations (KO-911): the MCP door does not list them, since no agent runs them. Only these may miss
   * from MCP, and none of them may be there.
   */
  readonly humanOnly?: readonly string[];
  /** The HTTP routes of the app, `METHOD /path`, e.g. `GET /health`. */
  readonly httpRoutes: readonly string[];
}

export interface ParityAllowlists {
  readonly legacyRpcRoutes: readonly string[];
  readonly httpRoutes: readonly string[];
}

const DEFAULT_ALLOWLISTS: ParityAllowlists = {
  legacyRpcRoutes: LEGACY_RPC_ROUTES,
  httpRoutes: Object.keys(HTTP_ROUTES_OUTSIDE_OPERATIONS),
};

/** `tickets.move` → `/rpc/tickets/move`. */
export const routeOfOperation = (id: string) => {
  const { module, name } = operationRoute(id);
  return `/rpc/${module}/${name}`;
};
/** `tickets.move` → `tickets_move`, on MCP and for the Koklo agent alike. */
export const toolOfOperation = (id: string) => id.replaceAll(".", "_");

/** Every procedure of an oRPC router, as its route under `prefix`. */
export function rpcRoutesOf(router: unknown, prefix = "/rpc"): string[] {
  if (isProcedure(router)) return [prefix];
  if (isLazy(router)) {
    throw new Error(`Lazy router at ${prefix}: the parity check cannot list its routes.`);
  }
  if (typeof router !== "object" || router === null) return [];
  return Object.entries(router).flatMap(([key, child]) => rpcRoutesOf(child, `${prefix}/${key}`));
}

/** The routes of a Hono app, `METHOD /path`, each once. */
export function httpRoutesOf(app: {
  readonly routes: readonly { method: string; path: string; handler?: unknown }[];
}): string[] {
  // Middleware (`app.use`, such as the correlation ids of KO-028) takes `next` too: it serves no route itself. The
  // test is Hono's own (`showRoutes`).
  const routes = app.routes.filter(
    ({ handler }) => !(typeof handler === "function" && handler.length > 1),
  );
  return [...new Set(routes.map(({ method, path }) => `${method} ${path}`))];
}

/**
 * Everything that breaks parity, one sentence each, naming the route or the tool at fault. Empty when the doors serve
 * the same set and nothing is hand-written outside the allowlists.
 */
export function parityProblems(
  inventory: DoorInventory,
  allow: ParityAllowlists = DEFAULT_ALLOWLISTS,
): string[] {
  const problems: string[] = [];
  const rpc = new Set(inventory.rpcRoutes);
  const mcp = new Set(inventory.mcpTools);
  const agent = new Set(inventory.agentTools);
  const excluded = new Set(inventory.agentExcluded ?? []);
  const humanOnly = new Set(inventory.humanOnly ?? []);
  for (const id of inventory.operations) {
    const route = routeOfOperation(id);
    const tool = toolOfOperation(id);
    if (!rpc.has(route)) problems.push(`Operation ${id} has no oRPC route ${route}.`);
    if (humanOnly.has(id)) {
      if (mcp.has(tool))
        problems.push(`Operation ${id} is human-only but has the MCP tool ${tool}.`);
    } else if (!mcp.has(tool)) {
      problems.push(`Operation ${id} has no MCP tool ${tool}.`);
    }
    if (excluded.has(id)) {
      if (agent.has(tool))
        problems.push(`Operation ${id} is excluded from the agent but has the tool ${tool}.`);
    } else if (!agent.has(tool)) {
      problems.push(`Operation ${id} has no Koklo agent tool ${tool}.`);
    }
  }
  const routes = new Set(inventory.operations.map(routeOfOperation));
  const tools = new Set(inventory.operations.map(toolOfOperation));
  const legacy = new Set(allow.legacyRpcRoutes);
  for (const route of inventory.rpcRoutes) {
    if (!routes.has(route) && !legacy.has(route)) {
      problems.push(`Route ${route} is written by hand in apps/api without an operation.`);
    }
  }
  for (const route of allow.legacyRpcRoutes) {
    if (!rpc.has(route)) {
      problems.push(`Legacy route ${route} is no longer served: remove it from LEGACY_RPC_ROUTES.`);
    } else if (routes.has(route)) {
      problems.push(`Legacy route ${route} is now an operation: remove it from LEGACY_RPC_ROUTES.`);
    }
  }
  for (const tool of inventory.mcpTools) {
    if (!tools.has(tool)) problems.push(`MCP tool ${tool} is not an operation.`);
  }
  for (const tool of inventory.agentTools) {
    if (!tools.has(tool)) problems.push(`Koklo agent tool ${tool} is not an operation.`);
  }
  const http = new Set(allow.httpRoutes);
  for (const route of inventory.httpRoutes) {
    if (!http.has(route)) {
      problems.push(`Route ${route} is written by hand in apps/api without an operation.`);
    }
  }
  for (const route of allow.httpRoutes) {
    if (!inventory.httpRoutes.includes(route)) {
      problems.push(`Route ${route} is no longer served: remove it from the allowlist.`);
    }
  }
  return problems;
}
