#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { designPull, PullError } from "./design-pull.ts";
import { createModule, installModule, NewModuleError } from "./new-module.ts";
import { ConfigError, relayConfigOf, startRelay } from "./relay.ts";

const USAGE = `Usage: koklo <command>

  mcp                    Serve Koklo's tools over stdio for a local agent (Claude Code, Codex, Cursor),
                         relaying to the API. Environment: KOKLO_TOKEN (a personal agent token, required),
                         KOKLO_URL (the Koklo address, default http://localhost:4000).
  design pull <S-nn>     Write a screen's sheet, what the coding agent receives, in .koklo/screens/<S-nn>/
                         (brief.json and brief.md), read with the token's rights. --project <id or name> (or
                         KOKLO_PROJECT) when the person has several projects. Same KOKLO_TOKEN and KOKLO_URL as mcp.
  new module <id>        Create modules/<id> from templates/module, link it into the workspace and compile
                         its messages: \`pnpm dev\` shows it on the desktop. --no-install skips the linking.
`;

/** `koklo new module <id>`: everything for people goes to stderr, like the relay. */
function newModule(args: readonly string[]): number {
  const [kind, id, ...flags] = args;
  if (kind !== "module" || id === undefined) {
    process.stderr.write(USAGE);
    return 1;
  }
  try {
    const { dir } = createModule({ id });
    process.stderr.write(`Created ${dir}\n`);
    if (!flags.includes("--no-install")) installModule(id);
    process.stderr.write(
      `Run \`pnpm dev\`: the ${id} app and its widget are on the desktop's second page.\n`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof NewModuleError ? error.message : String(error);
    process.stderr.write(`koklo new module: ${message}\n`);
    return 1;
  }
}

/** `koklo design pull <S-nn> [--project <id or name>]`: the brief is written under the current folder. */
async function design(args: readonly string[]): Promise<number> {
  const [verb, screen, ...flags] = args;
  if (verb !== "pull" || screen === undefined || screen.startsWith("-")) {
    process.stderr.write(USAGE);
    return 1;
  }
  const at = flags.indexOf("--project");
  const project = (at === -1 ? undefined : flags[at + 1]) ?? process.env.KOKLO_PROJECT?.trim();
  try {
    const { files } = await designPull(relayConfigOf(process.env), {
      screen,
      ...(project ? { project } : {}),
      root: process.cwd(),
    });
    process.stderr.write(`Wrote ${files.join(" and ")}\n`);
    return 0;
  } catch (error) {
    const message =
      error instanceof ConfigError || error instanceof PullError
        ? error.message
        : `Cannot reach Koklo: ${String(error)}`;
    process.stderr.write(`koklo design pull: ${message}\n`);
    return 1;
  }
}

async function mcp(): Promise<number> {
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

/** The `koklo` command. With `mcp`, stdout carries the MCP messages: everything for people goes to stderr. */
async function main(args: readonly string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === "mcp") return mcp();
  if (command === "new") return newModule(rest);
  if (command === "design") return design(rest);
  process.stderr.write(USAGE);
  return command === undefined || command === "help" || command === "--help" ? 0 : 1;
}

const code = await main(process.argv.slice(2));
if (code >= 0) process.exit(code);
