import { coreRoleGrants, coreShares, type Database, projects } from "@koklo/db";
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

/** KO-607: the changes of a version, element by element, and her requests planned in a version, over Postgres. */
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
  const grants = await db.select().from(coreRoleGrants);
  for (const toSpaceId of new Set(
    grants.filter((grant) => ["marie", "paul"].includes(grant.userId)).map((g) => g.scopeId),
  )) {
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

const OLD_C2 = "Le SMS rappelle l’heure et le nom du salon.";
const NEW_C2 = "Le SMS commence par le prénom de la cliente, puis l’heure et le nom du salon.";
const ASKED = "J’aimerais que le SMS commence par le prénom de la cliente.";

/**
 * Rappels (F-001, the SMS, three criteria) and Prestations (F-002) for v0.1.0, v0.2.0 opened beside it with F-003 new
 * in Fidélité, the Functional spec frozen for v0.1.0 and handed to Marie.
 */
async function handed({ ok }: Api) {
  await ok("versions.create", { number: "0.2.0" });
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS la veille",
    criteria: [
      "Le SMS part la veille à 18 h.",
      OLD_C2,
      "Un lien permet d’annuler jusqu’à 2 h avant.",
    ],
    plannedFor: "0.1.0",
  });
  const other = await ok("functional.createGroup", { title: "Prestations" });
  await ok("functional.createFeature", {
    group: other.group.id,
    title: "Voir les prestations",
    criteria: ["Avec la durée et le prix."],
    plannedFor: "0.1.0",
  });
  const loyalty = await ok("functional.createGroup", { title: "Fidélité" });
  await ok("functional.createFeature", {
    group: loyalty.group.id,
    title: "Gagner des points de fidélité",
    criteria: ["Un.", "Deux.", "Trois."],
    plannedFor: "0.2.0",
  });
  await ok("framing.freeze", { deliverable: "functional" });
  await ok("versions.submit", { note: "" });
}

/** F-001's C2 rewritten for v0.2.0. */
async function rewriteC2({ ok }: Api) {
  const read = await ok("functional.get", { feature: "F-001", at: "0.2.0" });
  await ok("functional.updateFeature", {
    feature: "F-001",
    baseVersion: read.feature.version,
    forVersion: "0.2.0",
    criteria: [
      { id: "C1", text: "Le SMS part la veille à 18 h." },
      { id: "C2", text: NEW_C2 },
      { id: "C3", text: "Un lien permet d’annuler jusqu’à 2 h avant." },
    ],
  });
}

describe("versions.diff (KO-607)", () => {
  it("lists F-003 new and F-001's C2 changed in v0.2.0: 2 changes, 1 new, 1 modified", async () => {
    const api = instance();
    await handed(api);
    await rewriteC2(api);
    const diff = await api.ok("versions.diff", { to: "v0.2.0" });
    expect(diff.from).toEqual({ number: "0.1.0", state: "with_client" });
    expect(diff.to).toEqual({ number: "0.2.0", state: "ideas" });
    expect(diff.counts).toEqual({ new: 1, modified: 1, retired: 0, deliverables: 1 });
    expect(
      diff.changes.map((change: Json) => [
        change.deliverable,
        change.part.title,
        change.id,
        change.change,
      ]),
    ).toEqual([
      ["functional", "Rappels", "F-001", "modified"],
      ["functional", "Fidélité", "F-003", "new"],
    ]);
    const sms = diff.changes[0];
    expect(sms.what).toEqual({ unit: "criterion", changed: 1, of: 3, fields: [] });
    expect(sms.before[1]).toEqual({ id: "C2", text: OLD_C2, mark: "removed" });
    expect(sms.after[1]).toEqual({ id: "C2", text: NEW_C2, mark: "added" });
    expect(sms.requested).toBeNull();
    // Any two versions: from v0.2.0 back to v0.1.0, F-003 is retired.
    const back = await api.ok("versions.diff", { from: "0.2.0", to: "0.1.0" });
    expect(back.counts).toEqual({ new: 0, modified: 1, retired: 1, deliverables: 1 });
  });

  it("is refused for the first version, and served on every door with versions.read", async () => {
    const api = instance();
    await handed(api);
    const first = await api.call("versions.diff", { to: "0.1.0" });
    expect(first.status).toBe(400);
    expect(first.json.data).toMatchObject({ key: "versions.error.noLower" });
    // Moussa reads it; Marie does not hold versions.read on the agency's spec.
    expect((await api.call("versions.diff", { to: "0.2.0" }, "moussa")).status).toBe(200);
    expect((await api.call("versions.diff", { to: "0.2.0" }, "marie")).status).toBe(403);
  });
});

