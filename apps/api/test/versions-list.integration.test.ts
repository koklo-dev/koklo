import { coreRoleGrants, coreShares, type Database, projects } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-601: `Toutes les versions` and "Nouvelle version", over Postgres and the screen's door. */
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

describe("versions.list: what each version holds (KO-601)", () => {
  it("gives v0.1.0 framed, v0.2.0 with its element planned, the idea for later and v0.3.0 proposed", async () => {
    const { ok } = instance();
    // The screen's dialog sends the number and the goal only.
    const made = await ok("versions.create", { number: "v0.2.0", goal: "Payer en ligne" });
    expect(made).toMatchObject({
      number: "0.2.0",
      state: "ideas",
      title: "",
      goal: "Payer en ligne",
    });
    const { group } = await ok("functional.createGroup", { title: "Prestations" });
    await ok("functional.createFeature", { group: group.id, title: "Réserver" });
    await ok("functional.createFeature", { group: group.id, title: "Payer", plannedFor: "0.2.0" });
    await ok("functional.createFeature", { group: group.id, title: "Carte cadeau" });
    await ok("functional.updateFeature", { feature: "F-003", baseVersion: 1, plannedFor: null });
    await ok("framing.freeze", { deliverable: "functional" });

    const list = await ok("versions.list");
    expect(list).toMatchObject({
      versions: [
        { number: "0.1.0", current: true, content: { planned: 1, features: 1, deliverables: 1 } },
        { number: "0.2.0", current: false, content: { planned: 1, features: 2, deliverables: 0 } },
      ],
      later: 1,
      proposed: "0.3.0",
      client: "Marie",
      canManage: true,
    });
    // A Developer reads it, without "Nouvelle version"; the client side reads none of it.
    expect((await ok("versions.list", {}, "moussa")).canManage).toBe(false);
  });

  it("proposes v0.2.0 for a project with its first version alone", async () => {
    const { ok } = instance();
    expect(await ok("versions.list")).toMatchObject({
      versions: [{ number: "0.1.0", content: { planned: 0, features: 0, deliverables: 0 } }],
      later: 0,
      proposed: "0.2.0",
    });
  });

  it("gives the same counts when the platform serves it, without the Versions module", async () => {
    const { ok } = instance(["framing", "functional"]);
    await ok("versions.create", { number: "0.2.0" });
    expect(await ok("versions.list")).toMatchObject({ later: 0, proposed: "0.3.0" });
  });
});

describe("versions.create from Nouvelle version (KO-601)", () => {
  it("refuses v0.2.0 again, and tells the team in its bell with a link to the new version's page", async () => {
    const { ok, call } = instance();
    await ok("versions.create", { number: "0.2.0" });
    const again = await call("versions.create", { number: "v0.2.0" });
    expect(again.status).toBe(409);
    expect(again.json.data.key).toBe("kit.error.versionExists");
    expect((await call("versions.create", { number: "0.2" })).status).toBe(400);
    expect((await call("versions.create", { number: "0.3.0" }, "moussa")).status).toBe(403);

    const bell = await ok("notifications.list", {}, "moussa");
    expect(bell.items[0]).toMatchObject({
      app: "versions",
      path: "/version/0.2.0",
      message: { key: "versions.notice.created", params: { version: "0.2.0" } },
    });
    // Awa opened it: she is not told about her own action.
    expect((await ok("notifications.list", {}, "awa")).items).toHaveLength(0);
  });
});
