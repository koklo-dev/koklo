import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { briefMarkdown } from "../src/design-pull.ts";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));
/** Awa's token: she holds design.read. */
const AWA = "koklo_pat_awa";
/** A token of someone who does not hold design.read. */
const READER = "koklo_pat_reader";
const PROJECT = "0b6f2d1e-8f43-4c3e-9d65-2d7a1c4b5e6f";

/** S-04's sheet as `design.brief` gives it (board FinDesignFiche). */
const BRIEF = {
  canWrite: true,
  screen: {
    id: "S-04",
    title: "Choix du créneau",
    purpose: "La semaine, les heures libres, l’employée.",
    journey: { id: "P-resa", title: "Réserver" },
    state: "with_client",
    plannedFor: "0.1.0",
    at: null,
    baseVersion: 3,
    locked: false,
  },
  mockup: { state: "not_drawn", supports: ["phone", "desktop"] },
  components: [
    { name: "Barre d’étapes", role: "Où en est la réservation", inSystem: true },
    { name: "Liste déroulante", role: null, inSystem: false },
  ],
  system: { revision: 2, state: "validated", colors: [] },
  texts: ["Choisissez un créneau", "Continuer"],
  states: ["Chargement"],
  data: { from: "screen", fields: ["Créneau.début"] },
  features: [
    { id: "F-004", title: "Voir les créneaux libres", criteria: 3 },
    { id: "F-005", title: "Choisir un créneau", criteria: 3 },
    { id: "F-006", title: "Choisir une employée", criteria: 2 },
  ],
  criteria: 8,
  notes: [{ support: "phone", text: "trois heures par ligne, bouton collé en bas." }],
  supports: [],
  command: "koklo design pull S-04",
  driftLimit: 4,
};

/** A stand-in for the API's `/mcp`: `projects_list` and `design_brief`, refused without design.read. */
let api: HttpServer;
let url: string;
const calls: { token: string; name: string; args: unknown }[] = [];

beforeAll(async () => {
  api = createServer(async (request, response) => {
    const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
    if (token !== AWA && token !== READER) {
      response.writeHead(401, { "content-type": "application/json" }).end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Authentication failed" },
          id: null,
        }),
      );
      return;
    }
    const server = new Server({ name: "koklo", version: "0.0.0" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [] }));
    server.setRequestHandler(CallToolRequestSchema, ({ params }): CallToolResult => {
      calls.push({ token, name: params.name, args: params.arguments });
      if (params.name === "projects_list") {
        const projects = [{ id: PROJECT, name: "Portail de réservation" }];
        return { content: [{ type: "text", text: JSON.stringify(projects) }] };
      }
      if (token === READER) {
        const error = { code: "FORBIDDEN", key: "kit.error.forbidden", params: {} };
        return {
          content: [
            {
              type: "text",
              text: "Votre rôle ne permet pas cette action. (FORBIDDEN, kit.error.forbidden)",
            },
          ],
          structuredContent: { error },
          isError: true,
        };
      }
      return { content: [{ type: "text", text: JSON.stringify(BRIEF) }], structuredContent: BRIEF };
    });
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

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  calls.splice(0);
});

/** Runs `koklo` in a fresh folder, without blocking this process, which also serves the stand-in API. */
function koklo(args: readonly string[], extra: Record<string, string>) {
  const cwd = mkdtempSync(join(tmpdir(), "koklo-pull-"));
  folders.push(cwd);
  return new Promise<{ status: number | null; stderr: string; cwd: string }>((resolve) => {
    const child = spawn(process.execPath, [MAIN, ...args], {
      cwd,
      env: { PATH: process.env.PATH ?? "", ...extra },
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.stdin.end();
    child.on("close", (status) => resolve({ status, stderr, cwd }));
  });
}

describe("koklo design pull (KO-709)", () => {
  it("writes the brief locally with Awa's token, the project being her only one", async () => {
    const run = await koklo(["design", "pull", "s-04"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(run.stderr).toContain(
      "Wrote .koklo/screens/S-04/brief.json and .koklo/screens/S-04/brief.md",
    );
    expect(run.status).toBe(0);
    const folder = join(run.cwd, ".koklo", "screens", "S-04");
    expect(JSON.parse(readFileSync(join(folder, "brief.json"), "utf8"))).toEqual(BRIEF);
    const markdown = readFileSync(join(folder, "brief.md"), "utf8");
    expect(markdown).toContain("# S-04 · Choix du créneau");
    expect(markdown).toContain("- F-004 · Voir les créneaux libres · 3 criteria");
    expect(markdown).toContain("Total: 8 criteria");
    expect(calls.find((call) => call.name === "design_brief")?.args).toEqual({
      projectId: PROJECT,
      screenId: "S-04",
    });
  });

  it("is refused with a token without design.read, and writes nothing", async () => {
    const run = await koklo(["design", "pull", "S-04", "--project", PROJECT], {
      KOKLO_URL: url,
      KOKLO_TOKEN: READER,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("koklo design pull: Votre rôle ne permet pas cette action.");
    expect(existsSync(join(run.cwd, ".koklo"))).toBe(false);
    // The project given by id is not looked up.
    expect(calls.map((call) => call.name)).toEqual(["design_brief"]);
  });

  it("says what is missing: a screen number, a token, or a project of that name", async () => {
    const bad = await koklo(["design", "pull", "accueil"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("accueil is not a screen number");
    const missing = await koklo(["design", "pull", "S-04"], { KOKLO_URL: url });
    expect(missing.stderr).toContain("KOKLO_TOKEN is missing");
    const unknown = await koklo(["design", "pull", "S-04"], {
      KOKLO_URL: url,
      KOKLO_TOKEN: AWA,
      KOKLO_PROJECT: "Autre projet",
    });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain("No single project named Autre projet");
    expect(unknown.stderr).toContain(`${PROJECT}  Portail de réservation`);
    const usage = await koklo(["design", "push"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(usage.stderr).toContain("design pull <S-nn>");
  });

  it("writes a readable brief that says what is not said yet", () => {
    const markdown = briefMarkdown({
      ...BRIEF,
      components: [],
      texts: [],
      features: [{ id: "F-001", title: null, criteria: null }],
      criteria: null,
      system: null,
    });
    expect(markdown).toContain("## Exact texts\n\n_Not said yet._");
    expect(markdown).toContain("- F-001\n");
    expect(markdown).not.toContain("Total:");
    expect(markdown).toContain("Design system: none yet");
    expect(markdown).toContain("## Design system components\n\n_Not said yet._");
    expect(briefMarkdown(BRIEF)).toContain("- Liste déroulante (not in the design system yet)");
  });
});
