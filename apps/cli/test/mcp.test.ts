import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { relayConfigOf } from "../src/relay.ts";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const TOKEN = "koklo_pat_test";

const hello: Tool = {
  name: "example_hello",
  description: "Says hello.",
  inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
};

/** A stand-in for the API's `/mcp`: one tool, and the bearer token checked on every request. */
let api: HttpServer;
let url: string;
const seen: string[] = [];

beforeAll(async () => {
  api = createServer(async (request, response) => {
    seen.push(request.headers.authorization ?? "");
    if (request.headers.authorization !== `Bearer ${TOKEN}`) {
      response.writeHead(401, { "content-type": "application/json" }).end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Authentication failed" },
          id: null,
        }),
      );
      return;
    }
    const server = new Server(
      { name: "koklo", version: "0.0.0" },
      { capabilities: { tools: {} }, instructions: "Koklo's operations." },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [hello] }));
    server.setRequestHandler(CallToolRequestSchema, ({ params }) => ({
      content: [{ type: "text", text: `Hello ${String(params.arguments?.name)}!` }],
    }));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(request, response);
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => api.close(resolve));
});

const env = (extra: Record<string, string>) => ({ PATH: process.env.PATH ?? "", ...extra });

/** Runs `koklo` to its end, without blocking this process, which also serves the stand-in API. */
function koklo(args: readonly string[], extra: Record<string, string> = {}) {
  return new Promise<{ status: number | null; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [MAIN, ...args], { env: env(extra) });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.stdin.end();
    child.on("close", (status) => resolve({ status, stderr }));
  });
}

describe("koklo mcp (KO-004)", () => {
  it("serves the API's tools over stdio and relays calls with the token", async () => {
    const local = new Client({ name: "local-agent", version: "1.0.0" });
    await local.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [MAIN, "mcp"],
        env: env({ KOKLO_URL: url, KOKLO_TOKEN: TOKEN }),
        stderr: "pipe",
      }),
    );
    try {
      expect((await local.listTools()).tools).toEqual([hello]);
      expect(local.getInstructions()).toBe("Koklo's operations.");
      const result = (await local.callTool({
        name: "example_hello",
        arguments: { name: "Léa" },
      })) as CallToolResult;
      expect(result.content).toEqual([{ type: "text", text: "Hello Léa!" }]);
      expect(seen.every((header) => header === `Bearer ${TOKEN}`)).toBe(true);
    } finally {
      await local.close();
    }
  });

  it("stops with a readable message where it cannot connect itself, or with a refused token", async () => {
    // Without a token it asks Koklo for a device code (KO-910): this stand-in API gives none.
    const missing = await koklo(["mcp", "--url", url], {
      HOME: mkdtempSync(join(tmpdir(), "koklo-")),
    });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(
      /koklo mcp: (Cannot reach Koklo|Koklo did not give a device code)/,
    );

    const refused = await koklo(["mcp"], { KOKLO_URL: url, KOKLO_TOKEN: "koklo_pat_revoked" });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("Authentication failed");
  });

  it("prints its usage for an unknown command", async () => {
    const unknown = await koklo(["nope"]);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain("Usage: koklo <command>");
    expect(unknown.stderr).toContain("  mcp ");
    expect(unknown.stderr).toContain("  new module <id> ");
  });

  it("reads KOKLO_URL and KOKLO_TOKEN", () => {
    expect(relayConfigOf({ KOKLO_TOKEN: "t", KOKLO_URL: "https://koklo.example/" })).toEqual({
      url: new URL("https://koklo.example/mcp"),
      token: "t",
    });
    expect(relayConfigOf({ KOKLO_TOKEN: "t" }).url.href).toBe("http://localhost:4000/mcp");
    expect(() => relayConfigOf({ KOKLO_TOKEN: "t", KOKLO_URL: "not a url" })).toThrow(
      "KOKLO_URL is not a URL",
    );
  });
});
