import { type Database, projects, versionFollows } from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { versionsMessages } from "@koklo/versions";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-603: the version each person's desktop follows, over Postgres and the screen's door. */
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
  const versionOf = async (user: string) =>
    ((await ok("projects.list", {}, user)) as Array<{ id: string; version: string | null }>).find(
      (project) => project.id === projectId,
    )?.version;
  return { h, call, ok, versionOf };
}

describe("versions.follow: the version the desktop follows (KO-603)", () => {
  it("keeps Awa's choice across calls, and Moussa's desktop stays on the current version", async () => {
    const { ok, versionOf } = instance();
    await ok("versions.create", { number: "0.2.0", goal: "La fidélité" });
    expect((await ok("versions.list")).followed).toBe("0.1.0");

    expect(await ok("versions.follow", { version: "v0.2.0" })).toEqual({
      version: "0.2.0",
      current: false,
    });
    // A new instance stands for a new session: the choice is kept in Postgres.
    const later = instance();
    expect((await later.ok("versions.list")).followed).toBe("0.2.0");
    expect(await later.versionOf("awa")).toBe("0.2.0");
    // Per person: Moussa did not pick, his desktop shows the current version.
    expect((await later.ok("versions.list", {}, "moussa")).followed).toBe("0.1.0");
    expect(await versionOf("moussa")).toBe("0.1.0");
  });

  it("plans the next new feature in the followed version, and in the current one for the others", async () => {
    const { ok } = instance();
    await ok("versions.create", { number: "0.2.0" });
    await ok("versions.follow", { version: "0.2.0" });
    const { group } = await ok("functional.createGroup", { title: "Prestations" });
    const mine = await ok("functional.createFeature", { group: group.id, title: "Fidélité" });
    expect(mine.feature.plannedFor).toBe("0.2.0");
    // An explicit version still wins.
    const given = await ok("functional.createFeature", {
      group: group.id,
      title: "Réserver",
      plannedFor: "0.1.0",
    });
    expect(given.feature.plannedFor).toBe("0.1.0");
    const his = await ok(
      "functional.createFeature",
      { group: group.id, title: "Prénom dans le SMS" },
      "moussa",
    );
    expect(his.feature.plannedFor).toBe("0.1.0");
  });

  it("lists the features to frame in the followed version for À décider", async () => {
    const { ok } = instance();
    await ok("versions.create", { number: "0.2.0" });
    const { group } = await ok("functional.createGroup", { title: "Prestations" });
    await ok("functional.createFeature", { group: group.id, title: "Réserver" });
    await ok("functional.createFeature", {
      group: group.id,
      title: "Fidélité",
      plannedFor: "0.2.0",
    });
    await ok("functional.createFeature", { group: group.id, title: "SMS", plannedFor: "0.2.0" });
    expect((await ok("framing.overview", { version: "0.2.0" })).toFrame).toEqual([
      "F-002",
      "F-003",
    ]);
    expect((await ok("framing.overview", { version: "0.1.0" })).toFrame).toEqual(["F-001"]);
  });

  it("forgets the choice when the person follows the current version again, or picks null", async () => {
    const { ok } = instance();
    await ok("versions.create", { number: "0.2.0" });
    await ok("versions.follow", { version: "0.2.0" });
    expect(await db.select().from(versionFollows)).toHaveLength(1);
    expect(await ok("versions.follow", { version: "0.1.0" })).toEqual({
      version: "0.1.0",
      current: true,
    });
    expect(await db.select().from(versionFollows)).toHaveLength(0);
    await ok("versions.follow", { version: "0.2.0" });
    expect(await ok("versions.follow", { version: null })).toEqual({
      version: "0.1.0",
      current: true,
    });
    expect(await db.select().from(versionFollows)).toHaveLength(0);
  });

  it("falls back on the current version once the followed one is deleted", async () => {
    const { ok } = instance();
    await ok("versions.create", { number: "0.2.0" });
    await ok("versions.follow", { version: "0.2.0" });
    await ok("versions.delete", { version: "0.2.0", moveTo: null });
    expect((await ok("versions.list")).followed).toBe("0.1.0");
    expect(await db.select().from(versionFollows)).toHaveLength(0);
  });

  it("refuses a version the project does not have", async () => {
    const { call } = instance();
    const out = await call("versions.follow", { version: "0.9.0" });
    expect(out.status).toBe(404);
  });
});
