import { isKitError, type Translator, z } from "@koklo/kit";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import {
  ConfirmationPending,
  type OperationInvoker,
  type OperationSession,
} from "../operations/invoke.ts";
import type { OperationRegistry, RegisteredOperation } from "../operations/registry.ts";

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

type InputSchema = Tool["inputSchema"];

interface McpTool {
  readonly entry: RegisteredOperation;
  readonly tool: Tool;
  /** True when the operation's input is not an object: the tool takes it as `{ input }`. */
  readonly wrapped: boolean;
}

/** The JSON schema of what a caller sends (zod 4's `toJSONSchema`, input side), as an object for MCP. */
function inputSchemaOf(entry: RegisteredOperation): { schema: InputSchema; wrapped: boolean } {
  const { $schema: _dialect, ...json } = z.toJSONSchema(entry.operation.input, {
    io: "input",
    unrepresentable: "any",
  }) as Record<string, unknown>;
  if (json.type === "object") return { schema: json as InputSchema, wrapped: false };
  return {
    schema: { type: "object", properties: { input: json }, required: ["input"] },
    wrapped: true,
  };
}

function toolOf(entry: RegisteredOperation): McpTool {
  const { operation } = entry;
  const { schema, wrapped } = inputSchemaOf(entry);
  return {
    entry,
    wrapped,
    tool: {
      name: entry.tool,
      title: operation.id,
      description: operation.summary,
      inputSchema: schema,
      annotations: {
        readOnlyHint: operation.effect === "read",
        destructiveHint: operation.effect === "irreversible",
        openWorldHint: false,
      },
    },
  };
}

/** The tools of a registry: the same list for every person, whatever their permissions (ADR 0005). */
export function mcpToolsOf(registry: OperationRegistry): readonly Tool[] {
  return registry.operations.map((entry) => toolOf(entry).tool);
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
    const data = { code: error.code, key: error.messageKey, params: error.params };
    return textResult(
      `${t(error.messageKey, error.params)} (${error.code}, ${error.messageKey})`,
      { error: data },
      true,
    );
  }
  console.error(
    JSON.stringify({ level: "error", operation: operationId, door: "mcp", error: String(error) }),
  );
  const data = { code: "INTERNAL", key: "kit.error.unexpected", params: {} };
  return textResult(t(data.key), { error: data }, true);
}

export interface McpDoorOptions {
  readonly registry: OperationRegistry;
  readonly invoker: OperationInvoker;
  /** For messages in the person's language. */
  readonly translator: Translator;
  /** The agent token's session; undefined for a missing, unknown or revoked token. */
  readonly authenticate: (request: Request) => Promise<OperationSession | undefined>;
}

/** An MCP server for one request of one agent: stateless, so a revoked token is refused from the next request. */
function serverFor(
  tools: ReadonlyMap<string, McpTool>,
  session: OperationSession,
  { invoker, translator }: McpDoorOptions,
): Server {
  const server = new Server(SERVER_INFO, {
    capabilities: { tools: {} },
    instructions: INSTRUCTIONS,
  });
  const list = [...tools.values()].map((item) => item.tool);
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: list }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const found = tools.get(params.name);
    if (!found) {
      const data = { code: "NOT_FOUND", key: "kit.error.notFound", params: { tool: params.name } };
      return textResult(`Unknown tool ${params.name}`, { error: data }, true);
    }
    const args = params.arguments ?? {};
    const input = found.wrapped ? args.input : args;
    const operationId = found.entry.operation.id;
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

/** No token, or a revoked or unknown one: a JSON-RPC error with HTTP 401, before any MCP message is read. */
function unauthorized(): Response {
  const body = {
    jsonrpc: "2.0",
    error: {
      code: -32001,
      message: "Authentication failed: the agent token is missing, unknown or revoked.",
    },
    id: null,
  };
  return Response.json(body, {
    status: 401,
    headers: { "www-authenticate": 'Bearer realm="koklo", error="invalid_token"' },
  });
}

/** `/mcp`: streamable HTTP, stateless, JSON responses. */
export function mcpDoor(options: McpDoorOptions): (request: Request) => Promise<Response> {
  const tools = new Map(
    options.registry.operations.map((entry) => [entry.tool, toolOf(entry)] as const),
  );
  return async (request) => {
    const session = await options.authenticate(request);
    if (!session) return unauthorized();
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
