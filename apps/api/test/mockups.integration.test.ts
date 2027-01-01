import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import { coreRoleGrants, coreShares, coreSpaceModules, type Database, projects } from "@koklo/db";
import { finDesignEntities } from "@koklo/design";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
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
  await serveWith();
});

/** The doors over HTTP; `llm`, the simulated AI of `KOKLO_LLM=fake` for Koklo's drawing (KO-805). */
async function serveWith(llm?: SimulatedLlm) {
  const { app } = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "design", "mockups", "versions"],
    ...(llm ? { llm } : {}),
  });
  const port = await freePort();
  const server = serve({ fetch: app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
}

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

describe("drawing a screen with Koklo (KO-805)", () => {
  it("saves S-06 drawn by Koklo on phone and desktop, to review, in a session by Koklo that ended pushed", async () => {
    await stop();
    await serveWith(new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS));
    const drawn = await screen("awa", "mockups.draw", { projectId, screenId: "S-06" });
    expect(drawn.status, JSON.stringify(drawn.json)).toBe(200);
    expect(drawn.json).toMatchObject({
      screen: "S-06",
      revision: 1,
      supports: ["phone", "desktop"],
      previousState: "to_draw",
      drawnBy: { kind: "koklo", name: "Koklo" },
      retried: false,
    });
    // The simulated drawing keeps to the charte (the criteria are not in this project). Awa reads in English here.
    const lines = drawn.json.check.lines as { id: string; status: string }[];
    expect(lines.find((line) => line.id === "charte")?.status).toBe("passed");
    const mockup = await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" });
    expect(mockup.json.mockup).toMatchObject({
      revision: 1,
      drawnBy: { kind: "koklo", name: "Koklo" },
      pushedBy: { kind: "person", name: "Awa Diallo" },
    });
    expect(mockup.json.mockup.documents[0].html).toContain("Paiement de l’acompte");
    expect(mockup.json.mockup.documents[0].html).toContain('data-goto="S-07"');
    const sheet = await screen("awa", "design.brief", { projectId, screenId: "S-06" });
    expect(sheet.json.screen.state).toBe("to_review");
    const sessions = await pool.query(
      "select drawer, state, token_id, steps from mockups_drawings where screen = 'S-06'",
    );
    expect(sessions.rows).toHaveLength(1);
    expect(sessions.rows[0]).toMatchObject({ drawer: "koklo", state: "pushed", token_id: null });
    expect((sessions.rows[0].steps as { label: string }[]).map((step) => step.label)).toContain(
      "Drawing on phone and computer",
    );
    const log = await pool.query(
      "select operation_id from core_activity where operation_id like 'mockups.%' order by occurred_at",
    );
    expect(log.rows.map((row) => row.operation_id)).toEqual(
      expect.arrayContaining(["mockups.startDrawing", "mockups.reportDrawing", "mockups.draw"]),
    );
  });

  it("without an AI key, says so and leaves the screen as it was, its session failed", async () => {
    const refused = await screen("awa", "mockups.draw", { projectId, screenId: "S-06" });
    expect(refused.status).not.toBe(200);
    const sheet = await screen("awa", "design.brief", { projectId, screenId: "S-06" });
    expect(sheet.json.screen.state).toBe("to_draw");
    expect(
      (await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" })).json.mockup,
    ).toBeNull();
    const sessions = await pool.query("select drawer, state from mockups_drawings");
    expect(sessions.rows).toEqual([{ drawer: "koklo", state: "failed" }]);
    expect((await screen("marie", "mockups.draw", { projectId, screenId: "S-06" })).status).toBe(
      403,
    );
  });
});

describe("sending a reviewed screen to the client (KO-806)", () => {
  const DESKTOP = PHONE.replace("width=390", "width=1440");

  it("refuses S-06 drawn on the phone only, then sends it drawn on both and tells Marie", async () => {
    const push = (documents: Record<string, string>) =>
      screen("awa", "mockups.push", { projectId, screenId: "S-06", documents });
    expect((await push({ phone: PHONE })).status).toBe(200);
    const refused = await screen("awa", "mockups.sendToClient", { projectId, screenId: "S-06" });
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.json)).toContain("mockups.error.supportsMissing");
    expect((await push({ desktop: DESKTOP })).status).toBe(200);
    const sent = await screen("awa", "mockups.sendToClient", { projectId, screenId: "S-06" });
    expect(sent.status).toBe(200);
    expect(sent.json).toMatchObject({
      screen: "S-06",
      revision: 2,
      state: "with_client",
      changed: true,
      notified: 1,
    });
    const screens = await screen("awa", "mockups.screens", { projectId });
    const s06 = screens.json.journeys
      .flatMap((journey: { screens: { id: string; state: string }[] }) => journey.screens)
      .find((item: { id: string }) => item.id === "S-06");
    expect(s06.state).toBe("with_client");
    const bell = await screen("marie", "notifications.list", { limit: 20 });
    expect(bell.status).toBe(200);
    const notice = bell.json.items.find(
      (item: { message: { key: string } }) => item.message.key === "mockups.notice.sent",
    );
    expect(notice).toMatchObject({ app: "idea", path: "/design/ecrans/S-06" });
    // The client never reaches the Mockups app's operations; a teammate without the right is refused too.
    expect(
      (await screen("marie", "mockups.sendToClient", { projectId, screenId: "S-06" })).status,
    ).toBe(403);
  });
});

