import {
  createFormatter,
  Forbidden,
  isHumanOnly,
  isKitError,
  RateLimited,
  type Translator,
} from "@koklo/kit";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import type { AgentSession } from "../agents/tokens.ts";
import { logger } from "../logger.ts";
import {
  ConfirmationPending,
  type OperationInvoker,
  type OperationSession,
} from "../operations/invoke.ts";
import type { OperationRegistry, RegisteredOperation } from "../operations/registry.ts";
import { operationInputOf, type ToolInput, toolInputOf } from "../operations/tool-input.ts";

/**
 * The MCP door (ADR 0005, KO-004): each operation of the registry is a tool, `tickets.move` → `tickets_move`, with the
 * operation's summary and the JSON schema of its input. Every call goes through the same pipeline as the screen's,
 * with door `mcp`, for the agent token's person. `koklo mcp` (apps/cli) relays the same tools over stdio.
 */

const SERVER_INFO = { name: "koklo", version: "0.0.0" } as const;

const INSTRUCTIONS =
  "Koklo's operations, with the permissions of the person this agent token belongs to. Irreversible actions first " +
  "return a confirmation request: the person approves it in Koklo, then call the same tool again with the same " +
  "arguments and it runs once.";

interface McpTool {
  readonly entry: RegisteredOperation;
  readonly tool: Tool;
  readonly input: ToolInput;
}

function toolOf(entry: RegisteredOperation): McpTool {
  const { operation } = entry;
  const input = toolInputOf(operation);
  return {
    entry,
    input,
    tool: {
      name: entry.tool,
      title: operation.id,
      description: operation.summary,
      inputSchema: input.schema as Tool["inputSchema"],
      annotations: {
        readOnlyHint: operation.effect === "read",
        destructiveHint: operation.effect === "irreversible",
        openWorldHint: false,
      },
    },
  };
}

/**
 * The tools of a registry: the same list for every person, whatever their permissions (ADR 0005), without the
 * human-only operations (KO-911), which no agent runs.
 */
