import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { answerOf, connect, DesignError, projectOf } from "./design-pull.ts";
import type { RelayConfig } from "./relay.ts";
import { ticketOf } from "./tickets-screen.ts";

/** A test as Koklo takes it (`tickets.reportTests`, `acceptance.reportRun`): its name, outcome and scenario tags. */
export interface JunitTest {
  readonly name: string;
  readonly outcome: "passed" | "failed" | "skipped";
  readonly tags?: string[];
}

/** `@TS-016-1`, `@TS-016`: the scenario tags a property, a name or a class name may hold. */
const SCENARIO_TAG = /@TS-\d{1,6}(?:-\d{1,3})?(?!\d)/gi;
const NAME_MAX = 500;
const TAGS_MAX = 20;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** An attribute's text with its XML entities read (`&amp;`, `&#233;`, `&#xE9;`). */
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) return String.fromCodePoint(Number(entity.slice(1)));
    return ENTITIES[entity.toLowerCase()] ?? whole;
  });
}

/** The attributes of an opening tag, by name. */
function attributesOf(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const found of tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    const [, name, , double, single] = found;
    if (name) attributes[name] = decode(double ?? single ?? "");
  }
  return attributes;
}

/**
 * The test cases of a JUnit XML report (Vitest, Playwright, Jest, pytest, Maven…), in order: each one's name (its
 * class name before it when it has one), its outcome (a `failure` or an `error` fails it, `skipped` skips it) and the
 * scenario tags its properties hold (`<property name="tag" value="@TS-016-1"/>`, or a property named after the tag).
 * The tags of its name are read by Koklo itself.
 */
export function parseJunit(xml: string): JunitTest[] {
  const body = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const tests: JunitTest[] = [];
  const testcase = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase\s*>)/g;
  for (const found of body.matchAll(testcase)) {
    const attributes = attributesOf(found[1] ?? "");
    const inner = found[3] ?? "";
    const name = attributes.name?.trim() ?? "";
    if (!name) continue;
    const className = attributes.classname?.trim();
    const full = (className && !name.includes(className) ? `${className} › ${name}` : name).slice(
      0,
      NAME_MAX,
    );
    const outcome = /<(failure|error)\b/.test(inner)
      ? "failed"
      : /<skipped\b/.test(inner)
        ? "skipped"
        : "passed";
    const tags = new Set<string>();
    for (const property of inner.matchAll(/<property\b([^>]*?)\/?>/g)) {
      const { name: key = "", value = "" } = attributesOf(property[1] ?? "");
      for (const tag of `${key} ${value}`.match(SCENARIO_TAG) ?? []) tags.add(tag.toUpperCase());
    }
    const list = [...tags].slice(0, TAGS_MAX);
    tests.push({ name: full, outcome, ...(list.length > 0 ? { tags: list } : {}) });
  }
  return tests;
}

/** The tests of a JUnit file, refused with a sentence when it cannot be read or holds none. */
export function readJunit(file: string, root = process.cwd()): JunitTest[] {
  let xml: string;
  try {
    xml = readFileSync(resolve(root, file), "utf8");
  } catch {
    throw new DesignError(`Cannot read the JUnit report ${file}.`);
  }
  const tests = parseJunit(xml);
  if (tests.length === 0) throw new DesignError(`${file} holds no test case.`);
  return tests;
}

/** `passed 118 of 120`: what a report counts. */
const counted = (tests: readonly JunitTest[]) => {
  const passed = tests.filter((test) => test.outcome === "passed").length;
  return `${passed} of ${tests.length} tests passed`;
};

export interface AcceptanceReportOptions {
  readonly junit: string;
  readonly project?: string;
  /** The commit the test environment runs (the CI's `GITHUB_SHA`). */
  readonly sha: string;
  /** `owner/name` (the CI's `GITHUB_REPOSITORY`). */
  readonly repository: string;
  readonly root?: string;
}

