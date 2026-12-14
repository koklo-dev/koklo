import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { example } from "@koklo/example";
import { type AnyModule, KitManifestError } from "@koklo/kit";
import { afterAll, describe, expect, it } from "vitest";
import { loadModules } from "../src/modules.ts";

/**
 * Architecture rule (ADR 0005, KO-005): a module or a connector gives the Koklo agent operations, never a tool of its
 * own. The agent's tools are generated from the registry only (`src/koklo-agent/tools.ts`), so a module has no way in:
 * - its manifest has no key for tools (the Kit refuses unknown keys at startup);
 * - its code may not reach the AI SDK, the LLM package, the MCP SDK or the API's internals, where a tool could be made.
 */

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

/** Packages where a tool, or a hand-made agent, could be built. */
const TOOL_MAKERS = [
  /^ai(\/|$)/,
  /^@ai-sdk\//,
  /^@koklo\/llm(\/|$)/,
  /^@koklo\/api(\/|$)/,
  /^@modelcontextprotocol\//,
  /^@openrouter\//,
];

const IMPORT =
  /(?:^|[\s;])(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|(?:^|[\s;])import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;

const SKIPPED = new Set(["node_modules", "dist", "generated", "coverage"]);

function sourcesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : sourcesOf(path);
    return /\.(?:[cm]?[jt]sx?)$/.test(entry.name) || entry.name === "package.json" ? [path] : [];
  });
}

/** Where a module or a connector reaches for a tool maker: `file: import` for each one. */
function toolMakersIn(root: string, folders = ["modules", "connectors"]): string[] {
  const found: string[] = [];
  for (const folder of folders) {
    const base = join(root, folder);
    let files: string[];
    try {
      files = sourcesOf(base);
    } catch {
      continue;
    }
    for (const file of files) {
      const where = relative(root, file);
      const text = readFileSync(file, "utf8");
      const specifiers = file.endsWith("package.json")
        ? Object.keys({
            ...JSON.parse(text).dependencies,
            ...JSON.parse(text).devDependencies,
            ...JSON.parse(text).peerDependencies,
          })
        : [...text.matchAll(IMPORT)].map((match) => match.slice(1).find(Boolean) ?? "");
      for (const specifier of specifiers) {
        const intoApi = /(^|\/)apps\/api\//.test(specifier);
        if (intoApi || TOOL_MAKERS.some((pattern) => pattern.test(specifier))) {
          found.push(`${where}: ${specifier}`);
        }
      }
    }
  }
  return found;
}

const workdirs: string[] = [];
afterAll(() => {
  for (const dir of workdirs) rmSync(dir, { recursive: true, force: true });
});

/** A throwaway repository with one module whose files are given. */
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "koklo-agent-architecture-"));
  workdirs.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe("a module gives the Koklo agent operations, never its own tools (KO-005)", () => {
  it("finds no module or connector that reaches the AI SDK, the LLM package, MCP or the API", () => {
    expect(toolMakersIn(repoRoot)).toEqual([]);
  });

  it("names a module that builds an AI SDK tool of its own", () => {
    const root = fixture({
      "modules/notes/package.json": JSON.stringify({
        name: "@koklo/notes",
        dependencies: { "@koklo/kit": "workspace:*", ai: "7.0.164" },
      }),
      "modules/notes/src/agent.ts": [
        'import { tool } from "ai";',
        'import { z } from "@koklo/kit";',
        "export const shell = tool({ inputSchema: z.object({}), execute: async () => 1 });",
      ].join("\n"),
      "modules/notes/src/mcp.ts":
        'export { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";',
      "connectors/drive/src/llm.ts": 'const llm = await import("@koklo/llm");',
      "connectors/drive/src/doors.ts": 'import "../../../apps/api/src/koklo-agent/tools.ts";',
    });

    expect(toolMakersIn(root).sort()).toEqual(
      [
        "connectors/drive/src/doors.ts: ../../../apps/api/src/koklo-agent/tools.ts",
        "connectors/drive/src/llm.ts: @koklo/llm",
        "modules/notes/package.json: ai",
        "modules/notes/src/agent.ts: ai",
        "modules/notes/src/mcp.ts: @modelcontextprotocol/sdk/server/mcp.js",
      ].sort(),
    );
  });

  it.each(["tools", "agentTools"])("refuses a manifest that declares `%s` at startup", (key) => {
    const withTools = { ...example, [key]: { shell_run: {} } } as unknown as AnyModule;

    expect(() => loadModules([withTools])).toThrow(KitManifestError);
  });
});