describe("retouching a screen (KO-807)", () => {
  const DESKTOP = PHONE.replace("width=390", "width=1440");

  it("retouches S-06 by hand on both supports, sends it back to review, and asks Awa's agent for more", async () => {
    const pushed = await screen("awa", "mockups.push", {
      projectId,
      screenId: "S-06",
      documents: { phone: PHONE, desktop: DESKTOP },
    });
    expect(pushed.status).toBe(200);
    expect(
      (await screen("awa", "mockups.sendToClient", { projectId, screenId: "S-06" })).status,
    ).toBe(200);
    const retouched = await screen("awa", "mockups.retouch", {
      projectId,
      screenId: "S-06",
      element: "cta",
      text: "Payer l’acompte",
      revision: 1,
    });
    expect(retouched.status, JSON.stringify(retouched.json)).toBe(200);
    expect(retouched.json).toMatchObject({
      revision: 2,
      changed: ["phone", "desktop"],
      previousState: "with_client",
    });
    const mockup = await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" });
    expect(mockup.json.mockup).toMatchObject({
      revision: 2,
      drawnBy: { kind: "person", name: "Awa Diallo" },
    });
    for (const document of mockup.json.mockup.documents) {
      expect(document.html).toContain("Payer l’acompte");
    }
    const sheet = await screen("awa", "design.brief", { projectId, screenId: "S-06" });
    expect(sheet.json.screen.state).toBe("to_review");
    // An old revision is refused; the client never retouches.
    const stale = await screen("awa", "mockups.retouch", {
      projectId,
      screenId: "S-06",
      element: "cta",
      text: "Payer",
      revision: 1,
    });
    expect(stale.status).toBe(409);
    expect(
      (
        await screen("marie", "mockups.retouch", {
          projectId,
          screenId: "S-06",
          element: "cta",
          text: "x",
        })
      ).status,
    ).toBe(403);

    const created = await screen("awa", "agents.createToken", {
      name: "Claude Code · poste d’Awa",
    });
    const asked = await screen("awa", "mockups.askRetouch", {
      projectId,
      screenId: "S-06",
      request: "Sur téléphone, le bouton reste visible en bas.",
      element: "cta",
      drawer: "agent",
      tokenId: created.json.id,
    });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    const local = await agent(created.json.token);
    const waiting = await tool(local, "mockups_drawings", { projectId });
    expect(waiting.json.drawings[0]).toMatchObject({
      screen: "S-06",
      retouch: {
        request: "Sur téléphone, le bouton reste visible en bas.",
        element: "cta",
        revision: 2,
      },
    });
    const done = await tool(local, "mockups_push", {
      projectId,
      screenId: "S-06",
      documents: { phone: PHONE.replace(".cta {", ".cta { position: sticky; bottom: 0;") },
    });
    expect(done.error).toBe(false);
    expect(done.json).toMatchObject({ revision: 3, drawing: waiting.json.drawings[0].id });
  });
});

