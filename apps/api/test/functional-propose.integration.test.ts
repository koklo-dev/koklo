import {
  coreRoleGrants,
  coreShares,
  createKitDatabase,
  type Database,
  projects,
  specEntities,
} from "@koklo/db";
import { functionalMessages, functionalRuns } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { SimulatedLlm } from "@koklo/llm/testing";
import { defaultCodecs, writeSpec } from "@koklo/sync";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { type Limits, readLimits } from "../src/limits/config.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-405: asking Koklo for the Functional spec, stopping it, and keeping or dismissing what it proposed. */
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
    messages: [functionalMessages],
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
  return { h, call, ok, tool, answer: () => JSON.stringify(answered) };
}

async function publishIdea(ok: ReturnType<typeof instance>["ok"]) {
  await ok("idea.updatePage", {
    page: "besoin",
    contentMd: "Réserver en ligne au salon.",
    baseVersion: null,
  });
  await ok("idea.publish");
}

const runs = async () => {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  const kitDb = createKitDatabase(db, {
    organizationId: "org-a",
    spaceId: project!.spaceId,
    spaces: "organization",
  });
  return { kitDb, rows: await kitDb.select(functionalRuns) };
};

/** A feature as the worker writes it: proposed by Koklo, to review. */
async function proposed(id: string, group: string) {
  await writeSpec(
    db,
    { codecs: defaultCodecs(), requestSync: async () => undefined },
    { actor: { kind: "person", userId: "awa" } },
    projectId,
    {
      op: "create",
      kind: "functional.feature",
      data: {
        id,
        group,
        title: `Proposed ${id}`,
        summary: "",
        description: "",
        criteria: [{ id: "C1", text: "One." }],
        nextCriterion: 2,
        proposedBy: "koklo",
        toReview: true,
      },
    },
  );
}

