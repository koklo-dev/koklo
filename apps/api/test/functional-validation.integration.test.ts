import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentConversations,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import { eq, inArray } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { buildOrganizationArchive } from "../src/privacy/archive.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-507: the client reads what her site will do and validates it group by group, over Postgres and the screen's door. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["moussa", "Moussa", "dev"],
    ["marie", "Marie Lefèvre", "client"],
    ["paul", "Paul", "business"],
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
  // Marie's and Paul's spaces follow the project (KO-304).
  const grants = await db
    .select()
    .from(coreRoleGrants)
    .where(inArray(coreRoleGrants.userId, ["marie", "paul"]));
  for (const toSpaceId of new Set(grants.map((grant) => grant.scopeId))) {
    await db.insert(coreShares).values({
      organizationId: "org-a",
      resourceKind: "project",
      resourceId: projectId,
      fromSpaceId: space.id,
      toSpaceId,
    });
  }
});

afterAll(async () => {
  await pool?.end();
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

function instance() {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "functional", "review", "versions"],
    messages: [functionalMessages, framingMessages, versionsMessages],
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
  return { h, call, ok };
}

type Api = ReturnType<typeof instance>;

/** Two groups for v0.1.0 and one for v0.2.0, the Functional spec frozen for v0.1.0. */
async function frozen({ ok }: Api) {
  await ok("versions.create", { title: "Plus tard" });
  for (const title of ["Prestations", "Rappels"]) {
    const { group } = await ok("functional.createGroup", { title });
    await ok("functional.createFeature", {
      group: group.id,
      title: `${title} 1`,
      summary: `Ce que fait ${title}.`,
      criteria: ["Un.", "Deux."],
    });
  }
  const { group } = await ok("functional.createGroup", { title: "Plus tard" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Carte cadeau",
    plannedFor: "0.2.0",
  });
  await ok("framing.freeze", { deliverable: "functional" });
}

describe("functional.clientSpec and functional.validateGroup (KO-507)", () => {
  it("gives her nothing before the version is with her, and refuses to validate", async () => {
    const api = instance();
    await frozen(api);
    const spec = await api.ok("functional.clientSpec", {}, "marie");
    expect(spec).toMatchObject({ version: null, groups: [], canValidate: false });
    const refused = await api.call("functional.validateGroup", { group: "rappels" }, "marie");
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({ key: "functional.error.notWithClient" });
  });

  it("lets her read the version's groups, validate one, and the team's Chez Marie counts it", async () => {
    const api = instance();
    await frozen(api);
    await api.ok("versions.submit", { note: "" });
    const spec = await api.ok("functional.clientSpec", {}, "marie");
    expect(spec).toMatchObject({
      version: "0.1.0",
      state: "with_client",
      submitted: { by: "Awa Diallo" },
      canValidate: true,
    });
    expect(spec.groups.map((group: Json) => [group.id, group.state])).toEqual([
      ["prestations", "to_validate"],
      ["rappels", "to_validate"],
    ]);
    expect(spec.groups[0].features).toEqual([
      { title: "Prestations 1", summary: "Ce que fait Prestations.", criteria: ["Un.", "Deux."] },
    ]);
    // Nothing of the agency's reaches her.
    const said = JSON.stringify(spec);
    for (const word of ["F-0", '"C1"', "plannedFor", "proposedBy", "reviewed", "Carte cadeau"]) {
      expect(said).not.toContain(word);
    }

    // A Viewer reads it, may not validate; the agency may not validate for her.
    expect((await api.ok("functional.clientSpec", {}, "paul")).canValidate).toBe(false);
    expect((await api.call("functional.validateGroup", { group: "rappels" }, "paul")).status).toBe(
      403,
    );
    expect((await api.call("functional.validateGroup", { group: "rappels" }, "awa")).status).toBe(
      403,
    );
    expect(
      (await api.call("functional.validateGroup", { group: "rappels" }, "moussa")).status,
    ).toBe(403);
    expect((await api.ok("functional.clientSpec", {}, "awa")).canValidate).toBe(false);

    const done = await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
    expect(done).toMatchObject({ version: "0.1.0", group: { id: "rappels", title: "Rappels" } });
    const twice = await api.call("functional.validateGroup", { group: "rappels" }, "marie");
    expect(twice.status).toBe(409);
    expect(twice.json.data).toMatchObject({ key: "functional.error.alreadyValidated" });
    const later = await api.call("functional.validateGroup", { group: "plus-tard" }, "marie");
    expect(later.status).toBe(404);

    const after = await api.ok("functional.clientSpec", {}, "marie");
    expect(after.groups[1]).toMatchObject({
      state: "validated",
      validated: { by: "Marie Lefèvre", mine: true },
    });
    expect((await api.ok("functional.clientSpec", {}, "paul")).groups[1].validated).toMatchObject({
      by: "Marie Lefèvre",
      mine: false,
    });

    // The team: Chez Marie says one group validated out of two, the bell and the log say it.
    expect((await api.ok("versions.get")).progress).toEqual([
      { part: "functional", validated: 1, total: 2 },
    ]);
    const bell = await api.ok("notifications.list", {}, "moussa");
    expect(bell.items[0]).toMatchObject({
      app: "functional",
      message: {
        key: "functional.notice.validated",
        params: { person: "Marie Lefèvre", group: "Rappels" },
      },
    });
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "functional.validateGroup"));
    expect(logged).toMatchObject([
      { userId: "marie", messageKey: "functional.log.groupValidated" },
    ]);
    const archive = await buildOrganizationArchive(db, installedModules, "org-a");
    expect(JSON.stringify(archive)).toContain('"groupId":"rappels"');
  });
});

