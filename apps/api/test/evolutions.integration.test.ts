import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import { and, desc, eq, isNull } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-604: a change planned for a later version, over Postgres and the three doors' screen door. */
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

/**
 * F-020 in v0.1.0 and v0.2.0 opened beside it, then v0.1.0 signed through the real path (KO-605): the Functional spec
 * frozen, the version handed to Marie, her group validated and her signature.
 */
async function signed(ok: ReturnType<typeof instance>["ok"]) {
  await ok("versions.create", { number: "0.2.0" });
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h.", "Ça marche aussi sur téléphone.", "Un message clair."],
    plannedFor: "0.1.0",
  });
  await ok("framing.freeze", { deliverable: "functional" });
  await ok("versions.submit", { note: "" });
  await ok("functional.validateGroup", { group: group.id }, "marie");
  await ok("versions.approve", {}, "marie");
  const [v1] = await db
    .select({ state: projectVersions.state })
    .from(projectVersions)
    .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, 1)));
  expect(v1?.state).toBe("validated");
}

const NEW_C2 = "Le SMS commence par le prénom de la cliente.";
const criteria = [
  { id: "C1", text: "La veille à 18 h." },
  { id: "C2", text: NEW_C2 },
  { id: "C3", text: "Un message clair." },
];

describe("a change planned for a later version (KO-604)", () => {
  it("keeps v0.1.0 as signed, gives v0.2.0 the new C2, logs it and counts it in v0.2.0 as modified", async () => {
    const { ok } = instance();
    await signed(ok);
    const out = await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria,
    });
    expect(out).toMatchObject({ changed: true, forVersion: "0.2.0", feature: { version: 1 } });
    const base = await ok("functional.get", { feature: "F-001" });
    expect(base.feature.criteria[1].text).toBe("Ça marche aussi sur téléphone.");
    expect(base.changes).toEqual([{ version: "0.2.0", line: NEW_C2, revision: 1 }]);
    const later = await ok("functional.get", { feature: "F-001", at: "0.2.0" });
    expect(later.feature.criteria[1].text).toBe(NEW_C2);

    const [change] = await db
      .select()
      .from(specChanges)
      .where(eq(specChanges.projectId, projectId))
      .orderBy(desc(specChanges.id))
      .limit(1);
    expect(change?.targetVersionId).not.toBeNull();
    const [logged] = await db
      .select()
      .from(coreActivity)
      .orderBy(desc(coreActivity.occurredAt))
      .limit(1);
    expect(logged?.messageKey).toBe("functional.log.evolutionSaved");

    const v2 = await ok("versions.elements", { version: "0.2.0" });
    expect(v2.elements).toMatchObject([
      {
        id: "F-001",
        title: "Recevoir un rappel par SMS",
        change: "modified",
        origin: { kind: "noted", by: "Awa" },
        open: { app: "functional", path: "/feature/F-001?at=0.2.0" },
      },
    ]);
    const list = await ok("versions.list");
    expect(list.versions.map((v: Json) => [v.number, v.content.planned])).toEqual([
      ["0.1.0", 1],
      ["0.2.0", 1],
    ]);
  });

  it("refuses a direct write on F-001 once v0.1.0 is signed", async () => {
    const { call, ok } = instance();
    await signed(ok);
    const refused = await call("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 1,
      title: "Autre",
    });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.json)).toContain("functional.error.signed");
  });

  it("freezes and submits a next version that only changes a feature, its change folded at signature (KO-609)", async () => {
    const { ok } = instance();
    await ok("versions.create", { number: "0.2.0" });
    const { group } = await ok("functional.createGroup", { title: "Rappels" });
    await ok("functional.createFeature", {
      group: group.id,
      title: "Recevoir un rappel par SMS",
      criteria: ["La veille à 18 h.", "Ça marche aussi sur téléphone.", "Un message clair."],
      plannedFor: "0.1.0",
    });
    await ok("framing.freeze", { deliverable: "functional" });
    await ok("versions.submit", { note: "" });
    await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria,
    });
    await ok("functional.validateGroup", { group: group.id }, "marie");
    await ok("versions.approve", {}, "marie");
    // The change now lives in the working copy, with no planned change stored: v0.2.0 still holds it.
    expect(await db.select().from(specEvolutions).where(isNull(specEvolutions.deletedAt))).toEqual(
      [],
    );
    expect(await ok("framing.freeze", { deliverable: "functional" })).toMatchObject({
      version: "0.2.0",
      state: "frozen",
    });
    expect((await ok("framing.overview")).functional).toMatchObject({ groups: 1, features: 1 });
    expect(await ok("versions.submit", { note: "" })).toMatchObject({
      version: "0.2.0",
      state: "with_client",
    });
  });

  it("refuses the second of two edits of the same change made from the same version", async () => {
    const { call, ok } = instance();
    await signed(ok);
    await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "A",
    });
    const second = await call("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "B",
    });
    expect(second.status).toBe(409);
  });

  it("moves the changes of a deleted version to the version their elements may go to", async () => {
    const { ok } = instance();
    await signed(ok);
    await ok("versions.create", { number: "0.3.0" });
    await ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "A",
    });
    await ok("versions.delete", { version: "0.2.0", moveTo: "0.3.0" });
    const later = await ok("functional.get", { feature: "F-001", at: "0.3.0" });
    expect(later.feature).toMatchObject({ title: "A", version: 2 });
  });
});
