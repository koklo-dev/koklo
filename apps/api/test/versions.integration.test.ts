import type { PlatformContract } from "@koklo/contract";
import { isSigned, VERSION_STATES, type VersionsContract, versionsContract } from "@koklo/contract";
import {
  type Database,
  PROJECT_VERSION_STATES,
  projects,
  projectVersions,
  specEntities,
} from "@koklo/db";
import { productSpace } from "@koklo/kit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { mcpToolsOf } from "../src/mcp/server.ts";
import { enabledModuleIds, installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-401: the versions operations, what a project says of its version, and the preview flag. */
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
});

afterAll(async () => {
  await pool?.end();
});

/** The app as an instance with these preview modules serves it, and the screen's client of one of its people. */
function instance(previewModules: readonly ("framing" | "functional")[] = ["framing"]) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
  });
  const clientOf = (user: string) =>
    createORPCClient(
      new RPCLink({
        url: `${PUBLIC_URL}/rpc`,
        headers: { "x-test-user": user, origin: PUBLIC_URL },
        fetch: async (request) => h.app.fetch(request),
      }),
    ) as unknown as ContractRouterClient<PlatformContract & VersionsContract>;
  return { h, clientOf };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (error instanceof ORPCError) {
      return (error.data as { key?: string } | undefined)?.key ?? error.code;
    }
    throw error;
  }
}

describe("versions.list and versions.create (KO-401)", () => {
  it("lists v0.1.0, then opens v0.2.0 at the Ideas stage and writes versions.yaml", async () => {
    const { h, clientOf } = instance();
    const awa = clientOf("awa");
    const first = await awa.versions.list({ projectId });
    expect(first.versions).toMatchObject([
      { number: "0.1.0", state: "framing", current: true, title: "" },
    ]);
    const made = await awa.versions.create({ projectId, title: "Payer en ligne" });
    expect(made).toMatchObject({ number: "0.2.0", state: "ideas", current: false });
    expect((await awa.versions.list({ projectId })).versions.map((v) => v.number)).toEqual([
      "0.1.0",
      "0.2.0",
    ]);
    const [file] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.path, "versions.yaml"));
    expect(file?.data).toMatchObject({
      versions: [{ number: "0.1.0" }, { number: "0.2.0", title: "Payer en ligne" }],
    });
    expect(h.synced).toContain(projectId);
    const log = await awa.activity.list({ projectId });
    expect(log.items.map((entry) => entry.text)).toContain("Version v0.2.0 created");
  });

  it("never reaches another organization's project, on the screen or over MCP", async () => {
    await seedMember(db, { id: "bob", name: "bob" }, { id: "org-b", role: "owner" });
    await grantLegacyRole(db, { organizationId: "org-b", userId: "bob", role: "owner" });
    const space = await defaultSpaceOf(db, "org-b", productSpace, "bob");
    const [other] = await db
      .insert(projects)
      .values({
        organizationId: "org-b",
        spaceId: space.id,
        name: "Autre",
        repoOwner: "b",
        repoName: "autre",
      })
      .returning();
    const theirs = other!.id;
    const { h, clientOf } = instance();
    const awa = clientOf("awa");
    expect(await codeOf(awa.versions.list({ projectId: theirs }))).not.toBe("OK");
    expect(await codeOf(awa.versions.create({ projectId: theirs, title: "V2" }))).not.toBe("OK");

    const made = await h.app.fetch(
      new Request(`${PUBLIC_URL}/rpc/agents/createToken`, {
        method: "POST",
        headers: { "x-test-user": "awa", origin: PUBLIC_URL, "content-type": "application/json" },
        body: JSON.stringify({ json: { name: "awa's agent" } }),
      }),
    );
    const { token } = ((await made.json()) as { json: { token: string } }).json;
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
        fetch: async (url, init) => h.app.fetch(new Request(url, init)),
      }),
    );
    const call = async (name: string, args: Record<string, unknown>) =>
      ((await client.callTool({ name, arguments: args })) as CallToolResult).isError === true;
    // The token works on her own project, and on none of organization B's.
    expect(await call("versions_list", { projectId })).toBe(false);
    expect(await call("versions_list", { projectId: theirs })).toBe(true);
    expect(await call("versions_create", { projectId: theirs, title: "V2" })).toBe(true);
    await client.close();

    const rows = await db
      .select()
      .from(projectVersions)
      .where(eq(projectVersions.projectId, theirs));
    expect(rows).toHaveLength(1);
  });

  it("refuses a number taken, or before the first version", async () => {
    const awa = instance().clientOf("awa");
    const create = (number: string) => awa.versions.create({ projectId, title: "V", number });
    expect(await codeOf(create("0.1.0"))).toBe("kit.error.versionExists");
    expect(await codeOf(create("v0.0.1"))).toBe("kit.error.versionTooLow");
    expect(await codeOf(create("v0.1.1"))).toBe("OK");
  });

  it("lets the agency read them, Owner and Admin only create them, and gives the client nothing", async () => {
    const { clientOf } = instance();
    expect(await codeOf(clientOf("moussa").versions.list({ projectId }))).toBe("OK");
    expect(await codeOf(clientOf("moussa").versions.create({ projectId, title: "V2" }))).toBe(
      "kit.error.permissionHeldBy",
    );
    expect(await codeOf(clientOf("marie").versions.list({ projectId }))).not.toBe("OK");
  });
});

