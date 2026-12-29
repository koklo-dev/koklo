import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
  specChanges,
  specEntities,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import { and, desc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-602: any version's elements, "Plus tard", and changing or deleting a version, over Postgres and the screen's door. */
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
  // Marie's space follows the project (KO-304): she is its client.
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
type Preview = "framing" | "functional" | "review" | "versions";

function instance(
  previewModules: readonly Preview[] = ["framing", "functional", "review", "versions"],
) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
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

/** v0.2.0 and v0.3.0 opened beside v0.1.0, F-031 planned for v0.3.0 and F-032 for no version, as the boards say. */
async function boards(ok: ReturnType<typeof instance>["ok"]) {
  await ok("versions.create", { number: "0.2.0" });
  await ok("versions.create", { number: "0.3.0" });
  const { group } = await ok("functional.createGroup", { title: "Paiement" });
  await ok("functional.createFeature", { group: group.id, title: "Réserver" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Payer en plusieurs fois",
    plannedFor: "0.3.0",
  });
  await ok("functional.createFeature", { group: group.id, title: "Offrir une carte cadeau" });
  await ok("functional.updateFeature", { feature: "F-003", baseVersion: 1, plannedFor: null });
}

const plannedFor = async (key: string) => {
  const [row] = await db
    .select({ planned: projectVersions.minor })
    .from(specEntities)
    .leftJoin(projectVersions, eq(projectVersions.id, specEntities.plannedVersionId))
    .where(and(eq(specEntities.projectId, projectId), eq(specEntities.key, key)));
  return row?.planned === null || row?.planned === undefined ? null : `0.${row.planned}.0`;
};

describe("versions.elements: what a version holds, and Plus tard (KO-602)", () => {
  it("lists F-031 in v0.3.0, new and to frame, noted by Awa; F-032 in Plus tard, and the sidebar's 1 idée", async () => {
    const { ok } = instance();
    await boards(ok);
    const v3 = await ok("versions.elements", { version: "v0.3.0" });
    expect(v3).toMatchObject({
      version: "0.3.0",
      elements: [
        {
          deliverable: "functional",
          id: "F-002",
          title: "Payer en plusieurs fois",
          change: "new",
          origin: { kind: "noted", by: "Awa" },
          state: "toFrame",
          open: { app: "functional", path: "/feature/F-002" },
        },
      ],
    });
    expect(Number.isNaN(Date.parse(v3.elements[0].origin.at))).toBe(false);
    const later = await ok("versions.elements", { version: null });
    expect(later).toMatchObject({
      version: null,
      elements: [{ id: "F-003", title: "Offrir une carte cadeau", state: "unplanned" }],
    });
    expect((await ok("versions.list")).later).toBe(1);
    // An element first written by the client is her idea.
    await db
      .update(specChanges)
      .set({ authorId: "marie", authorName: "Marie Lefèvre" })
      .where(and(eq(specChanges.projectId, projectId), eq(specChanges.key, "F-003")));
    expect((await ok("versions.elements", { version: null })).elements[0].origin).toMatchObject({
      kind: "client",
      by: "Marie",
    });
    // A Developer reads them too.
    expect((await ok("versions.elements", { version: "0.1.0" }, "moussa")).elements).toMatchObject([
      { id: "F-001" },
    ]);
  });

  it("says frozen once the Functional spec is frozen for the version, and 404 for a version the project lacks", async () => {
    const { ok, call } = instance();
    await boards(ok);
    await ok("framing.freeze", { deliverable: "functional" });
    expect((await ok("versions.elements", { version: "0.1.0" })).elements).toMatchObject([
      { id: "F-001", state: "frozen" },
    ]);
    expect((await call("versions.elements", { version: "0.9.0" })).status).toBe(404);
  });

  it("gives any version's page with when it was opened", async () => {
    const { ok } = instance();
    await boards(ok);
    const page = await ok("versions.get", { version: "0.3.0" });
    expect(page.version).toMatchObject({ number: "0.3.0", state: "ideas" });
    expect(Number.isNaN(Date.parse(page.version.createdAt))).toBe(false);
    expect(page.versions.map((line: Json) => [line.number, line.current])).toEqual([
      ["0.1.0", true],
      ["0.2.0", false],
      ["0.3.0", false],
    ]);
  });
});

describe("versions.update: an unsigned version's number, title, goal and framing (KO-602)", () => {
  it("renames, gives a goal, moves it to framing and renumbers it, its elements following", async () => {
    const { ok } = instance();
    await boards(ok);
    expect(
      await ok("versions.update", {
        version: "0.3.0",
        number: "v0.4.0",
        title: "Fidélité",
        goal: "Payer   en plusieurs fois",
        state: "framing",
      }),
    ).toEqual({
      version: "0.4.0",
      title: "Fidélité",
      goal: "Payer en plusieurs fois",
      state: "framing",
    });
    expect(await plannedFor("F-002")).toBe("0.4.0");
    // The element's file is written again, so that the sync writes its new planned_for.
    const [last] = await db
      .select({ key: specChanges.key })
      .from(specChanges)
      .where(and(eq(specChanges.projectId, projectId), eq(specChanges.kind, "functional.feature")))
      .orderBy(desc(specChanges.id))
      .limit(1);
    expect(last?.key).toBe("F-002");
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "versions.update"));
    expect(logged).toMatchObject([{ userId: "awa", messageKey: "versions.log.updated" }]);
  });

  it("refuses a number taken or below the first version, a signed version, a version past the ideas, and a Developer", async () => {
    const { ok, call } = instance();
    await boards(ok);
    const taken = await call("versions.update", { version: "0.3.0", number: "0.2.0" });
    expect([taken.status, taken.json.data.key]).toEqual([409, "kit.error.versionExists"]);
    const low = await call("versions.update", { version: "0.3.0", number: "0.0.5" });
    expect([low.status, low.json.data.key]).toEqual([400, "kit.error.versionTooLow"]);
    expect((await call("versions.update", { version: "0.3.0", title: "x" }, "moussa")).status).toBe(
      403,
    );
    await ok("versions.update", { version: "0.2.0", state: "framing" });
    await db
      .update(projectVersions)
      .set({ state: "with_client" })
      .where(eq(projectVersions.minor, 2));
    const past = await call("versions.update", { version: "0.2.0", state: "framing" });
    expect([past.status, past.json.data.key]).toEqual([400, "versions.error.notIdeas"]);
    await db
      .update(projectVersions)
      .set({ state: "validated" })
      .where(eq(projectVersions.minor, 1));
    const signed = await call("versions.update", { version: "0.1.0", title: "Signée" });
    expect([signed.status, signed.json.data.key]).toEqual([409, "versions.error.signed"]);
  });
});

