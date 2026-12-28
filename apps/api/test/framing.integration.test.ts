import type { Database } from "@koklo/db";
import {
  coreRoleGrants,
  coreShares,
  projects,
  projectVersions,
  specEntities,
  versionDeliverables,
} from "@koklo/db";
import { productSpace } from "@koklo/kit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

interface Answer {
  version: { number: string; state: string };
  deliverables: { id: string; state: string; suggested: boolean }[];
}

/** KO-402: `framing.overview` over Postgres, its permission, and the preview flag. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, role] of [
    ["awa", "owner"],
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

function instance(previewModules: readonly ("framing" | "functional")[] = ["framing"]) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
  });
  const overview = async (user: string, input: Record<string, unknown> = { projectId }) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/framing/overview`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: input }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Answer };
    return { status: response.status, json: body.json as Answer };
  };
  const token = async (user: string) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/agents/createToken`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { name: `${user}'s agent` } }),
    });
    return ((await response.json()) as { json: { token: string } }).json.token;
  };
  /** `framing_overview` on the MCP door, with the person's own token: whether it is refused. */
  const refusedOverMcp = async (user: string) => {
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${await token(user)}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const result = (await client.callTool({
      name: "framing_overview",
      arguments: { projectId },
    })) as CallToolResult;
    await client.close();
    return result.isError === true;
  };
  return { overview, refusedOverMcp };
}

const stateOf = (json: Answer) =>
  Object.fromEntries(json.deliverables.map((line) => [line.id, line.state]));

const currentVersion = async () => {
  const [row] = await db
    .select()
    .from(projectVersions)
    .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, 1)));
  return row!;
};

const addFeature = (key: string, plannedVersionId?: string) =>
  db.insert(specEntities).values({
    projectId,
    kind: "feature",
    key,
    path: `features/${key}.yaml`,
    data: {},
    ...(plannedVersionId ? { plannedVersionId } : {}),
  });

describe("framing.overview (KO-402)", () => {
  it("gives a new project its eight deliverables to start, the Functional spec suggested", async () => {
    const { status, json } = await instance().overview("moussa");
    expect(status).toBe(200);
    expect(json.version).toEqual({ number: "0.1.0", state: "framing", signed: false });
    expect(json.deliverables).toHaveLength(8);
    expect(new Set(Object.values(stateOf(json)))).toEqual(new Set(["todo"]));
    expect(json.deliverables[0]).toEqual({ id: "functional", state: "todo", suggested: true });
    expect(json).toMatchObject({ frozen: 0, total: 7, submittable: false });
  });

  it("reads the version's states and elements, and another version's when asked", async () => {
    const version = await currentVersion();
    const [later] = await db
      .insert(projectVersions)
      .values({
        organizationId: "org-a",
        projectId,
        major: 0,
        minor: 2,
        patch: 0,
        state: "ideas",
      })
      .returning();
    await addFeature("F-001", later!.id);
    const { overview } = instance();
    // Planned for v0.2.0: not an element of v0.1.0.
    expect(stateOf((await overview("awa")).json).functional).toBe("todo");
    const asked = (await overview("awa", { projectId, version: "v0.2.0" })).json;
    expect(asked.version.number).toBe("0.2.0");
    expect(stateOf(asked).functional).toBe("in_progress");

    await addFeature("F-002");
    expect(stateOf((await overview("awa")).json).functional).toBe("in_progress");

    await db.insert(versionDeliverables).values([
      {
        organizationId: "org-a",
        versionId: version.id,
        deliverable: "functional",
        state: "frozen",
      },
      {
        organizationId: "org-a",
        versionId: version.id,
        deliverable: "architecture",
        state: "dismissed",
      },
    ]);
    const { json } = await overview("awa");
    expect(stateOf(json)).toMatchObject({ functional: "frozen", architecture: "dismissed" });
    expect(json).toMatchObject({ frozen: 1, total: 6, submittable: true });
    expect((await overview("awa", { projectId, version: "9.9.9" })).status).toBe(404);
  });

  it("counts the v0.1.0 features without functional, the Functional spec's elements with it", async () => {
    await addFeature("F-001");
    const off = instance();
    const on = instance(["framing", "functional"]);
    const state = async (at: typeof off) => stateOf((await at.overview("awa")).json).functional;
    expect([await state(off), await state(on)]).toEqual(["in_progress", "todo"]);
    await db.delete(specEntities);
    // A group and no feature yet.
    await db.insert(specEntities).values({
      projectId,
      kind: "functional.group",
      key: "rappels",
      path: "functional/rappels/_group.md",
      data: {},
      plannedVersionId: null,
    });
    expect([await state(off), await state(on)]).toEqual(["todo", "in_progress"]);
  });

  it("is refused to the client side on the screen, over MCP and to the Koklo agent", async () => {
    const { overview, refusedOverMcp } = instance();
    expect((await overview("marie")).status).toBe(403);
    expect(await refusedOverMcp("awa")).toBe(false);
    expect(await refusedOverMcp("marie")).toBe(true);
    const doors = operationDoorsOf(
      { db, hub: { subscribe: () => () => undefined } } as unknown as ApiDeps,
      {
        authHandler: async () => new Response(null),
        authSecret: "unused",
        publicUrl: PUBLIC_URL,
        loginMethods: { github: false, magicLink: true },
        previewModules: ["framing"],
      },
    );
    const asAgent = (userId: string) =>
      doors
        .agentTools({ userId, organizationId: "org-a", request: null })
        .framing_overview?.execute?.(
          { projectId },
          { toolCallId: "c1", messages: [], context: {} },
        );
    expect(await asAgent("awa")).toMatchObject({ status: "done" });
    expect(await asAgent("marie")).toMatchObject({
      status: "error",
      error: { code: "FORBIDDEN" },
    });
  });

  it("does not exist when the instance does not preview framing", async () => {
    const { overview } = instance([]);
    expect((await overview("awa")).status).toBe(404);
  });
});
