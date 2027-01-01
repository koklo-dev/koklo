import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  mockup: { state: "not_drawn", supports: ["phone", "desktop"], revision: null, documents: [] },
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

/**
 * S-04's sheet where the Data and Technical modules are on (KO-1311): `Créneau.début` read from the Data deliverable,
 * typed, `Créneau.libre` not in it, and the operations its features call.
 */
const TYPED = {
  ...BRIEF,
  data: {
    from: "data",
    fields: ["Créneau.début", "Créneau.libre"],
    typed: [
      {
        name: "Créneau.début",
        table: "creneaux",
        tableTitle: "Créneaux",
        field: "debut",
        type: "timestamp",
        required: true,
        note: null,
        reference: null,
        personal: false,
      },
    ],
    missing: ["Créneau.libre"],
  },
  operations: [
    {
      id: "cre.list",
      title: "Lister les créneaux libres",
      call: "GET /creneaux",
      who: "Cliente",
      access: "read",
      features: ["F-004"],
    },
    {
      id: "rdv.create",
      title: "Réserver un créneau",
      call: "POST /rendez-vous",
      who: "Cliente",
      access: "write",
      features: ["F-005", "F-006"],
    },
  ],
};
/** Whether the stand-in answers S-04 with the Data and Technical modules on. */
let dataOn = false;

/** S-05's sheet once drawn (KO-804): the current mockup's HTML and the drawing instructions come with it. */
const DRAWN = {
  ...BRIEF,
  screen: { ...BRIEF.screen, id: "S-05", title: "Vos coordonnées", state: "to_review" },
  mockup: {
    state: "drawn",
    supports: ["phone", "desktop"],
    revision: 2,
    documents: [
      { support: "phone", html: "<!doctype html><p>phone</p>" },
      { support: "desktop", html: "<!doctype html><p>desktop</p>" },
    ],
  },
  instructions: "# Drawing S-05: instructions for the agent\n",
  command: "koklo design pull S-05",
};

/** Koklo's answer to a push: version 3, the script removed, the message not drawn (KO-803's lines). */
const pushAnswer = (supports: string[]) => ({
  screen: "S-05",
  revision: 3,
  supports,
  removed: { phone: ["<script>"] },
  previousState: "to_review",
  check: {
    lines: [
      { id: "charte", status: "passed", detail: "Only the charte's colours and fonts are used." },
      {
        id: "states",
        status: "warning",
        detail: 'States to code not drawn (data-state): "Message « téléphone mal écrit »".',
      },
    ],
  },
  drawing: null,
});

/**
 * A stand-in for the API's `/mcp`: `projects_list`, `design_brief` and `mockups_push`, refused without design.read
 * (and design.write).
 */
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
      if (params.name === "mockups_push") {
        const sent = Object.keys((params.arguments as { documents: object }).documents);
        const answer = pushAnswer(sent);
        return {
          content: [{ type: "text", text: JSON.stringify(answer) }],
          structuredContent: answer,
        };
      }
      const brief =
        (params.arguments as { screenId: string }).screenId === "S-05"
          ? DRAWN
          : dataOn
            ? TYPED
            : BRIEF;
      return { content: [{ type: "text", text: JSON.stringify(brief) }], structuredContent: brief };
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
  dataOn = false;
});