describe("the project's version and stage come from its current version (KO-401)", () => {
  it("says what v0.1.0 projects said before, and follows the current version", async () => {
    const awa = instance([]).clientOf("awa");
    expect(await awa.projects.get({ projectId })).toMatchObject({
      version: "0.1.0",
      stage: "idea",
    });
    await db.insert(projectVersions).values({
      organizationId: "org-a",
      projectId,
      major: 0,
      minor: 2,
      patch: 0,
      state: "framing",
    });
    await db
      .update(projectVersions)
      .set({ state: "construction" })
      .where(eq(projectVersions.minor, 1));
    // v0.1.0 is signed: v0.2.0 is the one being worked on.
    expect(await awa.projects.get({ projectId })).toMatchObject({
      version: "0.2.0",
      stage: "framing",
    });
  });
});

describe("KOKLO_PREVIEW_MODULES (KO-401)", () => {
  const toolsOf = (previewModules: readonly ("framing" | "functional")[]) => {
    const deps = { db, actorOf: async () => undefined } as unknown as ApiDeps;
    const doors = operationDoorsOf(deps, {
      authHandler: async () => new Response(null),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: true },
      previewModules,
    });
    return mcpToolsOf(doors.registry).map((tool) => tool.name);
  };

  it("lists no framing or versions tool without it, and keeps the v0.1.0 Functional app's", () => {
    const off = toolsOf([]);
    expect(off.filter((tool) => /^(framing|versions)_/.test(tool))).toEqual([]);
    expect(off.filter((tool) => tool.startsWith("functional_")).sort()).toEqual([
      "functional_createEntity",
      "functional_deleteEntity",
      "functional_listEntities",
      "functional_updateEntity",
    ]);
  });

  it("serves the versions operations with framing, on the screen and over MCP", async () => {
    expect(toolsOf(["framing"])).toEqual(
      expect.arrayContaining(["versions_list", "versions_create"]),
    );
    expect(toolsOf(["functional"])).not.toContain("versions_list");
    const { h, clientOf } = instance([]);
    expect(await codeOf(clientOf("awa").versions.list({ projectId }))).toBe("NOT_FOUND");
    const config = await h.app.fetch(new Request(`${PUBLIC_URL}/api/config`));
    expect(await config.json()).toMatchObject({ previewModules: [] });
  });

  it("disables the preview modules it does not list, and no other", () => {
    const module = (id: string) => ({ ...installedModules[0]!, id });
    const preview = [
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "mockups",
      "data",
      "technical",
      "architecture",
      "tickets",
      "acceptance",
      "agents",
    ];
    const shipped = installedModules.filter((m) => !preview.includes(m.id));
    const all = [...shipped, ...preview.map(module)];
    expect(enabledModuleIds(all, [])).toEqual(shipped.map((m) => m.id));
    expect(enabledModuleIds(all, ["framing"])).toContain("framing");
    expect(enabledModuleIds(all, ["framing"])).not.toContain("functional");
    expect(enabledModuleIds(all, ["framing", "functional"])).not.toContain("review");
    expect(enabledModuleIds(all, ["framing", "functional"])).not.toContain("versions");
    expect(enabledModuleIds(all, ["framing", "versions"])).toContain("versions");
    expect(enabledModuleIds(all, ["framing", "versions"])).not.toContain("design");
    expect(enabledModuleIds(all, ["framing", "design"])).toContain("design");
    expect(enabledModuleIds(all, ["framing", "design"])).not.toContain("mockups");
    expect(enabledModuleIds(all, ["framing", "design", "mockups"])).toContain("mockups");
    expect(enabledModuleIds(all, ["framing", "design", "mockups"])).not.toContain("data");
    expect(enabledModuleIds(all, ["framing", "data"])).toContain("data");
    expect(enabledModuleIds(all, ["framing", "data"])).not.toContain("technical");
    expect(enabledModuleIds(all, ["framing", "technical"])).toContain("technical");
    expect(enabledModuleIds(all, ["framing", "technical"])).not.toContain("architecture");
    expect(enabledModuleIds(all, ["framing", "architecture"])).toContain("architecture");
    expect(enabledModuleIds(all, ["framing", "versions", "design"])).not.toContain("tickets");
    expect(enabledModuleIds(all, ["framing", "versions", "design", "tickets"])).toContain(
      "tickets",
    );
    expect(
      loadModules(installedModules, enabledModuleIds(installedModules, [])).modules,
    ).toHaveLength(shipped.length);
  });
});

describe("the version states of the database and of the contract", () => {
  it("are the same", () => {
    expect([...PROJECT_VERSION_STATES]).toEqual([...VERSION_STATES]);
    expect(VERSION_STATES.filter(isSigned)).toEqual([
      "validated",
      "construction",
      "acceptance",
      "delivered",
    ]);
    expect(Object.keys(versionsContract.versions)).toEqual(["list", "create"]);
  });
});
