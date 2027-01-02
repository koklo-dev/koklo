import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
  specEntities,
  syncConflicts,
  versionDeliverables,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { SimulatedLlm } from "@koklo/llm/testing";
import { defaultCodecs } from "@koklo/sync";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import type { Limits } from "../src/limits/config.ts";
import { installedModules } from "../src/modules.ts";
import { buildPersonArchive } from "../src/privacy/archive.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-407: freezing a deliverable for a version, or setting it aside, over Postgres and every door. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, role] of [
    ["awa", "owner"],
    ["lea", "designer"],
    ["moussa", "dev"],
    ["marie", "client"],
  ] as const) {
    await seedMember(db, { id, name: id }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name: id,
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
  // The client is on the project, so it exists for her: what refuses her is the permission, not a hidden project.
  const [hers] = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie"));
  await db.insert(coreShares).values({
    organizationId: "org-a",
    resourceKind: "project",
    resourceId: projectId,
    fromSpaceId: space.id,
    toSpaceId: hers!.scopeId,
  });
});

afterAll(async () => {
  await pool?.end();
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

function instance(
  options: {
    previewModules?: readonly ("framing" | "functional")[];
    llm?: boolean;
    limits?: Limits;
  } = {},
) {
  const h = harness(db, {
    ...(options.limits ? { limits: options.limits } : {}),
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: options.previewModules ?? ["framing", "functional"],
    messages: [functionalMessages, framingMessages],
    ...(options.llm === false ? {} : { llm: new SimulatedLlm() }),
  });
  const call = async (operation: string, input: Json = {}, user = "awa") => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
  const ok = async (operation: string, input: Json = {}, user = "awa") => {
    const out = await call(operation, input, user);
    expect(out, `${operation}: ${JSON.stringify(out.json)}`).toMatchObject({ status: 200 });
    return out.json;
  };
  const tokenOf = async (user: string) =>
    (
      await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
        body: JSON.stringify({ json: { name: `${user}'s agent` } }),
      })
    ).json() as Promise<{ json: { token: string } }>;
  const tool = async (user: string, name: string, args: Json) => {
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    const { json } = await tokenOf(user);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${json.token}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
    await client.close();
    answered = result.structuredContent ?? result.content;
    return result.isError === true;
  };
  /** What the last tool answered. */
  let answered: unknown;
  /** One tool call of the Koklo agent's door, for `user`: what the model reads back. */
  const koklo = async (user: string, name: string, input: Json) => {
    const tools = operationDoorsOf(
      { db, codecs: defaultCodecs(), requestSync: async () => undefined } as unknown as ApiDeps,
      {
        authHandler: async () => new Response(null, { status: 204 }),
        authSecret: "unused",
        publicUrl: PUBLIC_URL,
        loginMethods: { github: false, magicLink: false },
        previewModules: ["framing", "functional"],
        messages: [functionalMessages, framingMessages],
      },
    ).agentTools({ userId: user, organizationId: "org-a", request: null });
    return (await tools[name]?.execute?.(
      { projectId, ...input },
      { toolCallId: "call-1", messages: [], context: {} },
    )) as Json;
  };
  return { h, call, ok, tool, koklo, answer: () => JSON.stringify(answered) };
}

async function publishIdea(ok: ReturnType<typeof instance>["ok"]) {
  await ok("idea.updatePage", {
    page: "besoin",
    contentMd: "Réserver en ligne au salon.",
    baseVersion: null,
  });
  await ok("idea.publish");
}

/** A group with features in it: `toReview` of them as Koklo proposed them. */
async function written(ok: ReturnType<typeof instance>["ok"], features = 2, toReview = 0) {
  const { group } = await ok("functional.createGroup", { title: "Prestations" });
  for (let index = 0; index < features; index += 1) {
    await ok("functional.createFeature", {
      group: group.id,
      title: `Feature ${index + 1}`,
      criteria: ["One.", "Two."],
    });
  }
  const rows = await db
    .select()
    .from(specEntities)
    .where(eq(specEntities.kind, "functional.feature"));
  for (const row of rows.slice(0, toReview)) {
    await db
      .update(specEntities)
      .set({ data: { ...(row.data as object), proposedBy: "koklo", toReview: true } })
      .where(eq(specEntities.id, row.id));
  }
  return group.id as string;
}

