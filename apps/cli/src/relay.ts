import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

/** Where the API is and which personal token to use: `KOKLO_URL` and `KOKLO_TOKEN`. */
export interface RelayConfig {
  readonly url: URL;
  readonly token: string;
}

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

/** Reads the relay's settings from the environment, with a readable error for each missing one. */
export function relayConfigOf(env: Readonly<Record<string, string | undefined>>): RelayConfig {
  const token = env.KOKLO_TOKEN?.trim();
  if (!token) {
    throw new ConfigError(
      "KOKLO_TOKEN is missing: create a personal agent token in Koklo and set it in the agent's MCP settings.",
    );
  }
  const raw = env.KOKLO_URL?.trim() || "http://localhost:4000";
  let url: URL;
  try {
    url = new URL("/mcp", raw);
  } catch {
    throw new ConfigError(`KOKLO_URL is not a URL: ${raw}`);
  }
  return { url, token };
}

/**
 * `koklo mcp` (KO-004): an MCP server on stdio for a local agent, relaying every request to the API's `/mcp` with the
 * person's token. It holds no tool of its own: the list and every call come from the API, so the tools are the same
 * as over HTTP, with the same permissions, confirmations and activity log.
 */
export async function startRelay(
  config: RelayConfig,
  local: Transport,
): Promise<() => Promise<void>> {
  const upstream = new Client({ name: "koklo-cli", version: "0.0.0" });
  await upstream.connect(
    new StreamableHTTPClientTransport(config.url, {
      requestInit: { headers: { authorization: `Bearer ${config.token}` } },
    }),
  );
  const server = new Server(
    { name: "koklo", version: upstream.getServerVersion()?.version ?? "0.0.0" },
    {
      capabilities: { tools: {} },
      ...(upstream.getInstructions() ? { instructions: upstream.getInstructions() } : {}),
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, ({ params }) => upstream.listTools(params));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => upstream.callTool(params));
  await server.connect(local);
  return async () => {
    await server.close();
    await upstream.close();
  };
}