describe("asking Koklo for the Functional spec (KO-405)", () => {
  it("refuses it without a published idea, and queues nothing", async () => {
    const { call, h } = instance();
    const out = await call("functional.propose", { mode: "essential" });
    expect(out.status).toBe(400);
    expect(out.json.data.key).toBe("functional.error.noIdea");
    expect(h.proposals).toEqual([]);
  });

  it("refuses it without a usable AI key", async () => {
    const { ok, call, h } = instance({ llm: false });
    await publishIdea(ok);
    const out = await call("functional.propose");
    expect(out.status).toBe(400);
    expect(out.json.data.key).toBe("kit.error.agentUnavailable");
    expect(h.proposals).toEqual([]);
  });

  it("records the run on the published version, queues it once, and refuses a second one", async () => {
    const { ok, call, h } = instance();
    await publishIdea(ok);
    const out = await ok("functional.propose", { instruction: "Start with booking." });
    expect(out.status).toBe("queued");
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    expect(h.proposals).toEqual([
      { runId: out.runId, organizationId: "org-a", spaceId: project!.spaceId },
    ]);
    expect((await runs()).rows).toMatchObject([
      { mode: "essential", ideaVersion: 1, userId: "awa", instruction: "Start with booking." },
    ]);
    expect((await ok("functional.list")).proposal).toMatchObject({
      status: "queued",
      written: 0,
      groups: [],
    });
    expect((await call("functional.propose")).status).toBe(409);
    expect(h.proposals).toHaveLength(1);

    expect(await ok("functional.stopProposal", { runId: out.runId })).toEqual({
      stopped: true,
      written: 0,
    });
    await ok("functional.propose");
    expect(h.proposals).toHaveLength(2);
  });

  it("refuses a pasted AI key without keeping it", async () => {
    const { ok, call, h } = instance();
    await publishIdea(ok);
    const out = await call("functional.propose", {
      instruction: `use sk-ant-api03-${"a".repeat(40)}`,
    });
    expect(out.status).toBe(400);
    expect((await runs()).rows).toEqual([]);
    expect(h.proposals).toEqual([]);
  });

  it("carries on a failed run, and only the latest", async () => {
    const { ok, call, h } = instance();
    await publishIdea(ok);
    const first = await ok("functional.propose");
    const { kitDb } = await runs();
    await kitDb.update(
      functionalRuns,
      { id: first.runId },
      { status: "failed", errorKey: "functional.run.errorProvider" },
    );
    const again = await ok("functional.propose", { mode: "resume", runId: first.runId });
    expect(again.runId).toBe(first.runId);
    expect((await runs()).rows).toMatchObject([{ status: "queued", errorKey: null }]);
    expect(h.proposals).toHaveLength(2);
    // Running: nothing else starts.
    expect((await call("functional.propose", { mode: "resume", runId: first.runId })).status).toBe(
      409,
    );
  });

  it("takes a run without progress as failed, and lets the person try again", async () => {
    const { ok, h } = instance();
    await publishIdea(ok);
    const first = await ok("functional.propose");
    await db.execute(sql`update functional_runs set updated_at = now() - interval '11 minutes'`);
    expect((await ok("functional.list")).proposal).toMatchObject({
      status: "failed",
      errorKey: "functional.run.errorStalled",
    });
    const again = await ok("functional.propose", { mode: "resume", runId: first.runId });
    expect(again.runId).toBe(first.runId);
    expect((await ok("functional.list")).proposal.status).toBe("queued");
    await db.execute(sql`update functional_runs set updated_at = now() - interval '11 minutes'`);
    const other = await ok("functional.propose");
    expect((await runs()).rows.find((run) => run.id === first.runId)?.status).toBe("failed");
    expect(other.runId).not.toBe(first.runId);
    expect(h.proposals).toHaveLength(3);
  });

  it("leaves a run that could not be queued ready to be tried again", async () => {
    const { ok, h } = instance();
    await publishIdea(ok);
    h.proposals.push = () => {
      throw new Error("The queue is down");
    };
    await ok("functional.propose");
    expect((await ok("functional.list")).proposal).toMatchObject({
      status: "failed",
      errorKey: "functional.run.errorStalled",
    });
  });

  it("bounds the launches an hour in a project, and the runs at once in the organization", async () => {
    const { ok, call } = instance({
      limits: { ...readLimits({}), functionalRuns: { limit: 2, windowSeconds: 3600 } },
    });
    await publishIdea(ok);
    for (let launch = 0; launch < 2; launch += 1) {
      const { runId } = await ok("functional.propose");
      await ok("functional.stopProposal", { runId });
    }
    expect((await call("functional.propose")).status).toBe(429);

    const busy = instance({ limits: { ...readLimits({}), functionalRunsActive: 1 } });
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    const [other] = await db
      .insert(projects)
      .values({ ...project!, id: undefined, name: "Autre", repoName: "autre" })
      .returning();
    const { kitDb } = await runs();
    await kitDb.insert(functionalRuns, {
      projectId: other!.id,
      userId: "awa",
      mode: "essential",
      status: "writing",
      instruction: "",
      ideaVersion: 1,
      locale: "fr",
      contentLocale: "fr",
    });
    const refused = await busy.call("functional.propose");
    expect(refused.status).toBe(429);
    expect(refused.json.data.key).toBe("functional.error.tooManyRuns");
  });

  it("is asked over MCP by the person's agent, within their permissions", async () => {
    const { ok, tool, h } = instance();
    await publishIdea(ok);
    expect(await tool("marie", "functional_propose", { projectId })).toBe(true);
    expect(h.proposals).toEqual([]);
    expect(await tool("awa", "functional_propose", { projectId })).toBe(false);
    expect(h.proposals).toHaveLength(1);
  });

  it("keeps a proposed feature as written, and removes a dismissed one, counts following", async () => {
    const { ok, call, tool } = instance();
    await ok("functional.createGroup", { title: "Rappels" });
    await proposed("F-001", "rappels");
    await proposed("F-002", "rappels");
    const before = await ok("functional.list");
    expect(before).toMatchObject({ toReview: 2, groups: [{ state: "to_review" }] });
    expect(await ok("functional.get", { feature: "F-001" })).toMatchObject({
      state: "to_review",
      feature: { proposedBy: "koklo" },
    });

    expect(
      (await call("functional.acceptProposed", { proposal: "F-001", baseVersion: 1 }, "marie"))
        .status,
    ).toBe(403);
    const kept = await ok("functional.acceptProposed", { proposal: "F-001", baseVersion: 1 });
    expect(kept).toMatchObject({ id: "F-001", reviewed: "accepted" });
    expect((await ok("functional.get", { feature: "F-001" })).feature).toMatchObject({
      proposedBy: "koklo",
    });
    expect((await ok("functional.get", { feature: "F-001" })).state).toBe("written");
    expect(
      (await call("functional.acceptProposed", { proposal: "F-001", baseVersion: 2 })).status,
    ).toBe(400);

    expect(
      await tool("awa", "functional_dismissProposed", {
        projectId,
        proposal: "F-002",
        baseVersion: 1,
      }),
    ).toBe(false);
    const after = await ok("functional.list");
    expect(after).toMatchObject({ toReview: 0, groups: [{ featureCount: 1, state: "reviewed" }] });
    const rows = await db.select().from(specEntities).where(eq(specEntities.key, "F-002"));
    expect(rows[0]?.deletedAt).not.toBeNull();
  });

  it("has no such operation without the preview flag", async () => {
    const { call } = instance({ previewModules: [] });
    for (const operation of ["propose", "stopProposal", "acceptProposed", "dismissProposed"]) {
      expect((await call(`functional.${operation}`, { feature: "F-001" })).status, operation).toBe(
        404,
      );
    }
  });
});
