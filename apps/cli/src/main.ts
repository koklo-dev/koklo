#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ConfigError, relayConfigOf, startRelay } from "./relay.ts";

const USAGE = `Usage: koklo mcp

  mcp    Serve Koklo's tools over stdio for a local agent (Claude Code, Codex, Cursor),
         relaying to the API. Environment: KOKLO_TOKEN (a personal agent token, required),
         KOKLO_URL (the Koklo address, default http://localhost:4000).
`;

/** The `koklo` command. stdout carries the MCP messages: everything for people goes to stderr. */
async function main(args: readonly string[]): Promise<number> {
  const [command] = args;
  if (command !== "mcp") {
    process.stderr.write(USAGE);
    return command === undefined || command === "help" || command === "--help" ? 0 : 1;
  }
  try {
    const stop = await startRelay(relayConfigOf(process.env), new StdioServerTransport());
    const shutdown = () => void stop().finally(() => process.exit(0));
    process.stdin.on("end", shutdown);
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return -1;
  } catch (error) {
    const message =
      error instanceof ConfigError ? error.message : `Cannot reach Koklo: ${String(error)}`;
    process.stderr.write(`koklo mcp: ${message}\n`);
    return 1;
  }
}

const code = await main(process.argv.slice(2));
if (code >= 0) process.exit(code);