const freeze = { deliverable: "functional" };
const later = () =>
  db.insert(projectVersions).values({
    organizationId: "org-a",
    projectId,
    major: 0,
    minor: 2,
    patch: 0,
    state: "ideas",
  });

describe("framing.freeze (KO-407)", () => {
  it("is refused while features are still to review, saying how many", async () => {
    const { ok, call, tool, answer } = instance();
    await written(ok, 3, 2);
    const out = await call("framing.freeze", freeze);
    expect(out.status).toBe(400);
    expect(out.json.data).toMatchObject({ key: "framing.error.toReview", params: { count: 2 } });
    // Freezing is a human gesture (KO-911): the Owner's own agent is refused it before anything is read.
    expect(await tool("awa", "framing_freeze", { projectId, ...freeze })).toBe(true);
    expect(answer()).toContain("kit.error.humanOnly");
    expect(await db.select().from(versionDeliverables)).toEqual([]);
    // The folder reads how many wait, to suggest the Review under the Functional spec (KO-504).
    expect((await ok("framing.overview")).toReview).toBe(2);
  });

  it("is refused when no feature is planned for the version, and for a deliverable with no app", async () => {
    const { ok, call } = instance();
    await ok("functional.createGroup", { title: "Prestations" });
    expect((await call("framing.freeze", freeze)).json.data.key).toBe(
      "framing.error.nothingToFreeze",
    );
    expect((await call("framing.freeze", { deliverable: "data" })).json.data.key).toBe(
      "framing.error.noContent",
    );
  });

  it("is refused while Koklo writes", async () => {
    const { ok, call } = instance();
    await publishIdea(ok);
    await written(ok);
    await ok("functional.propose");
    const out = await call("framing.freeze", freeze);
    expect(out.status).toBe(409);
    expect(out.json.data.key).toBe("framing.error.writing");
  });

  it("freezes, logs it, and tells who froze what", async () => {
    const { ok } = instance();
    await written(ok);
    expect(await ok("framing.freeze", freeze, "moussa")).toEqual({
      version: "0.1.0",
      deliverable: "functional",
      state: "frozen",
      changed: true,
    });
    // Again: nothing changes and nothing more is logged.
    expect(await ok("framing.freeze", freeze)).toMatchObject({ changed: false });
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "framing.freeze"));
    expect(logged).toMatchObject([
      { userId: "moussa", messageKey: "framing.log.frozen", door: "screen" },
    ]);
    const overview = await ok("framing.overview");
    expect(overview.deliverables[0]).toMatchObject({
      id: "functional",
      state: "frozen",
      changed: { by: "moussa", reason: null },
    });
    expect(overview).toMatchObject({
      frozen: 1,
      submittable: true,
      canManage: true,
      functional: { groups: 1, features: 2, criteria: 4 },
    });
    expect((await ok("framing.overview", {}, "lea")).canManage).toBe(false);
  });

  it("refuses the frozen spec's writes on every door, with the reason", async () => {
    const { ok, call, tool, answer } = instance();
    const group = await written(ok);
    const other = (await ok("functional.createGroup", { title: "Ailleurs" })).group.id;
    await publishIdea(ok);
    await ok("framing.freeze", freeze);
    const writes: [string, Json][] = [
      ["functional.createGroup", { title: "Autre" }],
      ["functional.updateGroup", { group, baseVersion: 1, title: "Autre" }],
      ["functional.deleteGroup", { group, baseVersion: 1 }],
      ["functional.createFeature", { group, title: "Autre" }],
      ["functional.updateFeature", { feature: "F-001", baseVersion: 1, title: "Autre" }],
      ["functional.moveFeature", { feature: "F-001", baseVersion: 1, group: other }],
      ["functional.deleteFeature", { feature: "F-001", baseVersion: 1 }],
      ["functional.acceptGroup", { group }],
      ["functional.propose", {}],
    ];
    for (const [operation, input] of writes) {
      const out = await call(operation, input);
      expect(out.json.data?.key, operation).toBe("functional.error.frozen");
    }
    const refused = await tool("awa", "functional_updateFeature", {
      projectId,
      feature: "F-001",
      baseVersion: 1,
      title: "Autre",
    });
    expect(refused).toBe(true);
    expect(answer()).toContain("functional.error.frozen");
    const spec = await ok("functional.list");
    expect(spec.versions).toMatchObject([{ number: "0.1.0", frozen: true, dismissed: false }]);
    expect(spec.groups).toMatchObject([{ state: "frozen", locked: true }, { locked: false }]);
    expect(spec.features.map((feature: Json) => feature.state)).toEqual(["frozen", "frozen"]);
  });

  it("refuses keeping or setting aside what Koklo proposed, and the Koklo agent's writes", async () => {
    const { ok, call, koklo } = instance();
    await written(ok);
    await ok("framing.freeze", freeze);
    const [row] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.kind, "functional.feature"));
    // Frozen with a proposal left in it, as a git import could leave one.
    await db
      .update(specEntities)
      .set({ data: { ...(row!.data as object), toReview: true } })
      .where(eq(specEntities.id, row!.id));
    const feature = (row!.data as { id: string }).id;
    for (const operation of ["functional.acceptProposed", "functional.dismissProposed"]) {
      const out = await call(operation, { proposal: feature, baseVersion: 1 });
      expect(out.json.data?.key, operation).toBe("functional.error.frozen");
    }
    expect(
      await koklo("awa", "functional_updateFeature", { feature, baseVersion: 1, title: "Autre" }),
    ).toMatchObject({ status: "error", error: { key: "functional.error.frozen" } });
  });

  it("lets an update in before the freeze or refuses it, never after", async () => {
    const { ok, call } = instance();
    await written(ok);
    const [update, frozen] = await Promise.all([
      call("functional.updateFeature", { feature: "F-001", baseVersion: 1, title: "Raced" }),
      call("framing.freeze", freeze),
    ]);
    expect(frozen.status).toBe(200);
    const { feature } = await ok("functional.get", { feature: "F-001" });
    if (update.status === 200) expect(feature.title).toBe("Raced");
    else {
      expect(update.json.data.key).toBe("functional.error.frozen");
      expect(feature.title).not.toBe("Raced");
    }
  });

  it("keeps git's value out of a frozen version when a conflict is resolved", async () => {
    const { ok, call } = instance();
    await written(ok);
    const [row] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.kind, "functional.feature"));
    const [conflict] = await db
      .insert(syncConflicts)
      .values({
        projectId,
        entityId: row!.id,
        base: row!.data,
        ours: row!.data,
        theirs: { ...(row!.data as object), title: "From git" },
        theirsSha: "0".repeat(40),
        fields: ["*"],
      })
      .returning();
    await ok("framing.freeze", freeze);
    const out = await call("conflicts.resolve", { conflictId: conflict!.id, choice: "theirs" });
    expect(out.json.data).toMatchObject({ key: "functional.error.frozen" });
    await ok("conflicts.resolve", { conflictId: conflict!.id, choice: "ours" });
  });

  it("tells open screens each change of state, and nothing when nothing changes", async () => {
    const { ok } = instance();
    await written(ok);
    const listener = await pool.connect();
    const heard: Json[] = [];
    listener.on("notification", (message) => {
      const event = JSON.parse(message.payload ?? "{}") as Json;
      if (event.type === "framing.changed") heard.push(event);
    });
    await listener.query("listen koklo_events");
    const data = { deliverable: "data", reason: "No" };
    for (const [operation, input] of [
      ["framing.freeze", freeze],
      ["framing.freeze", freeze],
      ["framing.reopen", freeze],
      ["framing.dismiss", data],
      ["framing.restore", { deliverable: "data" }],
    ] as const) {
      await ok(operation, input);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    listener.release(true);
    expect(heard).toEqual(Array(4).fill({ type: "framing.changed", projectId }));
  });

  it("leaves what is planned for a later version open", async () => {
    await later();
    const { ok, call } = instance();
    const group = await written(ok);
    await ok("framing.freeze", freeze);
    const { feature } = await ok("functional.createFeature", {
      group,
      title: "Later one",
      plannedFor: "0.2.0",
    });
    await ok("functional.updateFeature", { feature: feature.id, baseVersion: 1, title: "Renamed" });
    // Nothing moves into the frozen version, nor out of it.
    for (const [id, plannedFor, baseVersion] of [
      [feature.id, "0.1.0", 2],
      ["F-001", "0.2.0", 1],
    ]) {
      const out = await call("functional.updateFeature", { feature: id, baseVersion, plannedFor });
      expect(out.json.data.key).toBe("functional.error.frozen");
    }
    await ok("functional.createGroup", { title: "Pour plus tard" });
  });

  it("freezes a later version that only changes features of the one before it (KO-609)", async () => {
    await later();
    const { ok, call } = instance();
    await written(ok, 1);
    const v020 = { ...freeze, version: "0.2.0" };
    expect((await call("framing.freeze", v020)).json.data.key).toBe(
      "framing.error.nothingToFreeze",
    );
    await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria: [
        { id: "C1", text: "One." },
        { id: "C2", text: "Two, changed." },
      ],
    });
    // The planned change is what v0.2.0 holds: it cannot be set aside, and it freezes.
    expect((await call("framing.dismiss", { ...v020, reason: "Plus tard" })).json.data.key).toBe(
      "framing.error.notEmpty",
    );
    expect(await ok("framing.freeze", v020)).toMatchObject({ state: "frozen", changed: true });
    expect((await ok("framing.overview", { version: "0.2.0" })).functional).toEqual({
      groups: 1,
      features: 1,
      criteria: 2,
    });
  });

  it("is open again once reopened", async () => {
    const { ok } = instance();
    await written(ok);
    await ok("framing.freeze", freeze);
    expect(await ok("framing.reopen", freeze)).toMatchObject({ state: "open", changed: true });
    await ok("functional.updateFeature", { feature: "F-001", baseVersion: 1, title: "Renamed" });
  });
});