describe("the client validates a screen, or asks for a change (KO-808)", () => {
  const DESKTOP = PHONE.replace("width=390", "width=1440");

  it("reads S-06 on both supports, asks for a change the team reads, then validates it sent again", async () => {
    const pushed = await screen("awa", "mockups.push", {
      projectId,
      screenId: "S-06",
      documents: { phone: PHONE, desktop: DESKTOP },
    });
    expect(pushed.status).toBe(200);
    // Not sent yet: not hers to read.
    const early = await screen("marie", "mockups.clientScreen", { projectId, screenId: "S-06" });
    expect(JSON.stringify(early.json)).toContain("mockups.error.notReady");
    const send = () => screen("awa", "mockups.sendToClient", { projectId, screenId: "S-06" });
    expect((await send()).status).toBe(200);

    const read = await screen("marie", "mockups.clientScreen", { projectId, screenId: "S-06" });
    expect(read.status, JSON.stringify(read.json)).toBe(200);
    expect(read.json).toMatchObject({ revision: 1, canAnswer: true, validated: null });
    expect(read.json.documents.map((document: { support: string }) => document.support)).toEqual([
      "phone",
      "desktop",
    ]);
    const waiting = await screen("marie", "design.clientScreens", { projectId });
    // S-04 was already with her in board FinDesign's Design: it comes first.
    expect(waiting.json).toMatchObject({ next: { id: "S-04" }, counts: { toValidate: 2 } });

    const asked = await screen("marie", "mockups.requestChange", {
      projectId,
      screenId: "S-06",
      revision: 1,
      text: "Le bouton pourrait dire « Choisir ce créneau ».",
    });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    const sheet = await screen("awa", "design.brief", { projectId, screenId: "S-06" });
    expect(sheet.json.screen.state).toBe("to_review");
    const team = await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" });
    expect(team.json.requests).toMatchObject([
      {
        text: "Le bouton pourrait dire « Choisir ce créneau ».",
        revision: 1,
        author: "Marie Lefèvre",
      },
    ]);
    // The team never answers for her.
    expect(
      (await screen("awa", "mockups.validate", { projectId, screenId: "S-06", revision: 1 }))
        .status,
    ).toBe(403);

    expect((await send()).status).toBe(200);
    const validated = await screen("marie", "mockups.validate", {
      projectId,
      screenId: "S-06",
      revision: 1,
    });
    expect(validated.status, JSON.stringify(validated.json)).toBe(200);
    expect(validated.json).toMatchObject({ revision: 1, supports: ["phone", "desktop"] });
    expect(
      (await screen("awa", "design.brief", { projectId, screenId: "S-06" })).json.screen.state,
    ).toBe("validated");
    const after = await screen("awa", "mockups.mockup", { projectId, screenId: "S-06" });
    expect(after.json.validated).toMatchObject({ supports: ["phone", "desktop"] });
    const bell = await screen("awa", "notifications.list", { limit: 20 });
    expect(
      bell.json.items.some(
        (item: { message: { key: string } }) => item.message.key === "mockups.notice.validated",
      ),
    ).toBe(true);
  });
});