/** Runs `koklo` in a fresh folder, without blocking this process, which also serves the stand-in API. */
function koklo(
  args: readonly string[],
  extra: Record<string, string>,
  files: Record<string, string> = {},
) {
  const cwd = mkdtempSync(join(tmpdir(), "koklo-pull-"));
  folders.push(cwd);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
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
    expect(usage.stderr).toContain("design push <S-nn>");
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

describe("koklo design pull with the Data and Technical deliverables (KO-1311)", () => {
  it("writes Créneau.début typed from Data, flags what Data does not hold, and names the operations", async () => {
    dataOn = true;
    const run = await koklo(["design", "pull", "S-04"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(run.status).toBe(0);
    const folder = join(run.cwd, ".koklo", "screens", "S-04");
    expect(
      JSON.parse(readFileSync(join(folder, "brief.json"), "utf8")).data.typed[0],
    ).toMatchObject({
      name: "Créneau.début",
      table: "creneaux",
      field: "debut",
      type: "timestamp",
    });
    const markdown = readFileSync(join(folder, "brief.md"), "utf8");
    expect(markdown).toContain(
      "## Data shown\n\nFrom the Data deliverable, typed:\n\n- Créneau.début → `creneaux.debut`: timestamp, required\n- Créneau.libre — not in the Data deliverable: ask before adding it\n",
    );
    expect(markdown).toContain("## Operations it calls");
    expect(markdown).toContain(
      "- `cre.list` · `GET /creneaux` · Lister les créneaux libres (Cliente)",
    );
    expect(markdown).toContain(
      "- `rdv.create` · `POST /rendez-vous` · Réserver un créneau (Cliente)",
    );
  });

  it("keeps the sheet's list and names no operation without them", () => {
    const markdown = briefMarkdown(BRIEF);
    expect(markdown).toContain("## Data shown\n\n- Créneau.début\n");
    expect(markdown).not.toContain("## Operations it calls");
  });
});

describe("koklo design pull and push a mockup (KO-804)", () => {
  it("pulls the current mockup's HTML and the drawing instructions beside the brief", async () => {
    const run = await koklo(["design", "pull", "S-05"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(run.status).toBe(0);
    expect(run.stderr).toContain(
      "Wrote .koklo/screens/S-05/brief.json, .koklo/screens/S-05/brief.md, .koklo/screens/S-05/instructions.md, .koklo/screens/S-05/phone.html and .koklo/screens/S-05/desktop.html",
    );
    const folder = join(run.cwd, ".koklo", "screens", "S-05");
    expect(readFileSync(join(folder, "phone.html"), "utf8")).toBe("<!doctype html><p>phone</p>");
    expect(readFileSync(join(folder, "instructions.md"), "utf8")).toContain(
      "instructions for the agent",
    );
    const markdown = readFileSync(join(folder, "brief.md"), "utf8");
    expect(markdown).toContain("Drawn, version 2 · supports: phone, desktop");
    expect(markdown).toContain("instructions.md says how to draw the mockup.");
  });

  it("pushes the files pull left, and prints Koklo's check", async () => {
    const run = await koklo(
      ["design", "push", "s-05"],
      { KOKLO_URL: url, KOKLO_TOKEN: AWA },
      {
        ".koklo/screens/S-05/phone.html": "<p>new phone</p>",
        ".koklo/screens/S-05/desktop.html": "<p>new desktop</p>",
      },
    );
    expect(run.status).toBe(0);
    expect(run.stderr).toContain(
      "Pushed S-05: version 3 on phone, desktop. It is to review in Koklo.",
    );
    expect(run.stderr).toContain("Removed from phone.html: <script>.");
    expect(run.stderr).toContain("  ✓ Only the charte's colours and fonts are used.");
    expect(run.stderr).toContain(
      '  ! States to code not drawn (data-state): "Message « téléphone mal écrit »".',
    );
    expect(run.stderr).toContain("One warning: fix it and push again when you can.");
    expect(calls.find((call) => call.name === "mockups_push")?.args).toEqual({
      projectId: PROJECT,
      screenId: "S-05",
      documents: { phone: "<p>new phone</p>", desktop: "<p>new desktop</p>" },
    });
  });

  it("pushes the files named, with the site's address", async () => {
    const run = await koklo(
      ["design", "push", "S-05", "--phone", "out/s05.html", "--address", "reserver.salon.fr"],
      { KOKLO_URL: url, KOKLO_TOKEN: AWA },
      { "out/s05.html": "<p>named</p>" },
    );
    expect(run.status).toBe(0);
    expect(calls.find((call) => call.name === "mockups_push")?.args).toEqual({
      projectId: PROJECT,
      screenId: "S-05",
      documents: { phone: "<p>named</p>" },
      address: "reserver.salon.fr",
    });
  });

  it("is refused with a token without design.write, and says when there is nothing to push", async () => {
    const refused = await koklo(
      ["design", "push", "S-05", "--project", PROJECT],
      { KOKLO_URL: url, KOKLO_TOKEN: READER },
      { ".koklo/screens/S-05/phone.html": "<p>phone</p>" },
    );
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("koklo design push: Votre rôle ne permet pas cette action.");
    const empty = await koklo(["design", "push", "S-05"], { KOKLO_URL: url, KOKLO_TOKEN: AWA });
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain("Nothing to push: write .koklo/screens/S-05/phone.html");
    expect(calls.filter((call) => call.name === "mockups_push")).toHaveLength(1);
  });
});
