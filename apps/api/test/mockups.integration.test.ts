import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import { coreRoleGrants, coreShares, coreSpaceModules, type Database, projects } from "@koklo/db";
import { finDesignEntities } from "@koklo/design";
import { productSpace } from "@koklo/kit";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-804 over Postgres and the real doors: Awa launches the drawing of S-06 on the screen for one of her agent tokens,
 * her local agent finds the session over MCP, reports its steps and pushes, and the screen is to review with Koklo's
 * check; a person without design.write cannot push.
 */
let db: Database;
let pool: pg.Pool;
let base: string;
let projectId: string;
let stop: () => Promise<void>;
const clients: Client[] = [];
const people: Record<string, Actor> = {};

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["moussa", "Moussa Keita", "dev"],
    ["marie", "Marie Lefèvre", "client"],
  ] as const) {
    await seedMember(db, { id, name }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name,
      email: `${id}@example.com`,
      image: null,
      organizationId: "org-a",
      role,
    };
  }
  const space = await defaultSpaceOf(db, "org-a", productSpace, "awa");
  const [row] = await db
    .insert(projects)
    .values({
      organizationId: "org-a",
      spaceId: space.id,
      name: "Portail",
      repoOwner: "atelier",
      repoName: "portail",
    })
    .returning();
  projectId = row!.id;
  const [hers] = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie"));
  await db.insert(coreShares).values({
    organizationId: "org-a",
    resourceKind: "project",
    resourceId: projectId,
    fromSpaceId: space.id,
    toSpaceId: hers!.scopeId,
  });
  // Board FinDesign's Design: the validated list of 14 screens, S-06 to draw.
  const codecs = defaultCodecs();
  const author = { id: "awa", name: "Awa Diallo", email: "awa@example.com" };
  for (const entity of finDesignEntities("marie")) {
    await writeEntity(db, codecs, {
      op: "create",
      kind: entity.kind,
      data: entity.data,
      projectId,
      author,
    });
  }
  const { app } = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "design", "mockups"],
  });
  const port = await freePort();
  const server = serve({ fetch: app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop();
});

afterAll(async () => {
  await pool?.end();
});

/** An operation on the screen's door, as `user`. */
async function screen(user: string, operation: string, input: Record<string, unknown>) {
  const response = await fetch(`${base}/rpc/${operation.replace(".", "/")}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
    body: JSON.stringify({ json: input }),
  });
  // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
  const body = (await response.json().catch(() => ({}))) as { json?: any };
  return { status: response.status, json: body.json };
}

/** The official SDK client with a personal token, as Claude Code connects (`koklo mcp`). */
async function agent(token: string): Promise<Client> {
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  clients.push(client);
  return client;
}

async function tool(client: Client, name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
  // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its tool returns.
  return { error: result.isError === true, json: result.structuredContent as any, result };
}

const PHONE = `<!doctype html><html><head><meta name="viewport" content="width=390"><style>
:root { --prune: #4A2545; --creme: #FBF6F1; }
body { margin: 0; background: var(--creme); color: #1D1B1F; font-family: "Inter", system-ui, sans-serif; }
.cta { background: var(--prune); color: #FBF6F1; }
</style></head><body><h1 data-k="title">Paiement de l’acompte</h1>
<button class="cta" data-k="cta" data-goto="S-07" onclick="pay()">Payer 10 €</button><script>pay()</script></body></html>`;

describe("drawing a screen with a local agent (KO-804)", () => {
  it("waits for Awa's token, shows the agent's steps, and saves its push as a revision to review", async () => {
    const created = await screen("awa", "agents.createToken", {
      name: "Claude Code · poste d’Awa",
    });
    expect(created.status).toBe(200);
    const started = await screen("awa", "mockups.startDrawing", {
      projectId,
      screenId: "S-06",
      tokenId: created.json.id,
    });
    expect(started.status).toBe(200);
    expect(started.json).toMatchObject({
      screen: "S-06",
      state: "running",
      token: { name: "Claude Code · poste d’Awa", agent: "Claude Code" },
      startedBy: { name: "Awa Diallo" },
    });
    const screens = await screen("awa", "mockups.screens", { projectId });
    const s06 = screens.json.journeys
      .flatMap((journey: { screens: { id: string; state: string }[] }) => journey.screens)
      .find((item: { id: string }) => item.id === "S-06");
    expect(s06.state).toBe("drawing");

    const local = await agent(created.json.token);
    const waiting = await tool(local, "mockups_drawings", { projectId });
    expect(waiting.json.drawings.map((drawing: { screen: string }) => drawing.screen)).toEqual([
      "S-06",
    ]);
    const drawingId = waiting.json.drawings[0].id;
    const brief = await tool(local, "design_brief", { projectId, screenId: "S-06" });
    expect(brief.json.mockup).toMatchObject({ state: "not_drawn", revision: null });
    expect(brief.json.instructions).toContain("koklo design push S-06");
    const reported = await tool(local, "mockups_reportDrawing", {
      projectId,
      drawingId,
      steps: [
        { label: "A lu la charte validée", state: "done" },
        { label: "A lu F-016 et F-011", state: "done" },
        { label: "Dessine sur téléphone", state: "current" },
      ],
    });
    expect(reported.error).toBe(false);
    const seen = await screen("awa", "mockups.drawings", { projectId, screenId: "S-06" });
    expect(seen.json.drawings[0].steps.map((step: { state: string }) => step.state)).toEqual([
      "done",
      "done",
      "current",
    ]);

    const pushed = await tool(local, "mockups_push", {
      projectId,
      screenId: "S-06",
      documents: { phone: PHONE },
    });
    expect(pushed.error).toBe(false);
    expect(pushed.json).toMatchObject({
      screen: "S-06",
      revision: 1,
      supports: ["phone"],
      previousState: "to_draw",
      drawing: drawingId,
      removed: { phone: expect.arrayContaining(["<script>", "onclick"]) },
    });
    expect(pushed.json.check.lines.map((line: { id: string }) => line.id)).toContain("charte");
    const after = await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" });
    expect(after.json.mockup.drawnBy).toEqual({
      kind: "agent",
      name: "Claude Code · poste d’Awa",
    });
    expect((await screen("awa", "mockups.drawings", { projectId })).json.drawings).toEqual([]);
    const drawn = await tool(local, "design_brief", { projectId, screenId: "S-06" });
    expect(drawn.json.mockup).toMatchObject({ state: "drawn", revision: 1 });
    expect(drawn.json.mockup.documents[0].html).not.toContain("<script");
  });

  it("refuses the push of someone who does not hold design.write there, and the client", async () => {
    const [product] = await db
      .select({ spaceId: projects.spaceId })
      .from(projects)
      .where(eq(projects.id, projectId));
    // A Developer of a space where the Design is off holds no design.write there.
    await db
      .delete(coreSpaceModules)
      .where(
        and(
          eq(coreSpaceModules.spaceId, product!.spaceId),
          eq(coreSpaceModules.moduleId, "design"),
        ),
      );
    const input = { projectId, screenId: "S-06", documents: { phone: PHONE } };
    expect((await screen("moussa", "mockups.push", input)).status).toBe(403);
    expect((await screen("marie", "mockups.push", input)).status).toBe(403);
  });
});