describe("framing.dismiss and framing.restore (KO-407)", () => {
  const reason = { deliverable: "architecture", reason: "One server\nand one database" };

  it("sets a deliverable aside with its reason, and brings it back", async () => {
    const { ok, call } = instance();
    expect(
      (await call("framing.dismiss", { deliverable: "architecture", reason: " " })).status,
    ).toBe(400);
    await ok("framing.dismiss", reason);
    const line = async () =>
      (await ok("framing.overview")).deliverables.find((item: Json) => item.id === "architecture");
    expect(await line()).toMatchObject({
      state: "dismissed",
      changed: { by: "awa", reason: "One server and one database" },
    });
    expect((await call("framing.freeze", { deliverable: "architecture" })).json.data.key).toBe(
      "framing.error.dismissed",
    );
    await ok("framing.restore", { deliverable: "architecture" });
    expect(await line()).toEqual({ id: "architecture", state: "todo", suggested: false });
    const logged = await db.select().from(coreActivity);
    expect(logged.map((row) => row.messageKey)).toEqual(
      expect.arrayContaining(["framing.log.dismissed", "framing.log.restored"]),
    );
  });

  it("keeps Koklo from proposing a dismissed Functional spec", async () => {
    const { ok, call, h } = instance();
    await publishIdea(ok);
    await ok("framing.dismiss", { deliverable: "functional", reason: "No need" });
    const out = await call("functional.propose");
    expect(out.json.data.key).toBe("functional.error.dismissed");
    expect(h.proposals).toEqual([]);
  });

  it("plans nothing into a version the Functional spec is set aside from, on MCP", async () => {
    await later();
    const { ok, tool, answer } = instance();
    const group = (await ok("functional.createGroup", { title: "Prestations" })).group.id;
    const { feature } = await ok("functional.createFeature", {
      group,
      title: "Later one",
      plannedFor: "0.2.0",
    });
    await ok("framing.dismiss", { deliverable: "functional", reason: "No need" });
    const refused: [string, Json][] = [
      ["functional_createFeature", { group, title: "Current" }],
      ["functional_createFeature", { group, title: "Named", plannedFor: "0.1.0" }],
      ["functional_updateFeature", { feature: feature.id, baseVersion: 1, plannedFor: "0.1.0" }],
    ];
    for (const [name, input] of refused) {
      expect(await tool("awa", name, { projectId, ...input }), name).toBe(true);
      expect(answer()).toContain("functional.error.dismissed");
    }
    // Out of it stays allowed.
    await db.delete(versionDeliverables);
    const current = await ok("functional.createFeature", { group, title: "Current" });
    await db.insert(versionDeliverables).values({
      versionId: (await db.select().from(projectVersions)).find((row) => row.minor === 1)!.id,
      organizationId: "org-a",
      deliverable: "functional",
      state: "dismissed",
    });
    expect(
      await tool("awa", "functional_updateFeature", {
        projectId,
        feature: current.feature.id,
        baseVersion: 1,
        title: "Still editable",
      }),
    ).toBe(false);
    expect(
      await tool("awa", "functional_updateFeature", {
        projectId,
        feature: current.feature.id,
        baseVersion: 2,
        plannedFor: "0.2.0",
      }),
    ).toBe(false);
  });

  it("does not set aside a Functional spec holding features", async () => {
    const { ok, tool, answer } = instance();
    await written(ok);
    const input = { projectId, deliverable: "functional", reason: "No" };
    expect(await tool("awa", "framing_dismiss", input)).toBe(true);
    expect(answer()).toContain("framing.error.notEmpty");
    expect(await db.select().from(versionDeliverables)).toEqual([]);
  });

  it("asks to reopen a frozen deliverable first", async () => {
    const { ok, call } = instance();
    await written(ok);
    await ok("framing.freeze", freeze);
    const out = await call("framing.dismiss", { deliverable: "functional", reason: "No" });
    expect(out.json.data.key).toBe("framing.error.frozenFirst");
  });

  it("changes nothing of a signed version", async () => {
    const { call } = instance();
    await db.update(projectVersions).set({ state: "validated" });
    for (const operation of ["freeze", "reopen", "restore"]) {
      const out = await call(`framing.${operation}`, freeze);
      expect(out.json.data.key, operation).toBe("framing.error.signed");
    }
    const out = await call("framing.dismiss", reason);
    expect(out.json.data.key).toBe("framing.error.signed");
  });

  it("is for framing.manage only, and not served without the preview", async () => {
    const { call, tool } = instance();
    expect((await call("framing.dismiss", reason, "lea")).status).toBe(403);
    expect((await call("framing.dismiss", reason, "marie")).status).toBe(403);
    expect(await tool("lea", "framing_dismiss", { projectId, ...reason })).toBe(true);
    const off = instance({ previewModules: [] });
    expect((await off.call("framing.dismiss", reason)).status).toBe(404);
  });

  it("exports what a person froze or set aside, with their reason", async () => {
    const { ok } = instance();
    await ok("framing.dismiss", reason);
    const archive = await buildPersonArchive(db, installedModules, "awa");
    expect(archive["koklo/version-deliverables.json"]).toMatchObject([
      { deliverable: "architecture", changedBy: "awa", reason: "One server and one database" },
    ]);
    const other = await buildPersonArchive(db, installedModules, "moussa");
    expect(other).not.toHaveProperty(["koklo/version-deliverables.json"]);
  });
});