describe("the client pins a word on a screen, the team answers it (KO-809)", () => {
  const DESKTOP = PHONE.replace("width=390", "width=1440");

  it("pins Marie's word on S-07's button, Awa answers and Marie reads it, it follows a revision or stays", async () => {
    const push = (phone: string) =>
      screen("awa", "mockups.push", {
        projectId,
        screenId: "S-07",
        documents: { phone, desktop: DESKTOP },
      });
    expect((await push(PHONE)).status).toBe(200);
    expect(
      (await screen("awa", "mockups.sendToClient", { projectId, screenId: "S-07" })).status,
    ).toBe(200);
    const pinned = await screen("marie", "mockups.comment", {
      projectId,
      screenId: "S-07",
      revision: 1,
      support: "phone",
      element: "cta",
      text: "Pourquoi pas « Choisir ce créneau » sur le bouton ?",
    });
    expect(pinned.status, JSON.stringify(pinned.json)).toBe(200);
    expect(pinned.json.number).toBe(1);
    // The team pins nothing in her name.
    expect(
      (
        await screen("awa", "mockups.comment", {
          projectId,
          screenId: "S-07",
          revision: 1,
          support: "phone",
          point: { x: 10, y: 10 },
          text: "Test",
        })
      ).status,
    ).toBe(403);

    const team = await screen("awa", "mockups.comments", { projectId, screenId: "S-07" });
    expect(team.status, JSON.stringify(team.json)).toBe(200);
    expect(team.json).toMatchObject({
      revision: 1,
      canAnswer: true,
      threads: [{ number: 1, element: "cta", current: true, author: "Marie Lefèvre" }],
    });
    const id = team.json.threads[0].id;
    const replied = await screen("awa", "mockups.reply", {
      projectId,
      commentId: id,
      text: "Bonne idée, je le change et je vous renvoie l’écran.",
    });
    expect(replied.status, JSON.stringify(replied.json)).toBe(200);
    expect(
      (await screen("marie", "mockups.reply", { projectId, commentId: id, text: "x" })).status,
    ).toBe(403);

    const hers = await screen("marie", "mockups.comments", { projectId, screenId: "S-07" });
    expect(hers.json).toMatchObject({
      canPin: true,
      threads: [{ mine: true, replies: [{ author: "Awa Diallo", mine: false }] }],
    });
    const bell = await screen("marie", "notifications.list", { limit: 20 });
    expect(
      bell.json.items.some(
        (item: { message: { key: string } }) => item.message.key === "mockups.notice.replied",
      ),
    ).toBe(true);

    // A new revision that keeps the button: the pin follows it; one without: it stays on version 1.
    expect((await push(PHONE.replace("Payer 10 €", "Payer l’acompte"))).status).toBe(200);
    const kept = await screen("awa", "mockups.comments", { projectId, screenId: "S-07" });
    expect(kept.json).toMatchObject({ revision: 2, threads: [{ revision: 1, current: true }] });
    expect((await push(PHONE.replace('data-k="cta"', 'data-k="pay"'))).status).toBe(200);
    const gone = await screen("awa", "mockups.comments", { projectId, screenId: "S-07" });
    expect(gone.json).toMatchObject({ revision: 3, threads: [{ current: false }] });

    const resolved = await screen("awa", "mockups.resolveComment", { projectId, commentId: id });
    expect(resolved.json).toMatchObject({ resolved: true, changed: true });
    const after = await screen("awa", "mockups.comments", { projectId, screenId: "S-07" });
    expect(after.json.threads[0].resolved).toMatchObject({ by: "Awa Diallo" });
  });
});