describe("what she is shown of the versions she was handed (KO-507)", () => {
  async function desktopOf({ h }: Api, user = "marie") {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/desktop/get`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: {} }),
    });
    const body = (await response.json()) as { json: Json };
    return body.json.projects[0] as Json;
  }

  it("keeps her group once a version was handed to her, even back in framing with her changes", async () => {
    const api = instance();
    await frozen(api);
    expect(await desktopOf(api)).toMatchObject({ versionHanded: false });
    await api.ok("versions.submit", { note: "" });
    expect(await desktopOf(api)).toMatchObject({ stage: "validation", versionHanded: true });
    // Her changes send the version back to the agency (KO-508): the project reads framing again, her group stays.
    await db
      .update(projectVersions)
      .set({ state: "changes_requested" })
      .where(eq(projectVersions.projectId, projectId));
    expect(await desktopOf(api)).toMatchObject({ stage: "framing", versionHanded: true });
    const spec = await api.ok("functional.clientSpec", {}, "marie");
    expect(spec).toMatchObject({
      version: "0.1.0",
      state: "changes_requested",
      canValidate: false,
    });
    // Taken back into framing before it is handed again: nothing of it is hers.
    await db
      .update(projectVersions)
      .set({ state: "framing" })
      .where(eq(projectVersions.projectId, projectId));
    expect(await desktopOf(api)).toMatchObject({ versionHanded: false });
  });
});

describe("the agency's reads, asked by the client (KO-507)", () => {
  it("give her nothing of the spec being written, of Koklo's proposals or of other versions", async () => {
    const api = instance();
    await frozen(api);
    await api.ok("versions.submit", { note: "" });
    const feature = (await api.ok("functional.list")).features[0].id as string;
    expect(feature).toMatch(/^F-/);

    // The spec's agency views: empty, or not found for one element (the same answer as for one that does not exist).
    expect(await api.ok("functional.list", {}, "marie")).toMatchObject({
      groups: [],
      features: [],
      versions: [],
      total: 0,
    });
    expect((await api.call("functional.get", { feature }, "marie")).status).toBe(404);
    expect(
      (await api.call("functional.reviewProposal", { proposal: feature }, "marie")).status,
    ).toBe(404);
    expect(await api.ok("functional.reviewGroups", {}, "marie")).toMatchObject({
      groups: [],
      total: 0,
    });
    expect(await api.ok("functional.reviewSummary", {}, "marie")).toMatchObject({
      version: null,
      total: 0,
    });
    expect(await api.ok("functional.search", { query: "Prestations" }, "marie")).toMatchObject({
      items: [],
      features: [],
      total: 0,
    });
    // Of the versions, only hers.
    expect(await api.ok("functional.validationProgress", { version: "0.2.0" }, "marie")).toEqual({
      version: null,
      validated: 0,
      total: 0,
    });
    expect(await api.ok("functional.validationProgress", {}, "marie")).toMatchObject({
      version: "0.1.0",
      total: 2,
    });
    // The Review and the Versions page are the agency's: her role holds neither `review.read` nor `versions.read`.
    for (const operation of ["review.overview", "versions.get", "versions.list"]) {
      expect((await api.call(operation, {}, "marie")).status, operation).toBe(403);
      expect((await api.call(operation, {}, "paul")).status, operation).toBe(403);
    }
    // The agency reads them all.
    expect((await api.ok("functional.list", {}, "moussa")).total).toBe(3);
    expect((await api.call("functional.get", { feature }, "moussa")).status).toBe(200);
    expect((await api.ok("functional.search", { query: "Prestations" }, "moussa")).total).toBe(1);
    expect((await api.call("review.overview", {}, "moussa")).status).toBe(200);
    expect((await api.call("versions.get", {}, "moussa")).status).toBe(200);
  });
});

describe("functional.validateGroup from an agent (KO-507)", () => {
  it("waits for her confirmation: it cannot be undone and it tells the team", async () => {
    const api = instance();
    await frozen(api);
    await api.ok("versions.submit", { note: "" });
    const doors = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      previewModules: ["framing", "functional", "review", "versions"],
    });
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    const [conversation] = await db
      .insert(coreAgentConversations)
      .values({
        organizationId: "org-a",
        spaceId: project?.spaceId ?? "",
        projectId,
        userId: "marie",
        title: "t",
      })
      .returning({ id: coreAgentConversations.id });
    await expect(
      doors.invoker.invoke(
        "agent",
        "functional.validateGroup",
        { projectId, group: "rappels" },
        {
          actor: { kind: "agent", userId: "marie", agentId: "koklo" },
          organizationId: "org-a",
          locale: "fr",
          timeZone: "UTC",
          conversationId: conversation?.id ?? "",
        },
      ),
    ).rejects.toMatchObject({ name: "ConfirmationPending" });
    const validations = await db.execute("select 1 from functional_validations" as never);
    expect(validations.rows).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toMatchObject([
      { status: "pending", operationId: "functional.validateGroup", userId: "marie" },
    ]);
  });
});