/** What `acceptance.reportRun` answers, as far as the command prints it. */
interface RunAnswer {
  readonly campaign: string;
  readonly commit: string;
  readonly taken: boolean;
  readonly scenarios: { readonly passed: number; readonly failed: number; readonly toPlay: number };
  readonly returnsOpened: number;
}

/**
 * `koklo acceptance report --junit <file>` (KO-1003): the tests the CI ran on the test environment, sent for the commit
 * it deployed with the person's token (`acceptance.reportRun`); prints where the campaign's scenarios stand.
 */
export async function acceptanceReport(
  config: RelayConfig,
  options: AcceptanceReportOptions,
): Promise<{ text: string; failed: number }> {
  const tests = readJunit(options.junit, options.root);
  const client = await connect(config);
  try {
    return await sendRun(client, await projectOf(client, options.project), tests, options);
  } finally {
    await client.close();
  }
}

/** A client of Koklo's tools, as far as the reports call them. */
interface ToolClient {
  callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
}

/** Sends a run to `acceptance.reportRun` and says where the campaign's scenarios stand. */
export async function sendRun(
  client: ToolClient,
  projectId: string,
  tests: readonly JunitTest[],
  options: { readonly sha: string; readonly repository: string },
): Promise<{ text: string; failed: number }> {
  const answer = answerOf(
    (await client.callTool({
      name: "acceptance_reportRun",
      arguments: { projectId, repository: options.repository, commit: options.sha, tests },
    })) as CallToolResult,
  ) as RunAnswer;
  const { scenarios } = answer;
  const lines = [
    `Reported ${counted(tests)} on ${answer.commit.slice(0, 7)} for campaign ${answer.campaign}.`,
    answer.taken
      ? `Scenarios: ${scenarios.passed} passed, ${scenarios.failed} failed, ${scenarios.toPlay} left to the team.`
      : `The report of ${answer.campaign} was sent: the run is kept, the campaign stays on its commit.`,
    ...(answer.returnsOpened > 0
      ? [`${answer.returnsOpened} return(s) to classify opened for the failed scenarios.`]
      : []),
    "",
  ];
  return { text: lines.join("\n"), failed: answer.taken ? scenarios.failed : 0 };
}

export interface TicketsReportOptions {
  readonly ticket: string;
  readonly junit: string;
  readonly project?: string;
  /** The pull request's head commit (the CI's `GITHUB_SHA`, 40 or 64 hexadecimal characters). */
  readonly headSha?: string;
  readonly root?: string;
}

/**
 * `koklo tickets report TK-110 --junit <file>` (KO-1288, folded in KO-1003): the tests the CI ran on the ticket's pull
 * request (`tickets.reportTests`); prints its Tests check.
 */
export async function ticketsReport(
  config: RelayConfig,
  options: TicketsReportOptions,
): Promise<{ text: string; failed: number }> {
  const ticket = ticketOf(options.ticket);
  const tests = readJunit(options.junit, options.root);
  const client = await connect(config);
  try {
    const projectId = await projectOf(client, options.project);
    return await sendTicketTests(client, projectId, tests, { ...options, ticket });
  } finally {
    await client.close();
  }
}

/** Sends a pull request's tests to `tickets.reportTests`; a head commit that is not a full SHA is left out. */
export async function sendTicketTests(
  client: ToolClient,
  projectId: string,
  tests: readonly JunitTest[],
  options: { readonly ticket: string; readonly headSha?: string },
): Promise<{ text: string; failed: number }> {
  const headSha = options.headSha && /^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(options.headSha);
  answerOf(
    (await client.callTool({
      name: "tickets_reportTests",
      arguments: {
        projectId,
        ticket: options.ticket,
        tests,
        ...(headSha ? { headSha: options.headSha } : {}),
      },
    })) as CallToolResult,
  );
  const failed = tests.filter((test) => test.outcome === "failed").length;
  return { text: `Reported ${counted(tests)} for ${options.ticket}.\n`, failed };
}