describe("answering her request with Mettre dans v0.2.0 (KO-607)", () => {
  it("plans F-001's change in v0.2.0, which lists it as asked by Marie, and still reads it once v0.1.0 is signed", async () => {
    const api = instance();
    await handed(api);
    const asked = await api.ok(
      "functional.requestChange",
      { group: "rappels", feature: 1, text: ASKED },
      "marie",
    );
    const answered = await api.ok("functional.answerChange", {
      id: asked.id,
      text: "On l’ajoute à la version suivante pour ne pas retarder la mise en ligne.",
      planIn: { version: "0.2.0" },
    });
    expect(answered.planned).toEqual({
      version: "0.2.0",
      feature: "F-001",
      title: "Recevoir un rappel par SMS la veille",
      change: "modified",
    });
    const elements = await api.ok("versions.elements", { version: "0.2.0" });
    expect(elements.elements.find((element: Json) => element.id === "F-001")).toMatchObject({
      change: "modified",
      origin: { kind: "requested", by: "Marie", at: asked.at },
    });
    // Chez Marie says where it went.
    expect((await api.ok("versions.get")).changes[0]).toMatchObject({
      plannedIn: "0.2.0",
      answerWith: null,
    });
    // The team writes what she asked for: the diff says it, asked by her.
    await rewriteC2(api);
    const diff = await api.ok("versions.diff", { to: "0.2.0" });
    expect(diff.changes[0]).toMatchObject({
      id: "F-001",
      change: "modified",
      requested: { by: "Marie Lefèvre", at: asked.at },
    });
    // She validates her groups and signs v0.1.0: it reads from its snapshot, the change stays the same.
    await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
    await api.ok("functional.validateGroup", { group: "prestations" }, "marie");
    await api.ok("versions.approve", {}, "marie");
    const signed = await api.ok("versions.diff", { to: "0.2.0" });
    expect(signed.from).toEqual({ number: "0.1.0", state: "validated" });
    expect(signed.counts).toEqual({ new: 1, modified: 1, retired: 0, deliverables: 1 });
    expect(signed.changes[0].before[1]).toEqual({ id: "C2", text: OLD_C2, mark: "removed" });
    expect(signed.changes[0].after[1]).toEqual({ id: "C2", text: NEW_C2, mark: "added" });
  });

  it("refuses a version not above hers, and plans nothing when the answer fails", async () => {
    const api = instance();
    await handed(api);
    const asked = await api.ok(
      "functional.requestChange",
      { group: "rappels", feature: 1, text: ASKED },
      "marie",
    );
    const below = await api.call("functional.answerChange", {
      id: asked.id,
      text: "Oui.",
      planIn: { version: "0.1.0" },
    });
    expect(below.status).toBe(400);
    expect(below.json.data).toMatchObject({ key: "functional.error.planBelow" });
    const elements = await api.ok("versions.elements", { version: "0.2.0" });
    expect(elements.elements.map((element: Json) => element.id)).toEqual(["F-003"]);
    expect((await api.ok("versions.get")).changes[0]).toMatchObject({
      answer: null,
      plannedIn: null,
    });
  });
});