describe("every screen validated by Marie, the Design frozen, a mockup for the next version (KO-810)", () => {
  const DESKTOP = PHONE.replace("width=390", "width=1440");

  it("draws, sends and has Marie validate each screen, freezes v0.1.0, then retouches S-06 for v0.2.0", async () => {
    const ok = async (user: string, operation: string, input: Record<string, unknown>) => {
      const out = await screen(user, operation, { projectId, ...input });
      expect(out.status, `${operation}: ${JSON.stringify(out.json)}`).toBe(200);
      return out.json;
    };
    const listed = await ok("awa", "mockups.screens", {});
    const waiting = listed.journeys
      .flatMap((journey: { screens: { id: string; state: string }[] }) => journey.screens)
      .filter((item: { state: string }) => item.state !== "validated");
    expect(waiting.length).toBeGreaterThan(0);
    for (const { id } of waiting) {
      const pushed = await ok("awa", "mockups.push", {
        screenId: id,
        documents: { phone: PHONE, desktop: DESKTOP },
      });
      expect(pushed.versionId).toBeNull();
      await ok("awa", "mockups.sendToClient", { screenId: id });
      await ok("marie", "mockups.validate", { screenId: id, revision: pushed.revision });
    }
    const before = await ok("awa", "design.overview", {});
    expect(before.screens).toMatchObject({ total: 14, validated: 14 });
    expect(before.canFreeze).toBe(true);
    // The Framing freezes the Design for v0.1.0, as `Figer pour v0.1.0` on the overview does.
    expect(await ok("awa", "framing.freeze", { deliverable: "design" })).toMatchObject({
      version: "0.1.0",
      state: "frozen",
    });
    expect((await ok("awa", "design.overview", {})).frozenFor).toBe("0.1.0");

    // A retouch on the frozen Design with no later version open is refused, nothing written.
    const refused = await screen("awa", "mockups.retouch", {
      projectId,
      screenId: "S-06",
      element: "cta",
      text: "Payer l’acompte",
    });
    expect(JSON.stringify(refused.json)).toContain("design.error.noLaterVersion");
    await ok("awa", "versions.create", { number: "0.2.0" });
    const retouched = await ok("awa", "mockups.retouch", {
      screenId: "S-06",
      element: "cta",
      text: "Payer l’acompte",
    });
    expect(retouched).toMatchObject({ revision: 2, versionId: "0.2.0" });
    // v0.1.0 keeps its frozen mockup and its validated screen; v0.2.0 has the retouch, to review.
    const frozen = await ok("awa", "mockups.mockup", { screenId: "S-06" });
    expect(frozen.mockup).toMatchObject({ versionId: null, revision: 1 });
    expect(frozen.mockup.documents[0].html).toContain("Payer 10 €");
    const later = await ok("awa", "mockups.mockup", { screenId: "S-06", versionId: "0.2.0" });
    expect(later.mockup).toMatchObject({ versionId: "0.2.0", revision: 2 });
    expect(later.mockup.documents[0].html).toContain("Payer l’acompte");
    expect((await ok("awa", "design.brief", { screenId: "S-06" })).screen.state).toBe("validated");
    const sheet = await ok("awa", "design.brief", { screenId: "S-06", versionId: "0.2.0" });
    expect(sheet.screen.state).toBe("to_review");
    expect(sheet.mockup).toMatchObject({ state: "drawn", revision: 2 });
    // The Changes tab of v0.2.0: S-06 modified, its mockup before and after.
    const diff = await ok("awa", "versions.diff", { to: "0.2.0" });
    const s06 = diff.changes.find((change: { id: string }) => change.id === "S-06");
    expect(s06).toMatchObject({
      deliverable: "design",
      change: "modified",
      what: { fields: ["mockup"] },
      mockup: {
        before: { support: "phone", revision: 1 },
        after: { support: "phone", revision: 2 },
      },
    });
    // Sent to Marie for v0.2.0, v0.1.0's screen untouched.
    await ok("awa", "mockups.sendToClient", { screenId: "S-06", versionId: "0.2.0" });
    const screens = await ok("awa", "design.screens", { versionId: "0.2.0" });
    expect(screens.screens.find((item: { id: string }) => item.id === "S-06")).toMatchObject({
      state: "with_client",
      change: "modified",
    });
    expect((await ok("awa", "design.brief", { screenId: "S-06" })).screen.state).toBe("validated");
  });
});
