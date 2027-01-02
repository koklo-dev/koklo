#!/usr/bin/env node
import { rmSync } from "node:fs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { DesignError, designPull } from "./design-pull.ts";
import { designPush, pushReport, SUPPORTS, type Support } from "./design-push.ts";
import {
  DeviceLoginError,
  deviceLogin,
  readStoredToken,
  storeToken,
  tokenFileOf,
} from "./device-login.ts";
import { acceptanceReport, ticketsReport } from "./junit.ts";
import { createModule, installModule, NewModuleError } from "./new-module.ts";
import { ConfigError, type RelayConfig, relayConfigOf, startRelay } from "./relay.ts";
import { screenPushReport, ticketsScreenPush } from "./tickets-screen.ts";

const USAGE = `Usage: koklo <command>

  mcp                    Serve Koklo's tools over stdio for a local agent (Claude Code, Codex, Cursor),
                         relaying to the API. --url <Koklo address> (or KOKLO_URL, default
                         http://localhost:4000). Without KOKLO_TOKEN, it connects itself: it prints a code
                         and an address, the person answers in Koklo's Agents window, and the token is kept in
                         ~/.config/koklo/tokens/ for the next start (never shown).
  design pull <S-nn>     Write a screen's sheet, what the coding agent receives, in .koklo/screens/<S-nn>/
                         (brief.json, brief.md, instructions.md for drawing its mockup, and the current mockup's
                         <support>.html), read with the token's rights. --project <id or name> (or KOKLO_PROJECT)
                         when the person has several projects. Same KOKLO_TOKEN and KOKLO_URL as mcp.
  design push <S-nn>     Send a screen's mockup: the phone.html, desktop.html and tablet.html found in
                         .koklo/screens/<S-nn>/, or --phone <file> --desktop <file> --tablet <file>; --address
                         <site address> for the browser frame. Prints Koklo's check. Needs design.write.
  tickets screen push <TK-nnn> --url <built page>
                         Measure the ticket's validated mockup and the built page in one headless browser
                         (Playwright's Chromium), on each validated support, and send both sets of data-k boxes
                         and a capture: Koklo compares them with the drift limit and the pull request's check
                         follows. --head <commit> (or GITHUB_SHA) for the pull request's head commit. Needs
                         tickets.manage.
  tickets report <TK-nnn> --junit <file>
                         Send the tests of a JUnit XML report to the ticket's open pull request: its Tests and
                         scenarios checks follow. --head (or --sha) <commit>, else GITHUB_SHA. Needs tickets.manage.
  acceptance report --junit <file>
                         Send the tests the CI ran on the test environment for the commit it deployed: the
                         acceptance campaign's scenarios follow their @TS-016-1 tags (a feature's @TS-016 counts for
                         all its criteria). --sha <commit> (or GITHUB_SHA), --repository <owner/name> (or
                         GITHUB_REPOSITORY), --project <id or name>. Needs acceptance.manage.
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

/** The value after a flag (`--project <id>`), when the flag is there. */
function flagOf(flags: readonly string[], name: string): string | undefined {
  const at = flags.indexOf(name);
  const value = at === -1 ? undefined : flags[at + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
}

/**
 * `koklo design pull|push <S-nn> [--project <id or name>]`: the brief is written under the current folder, the mockup
 * sent from it.
 */
async function design(args: readonly string[]): Promise<number> {
  const [verb, screen, ...flags] = args;
  if ((verb !== "pull" && verb !== "push") || screen === undefined || screen.startsWith("-")) {
    process.stderr.write(USAGE);
    return 1;
  }
  const project = flagOf(flags, "--project") ?? process.env.KOKLO_PROJECT?.trim();
  try {
    const config = relayConfigOf(process.env);
    if (verb === "pull") {
      const { files } = await designPull(config, {
        screen,
        ...(project ? { project } : {}),
        root: process.cwd(),
      });
      const last = files.at(-1);
      process.stderr.write(
        `Wrote ${files.length > 1 ? `${files.slice(0, -1).join(", ")} and ${last}` : last}\n`,
      );
      return 0;
    }
    const files: Partial<Record<Support, string>> = {};
    for (const support of SUPPORTS) {
      const file = flagOf(flags, `--${support}`);
      if (file) files[support] = file;
    }
    const address = flagOf(flags, "--address");
    const answer = await designPush(config, {
      screen,
      ...(project ? { project } : {}),
      files,
      ...(address ? { address } : {}),
      root: process.cwd(),
    });
    process.stderr.write(pushReport(answer));
    return 0;
  } catch (error) {
    const message =
      error instanceof ConfigError || error instanceof DesignError
        ? error.message
        : `Cannot reach Koklo: ${String(error)}`;
    process.stderr.write(`koklo design ${verb}: ${message}\n`);
    return 1;
  }
}

/** What the person reads when a command fails: its own sentence, else that Koklo could not be reached. */
function failure(command: string, error: unknown): number {
  const message =
    error instanceof ConfigError || error instanceof DesignError
      ? error.message
      : `Cannot reach Koklo: ${String(error)}`;
  process.stderr.write(`koklo ${command}: ${message}\n`);
  return 1;
}

/** `koklo tickets report TK-110 --junit <file> [--head <commit>] [--project <id or name>]` (KO-1288). */
async function ticketsReportCommand(args: readonly string[]): Promise<number> {
  const [ticket, ...flags] = args;
  const junit = flagOf(flags, "--junit");
  if (ticket === undefined || ticket.startsWith("-") || !junit) {
    process.stderr.write(USAGE);
    return 1;
  }
  const project = flagOf(flags, "--project") ?? process.env.KOKLO_PROJECT?.trim();
  const headSha =
    flagOf(flags, "--head") ?? flagOf(flags, "--sha") ?? process.env.GITHUB_SHA?.trim();
  try {
    const { text, failed } = await ticketsReport(relayConfigOf(process.env), {
      ticket,
      junit,
      ...(project ? { project } : {}),
      ...(headSha ? { headSha } : {}),
    });
    process.stderr.write(text);
    return failed > 0 ? 2 : 0;
  } catch (error) {
    return failure("tickets report", error);
  }
}

/**
 * `koklo acceptance report --junit <file> [--sha <commit>] [--repository <owner/name>] [--project <id or name>]`
 * (KO-1003): the CI step after deploying the test environment.
 */
async function acceptance(args: readonly string[]): Promise<number> {
  const [verb, ...flags] = args;
  const junit = flagOf(flags, "--junit");
  const sha = flagOf(flags, "--sha") ?? process.env.GITHUB_SHA?.trim();
  const repository = flagOf(flags, "--repository") ?? process.env.GITHUB_REPOSITORY?.trim();
  if (verb !== "report" || !junit) {
    process.stderr.write(USAGE);
    return 1;
  }
  if (!sha || !repository) {
    process.stderr.write(
      "koklo acceptance report: give the commit deployed (--sha, or GITHUB_SHA) and the repository (--repository owner/name, or GITHUB_REPOSITORY).\n",
    );
    return 1;
  }
  const project = flagOf(flags, "--project") ?? process.env.KOKLO_PROJECT?.trim();
  try {
    const { text, failed } = await acceptanceReport(relayConfigOf(process.env), {
      junit,
      sha,
      repository,
      ...(project ? { project } : {}),
    });
    process.stderr.write(text);
    return failed > 0 ? 2 : 0;
  } catch (error) {
    return failure("acceptance report", error);
  }
}

/** `koklo tickets screen push TK-112 --url <built page> [--head <commit>] [--project <id or name>]`. */
async function tickets(args: readonly string[]): Promise<number> {
  if (args[0] === "report") return ticketsReportCommand(args.slice(1));
  const [noun, verb, ticket, ...flags] = args;
  const url = flagOf(flags, "--url");
  if (
    noun !== "screen" ||
    verb !== "push" ||
    ticket === undefined ||
    ticket.startsWith("-") ||
    !url
  ) {
    process.stderr.write(USAGE);
    return 1;
  }
  const project = flagOf(flags, "--project") ?? process.env.KOKLO_PROJECT?.trim();
  const headSha = flagOf(flags, "--head") ?? process.env.GITHUB_SHA?.trim();
  try {
    const { answer, warnings } = await ticketsScreenPush(relayConfigOf(process.env), {
      ticket,
      url,
      ...(project ? { project } : {}),
      ...(headSha ? { headSha } : {}),
    });
    process.stderr.write(screenPushReport(answer, warnings));
    return answer.passed ? 0 : 2;
  } catch (error) {
    const message =
      error instanceof ConfigError || error instanceof DesignError
        ? error.message
        : `Cannot reach Koklo: ${String(error)}`;
    process.stderr.write(`koklo tickets screen push: ${message}\n`);
    return 1;
  }
}

/** The relay's settings: `KOKLO_TOKEN`, else the token kept for this Koklo, else a device login (KO-910). */
async function relaySettings(
  env: Readonly<Record<string, string | undefined>>,
  fresh: boolean,
): Promise<{ config: RelayConfig; file?: string }> {
  if (env.KOKLO_TOKEN?.trim()) return { config: relayConfigOf(env) };
  const base = new URL(relayConfigOf({ ...env, KOKLO_TOKEN: "-" }).url.origin);
  const file = tokenFileOf(base);
  const kept = fresh ? undefined : readStoredToken(file);
  const token =
    kept ?? (await deviceLogin({ base, say: (line) => process.stderr.write(`${line}\n`) }));
  if (!kept) storeToken(file, token);
  return { config: relayConfigOf({ ...env, KOKLO_TOKEN: token }), file };
}

async function mcp(args: readonly string[]): Promise<number> {
  const url = flagOf(args, "--url");
  const env = url ? { ...process.env, KOKLO_URL: url } : process.env;
  try {
    let settings = await relaySettings(env, false);
    const stop = await startRelay(settings.config, new StdioServerTransport()).catch(
      async (error: unknown) => {
        // A kept token that was unplugged in Koklo: connect again, once.
        if (!settings.file) throw error;
        rmSync(settings.file, { force: true });
        settings = await relaySettings(env, true);
        return startRelay(settings.config, new StdioServerTransport());
      },
    );
    const shutdown = () => void stop().finally(() => process.exit(0));
    process.stdin.on("end", shutdown);
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return -1;
  } catch (error) {
    const message =
      error instanceof ConfigError || error instanceof DeviceLoginError
        ? error.message
        : `Cannot reach Koklo: ${String(error)}`;
    process.stderr.write(`koklo mcp: ${message}\n`);
    return 1;
  }
}

/** The `koklo` command. With `mcp`, stdout carries the MCP messages: everything for people goes to stderr. */
async function main(args: readonly string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === "mcp") return mcp(rest);
  if (command === "new") return newModule(rest);
  if (command === "design") return design(rest);
  if (command === "tickets") return tickets(rest);
  if (command === "acceptance") return acceptance(rest);
  process.stderr.write(USAGE);
  return command === undefined || command === "help" || command === "--help" ? 0 : 1;
}

const code = await main(process.argv.slice(2));
if (code >= 0) process.exit(code);