describe("versions.delete: an unsigned version, its elements moved in one logged transaction (KO-602)", () => {
  it("deletes v0.3.0 with moveTo Later: F-031 is in Plus tard and the change is logged", async () => {
    const { ok } = instance();
    await boards(ok);
    expect(await ok("versions.delete", { version: "0.3.0", moveTo: null })).toEqual({
      version: "0.3.0",
      movedTo: null,
      moved: 1,
    });
    expect(await plannedFor("F-002")).toBeNull();
    expect(
      (await ok("versions.elements", { version: null })).elements.map((e: Json) => e.id),
    ).toEqual(["F-002", "F-003"]);
    expect((await ok("versions.list")).versions.map((line: Json) => line.number)).toEqual([
      "0.1.0",
      "0.2.0",
    ]);
    const [moved] = await db
      .select()
      .from(specChanges)
      .where(and(eq(specChanges.projectId, projectId), eq(specChanges.key, "F-002")))
      .orderBy(desc(specChanges.id))
      .limit(1);
    expect(moved).toMatchObject({
      authorId: "awa",
      before: { planned_for: "0.3.0" },
      after: { planned_for: "later" },
    });
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "versions.delete"));
    expect(logged).toMatchObject([
      {
        userId: "awa",
        messageKey: "versions.log.deletedLater",
        messageParams: { version: "0.3.0", count: 1 },
      },
    ]);
  });

  it("moves the elements to another version", async () => {
    const { ok } = instance();
    await boards(ok);
    expect(await ok("versions.delete", { version: "0.3.0", moveTo: "0.2.0" })).toEqual({
      version: "0.3.0",
      movedTo: "0.2.0",
      moved: 1,
    });
    expect(await plannedFor("F-002")).toBe("0.2.0");
  });

  it("refuses a signed version, a signed target, the version itself, the last version, and a Developer", async () => {
    const { ok, call } = instance();
    const last = await call("versions.delete", { version: "0.1.0", moveTo: null });
    expect([last.status, last.json.data.key]).toEqual([400, "versions.error.lastVersion"]);
    await boards(ok);
    expect(
      (await call("versions.delete", { version: "0.3.0", moveTo: null }, "moussa")).status,
    ).toBe(403);
    const self = await call("versions.delete", { version: "0.3.0", moveTo: "0.3.0" });
    expect([self.status, self.json.data.key]).toEqual([400, "versions.error.moveToSelf"]);
    await db
      .update(projectVersions)
      .set({ state: "validated" })
      .where(eq(projectVersions.minor, 1));
    const signed = await call("versions.delete", { version: "0.1.0", moveTo: null });
    expect([signed.status, signed.json.data.key]).toEqual([409, "versions.error.signed"]);
    const into = await call("versions.delete", { version: "0.3.0", moveTo: "0.1.0" });
    expect([into.status, into.json.data.key]).toEqual([409, "versions.error.signed"]);
    expect(await plannedFor("F-002")).toBe("0.3.0");
  });
});