export function mcpToolsOf(registry: OperationRegistry): readonly Tool[] {
  return registry.operations
    .filter((entry) => !isHumanOnly(entry.operation))
    .map((entry) => toolOf(entry).tool);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function textResult(
  text: string,
  structured: Record<string, unknown>,
  isError: boolean,
): CallToolResult {
  return { content: [{ type: "text", text }], structuredContent: structured, isError };
}

/**
 * A failed call as an agent receives it: the message in the person's language, and the Kit error's code, key and
 * parameters for programs. Anything else is logged here and reaches the agent as a generic error, without details.
 */
function failureOf(
  error: unknown,
  session: OperationSession,
  translator: Translator,
  operationId: string,
) {
  const t = translator.forLocale(session.locale);
  if (error instanceof ConfirmationPending) {
    const confirmation = {
      id: error.confirmationId,
      status: "pending",
      expiresAt: error.expiresAt.toISOString(),
    };
    return textResult(
      `${t(error.messageKey)}\n${JSON.stringify({ confirmation })}`,
      { confirmation },
      false,
    );
  }
  if (isKitError(error)) {
    // A rate-limited agent learns when to call again (KO-026), as `Retry-After` tells a screen.
    const retry =
      error instanceof RateLimited ? { retryAfterSeconds: error.retryAfterSeconds } : {};
    const data = { code: error.code, key: error.messageKey, params: error.params, ...retry };
    return textResult(
      `${t(error.messageKey, error.params)} (${error.code}, ${error.messageKey})`,
      { error: data },
      true,
    );
  }
  logger.error({ operation: operationId, door: "mcp", error: String(error) }, "operation failed");
  const data = { code: "INTERNAL", key: "kit.error.unexpected", params: {} };
  return textResult(t(data.key), { error: data }, true);
}

export interface McpDoorOptions {
  readonly registry: OperationRegistry;
  readonly invoker: OperationInvoker;
  /** For messages in the person's language. */
  readonly translator: Translator;
  /** The agent token's session; undefined for a missing, unknown or revoked token. */
  readonly authenticate: (request: Request) => Promise<AgentSession | undefined>;
  /**
   * The protected resource metadata's address (RFC 9728, KO-910), named in a refusal's `WWW-Authenticate` so an agent
   * finds Koklo's authorization server and connects without a copied token.
   */
  readonly resourceMetadata?: string;
}

/**
 * A paused agent's refusal (KO-909), in its person's language: since when and by whom, and where to resume it. Its
 * tools stay listed, so it knows what it will do again once resumed.
 */
function pausedRefusal(
  paused: NonNullable<AgentSession["paused"]>,
  session: OperationSession,
  translator: Translator,
) {
  const t = translator.forLocale(session.locale);
  return new Forbidden({
    key: "agents.error.paused",
    params: {
      date: createFormatter(session.locale, session.timeZone).dateTime(paused.at),
      name: paused.by ?? t("kit.actor.formerMember"),
    },
    message: "This agent is paused: its person resumes it in Koklo's Agents app.",
  });
}

/** An MCP server for one request of one agent: stateless, so a revoked token is refused from the next request. */
function serverFor(
  tools: ReadonlyMap<string, McpTool>,
  session: AgentSession,
  { invoker, translator }: McpDoorOptions,
): Server {
  const server = new Server(SERVER_INFO, {
    capabilities: { tools: {} },
    instructions: INSTRUCTIONS,
  });
  // A human-only tool is not offered; called anyway, the invoker refuses it with `kit.error.humanOnly` (KO-911).
  const list = [...tools.values()]
    .filter((item) => !isHumanOnly(item.entry.operation))
    .map((item) => item.tool);
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: list }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const found = tools.get(params.name);
    if (!found) {
      const data = { code: "NOT_FOUND", key: "kit.error.notFound", params: { tool: params.name } };
      return textResult(`Unknown tool ${params.name}`, { error: data }, true);
    }
    const operationId = found.entry.operation.id;
    if (session.paused) {
      return failureOf(
        pausedRefusal(session.paused, session, translator),
        session,
        translator,
        operationId,
      );
    }
    const input = operationInputOf(found.input, params.arguments);
    try {
      const output = await invoker.invoke("mcp", operationId, input, session);
      // Dates and other values become JSON, as the screen's client would see them.
      const json: unknown = JSON.parse(JSON.stringify(output ?? null));
      return {
        content: [{ type: "text", text: JSON.stringify(json) }],
        ...(isRecord(json) ? { structuredContent: json } : {}),
      };
    } catch (error) {
      return failureOf(error, session, translator, operationId);
    }
  });
  return server;
}

/**
 * No token, or a revoked or unknown one: a JSON-RPC error with HTTP 401, before any MCP message is read. The challenge
 * names the protected resource metadata, where the agent finds how to get a token (the MCP authorization flow).
 */
function unauthorized(request: Request, resourceMetadata: string | undefined): Response {
  const body = {
    jsonrpc: "2.0",
    error: {
      code: -32001,
      message: "Authentication failed: the agent token is missing, unknown or revoked.",
    },
    id: null,
  };
  const presented = /^Bearer\s+\S/i.test(request.headers.get("authorization") ?? "");
  const challenge = [
    'Bearer realm="koklo"',
    ...(resourceMetadata ? [`resource_metadata="${resourceMetadata}"`] : []),
    ...(presented ? ['error="invalid_token"'] : []),
  ].join(", ");
  return Response.json(body, { status: 401, headers: { "www-authenticate": challenge } });
}

/** `/mcp`: streamable HTTP, stateless, JSON responses. */
export function mcpDoor(options: McpDoorOptions): (request: Request) => Promise<Response> {
  const tools = new Map(
    options.registry.operations.map((entry) => [entry.tool, toolOf(entry)] as const),
  );
  return async (request) => {
    const session = await options.authenticate(request);
    if (!session) return unauthorized(request, options.resourceMetadata);
    const server = serverFor(tools, session, options);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request);
    } finally {
      await server.close();
    }
  };
}
