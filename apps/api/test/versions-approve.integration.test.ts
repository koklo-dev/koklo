import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
  specEntities,
  specEvolutions,
  versionEntities,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { contentFingerprint, defaultCodecs, syncProject, tagVersion } from "@koklo/sync";
import { MemoryGit } from "@koklo/sync/testing";
import { versionsMessages } from "@koklo/versions";
import { and, eq, isNull } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-605: the client signs the version she validated, over Postgres and the screen's door. */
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

const OLD_C2 = "Ça marche aussi sur téléphone.";
const NEW_C2 = "Le SMS commence par le prénom de la cliente.";

/**
 * Rappels (F-001, the SMS) and Prestations for v0.1.0, v0.2.0 opened beside it with F-001's change planned there, the
 * Functional spec frozen for v0.1.0 and handed to Marie.
 */
async function handed({ ok }: Api) {
  await ok("versions.create", { number: "0.2.0" });
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h.", OLD_C2],
    plannedFor: "0.1.0",
  });
  const other = await ok("functional.createGroup", { title: "Prestations" });
  await ok("functional.createFeature", {
    group: other.group.id,
    title: "Voir les prestations",
    criteria: ["Avec la durée et le prix."],
    plannedFor: "0.1.0",
  });
  await ok("functional.updateFeature", {
    feature: "F-001",
    baseVersion: 0,
    forVersion: "0.2.0",
    criteria: [
      { id: "C1", text: "La veille à 18 h." },
      { id: "C2", text: NEW_C2 },
    ],
  });
  await ok("framing.freeze", { deliverable: "functional" });
  await ok("versions.submit", { note: "" });
}

async function validated(api: Api) {
  await handed(api);
  await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
  await api.ok("functional.validateGroup", { group: "prestations" }, "marie");
}

const versionRow = async (minor: number) =>
  (
    await db
      .select()
      .from(projectVersions)
      .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, minor)))
  )[0];

describe("versions.approve (KO-605)", () => {
  it("signs once every group is validated: validated, snapshot and fingerprint stored, the team told and the tag queued", async () => {
    const api = instance();
    await validated(api);
    expect((await api.ok("functional.clientSpec", {}, "marie")).canSign).toBe(true);
    const out = await api.ok("versions.approve", {}, "marie");
    expect(out).toMatchObject({ version: "0.1.0", state: "validated", elements: 2 });
    expect(out.fingerprint).toMatch(/^[0-9a-f]{64}$/);

    const row = await versionRow(1);
    expect(row).toMatchObject({ state: "validated", validatedBy: "marie" });
    expect(row?.fingerprint).toBe(out.fingerprint);
    expect(row?.validatedAt).toBeInstanceOf(Date);
    const copied = await db
      .select()
      .from(versionEntities)
      .where(eq(versionEntities.versionId, row?.id ?? ""));
    expect(copied.map((item) => item.key).sort()).toEqual(["F-001", "F-002"]);
    expect(contentFingerprint(copied)).toBe(out.fingerprint);

    // Awa is told in her bell; the log says who signed, when and the fingerprint.
    const bell = await api.ok("notifications.list", {}, "awa");
    expect(bell.items[0]).toMatchObject({
      app: "versions",
      message: { key: "versions.notice.signed", params: { version: "0.1.0", client: "Marie" } },
    });
    const [logged] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "versions.approve"));
    expect(logged).toMatchObject({
      userId: "marie",
      messageKey: "versions.log.signed",
      messageParams: { version: "0.1.0", fingerprint: out.fingerprint.slice(0, 12) },
    });
    expect(api.h.tags).toEqual([{ projectId, versionId: row?.id }]);

    // The team's page: signed, by whom and when, the tag pending.
    const page = await api.ok("versions.get", { version: "0.1.0" }, "moussa");
    expect(page.version.state).toBe("validated");
    expect(page.signature).toMatchObject({
      by: "Marie Lefèvre",
      fingerprint: out.fingerprint,
      tag: { name: "spec-v0.1.0", state: "pending", sha: null, reason: null },
    });
    expect(page.handTag).toBeNull();
    // Her side: signed, nothing more to sign.
    expect(await api.ok("functional.clientSpec", {}, "marie")).toMatchObject({
      state: "validated",
      canSign: false,
      canValidate: false,
      signature: { by: "Marie Lefèvre" },
    });

    // Already signed: refused, nothing changes.
    const twice = await api.call("versions.approve", { version: "0.1.0" }, "marie");
    expect(twice.status).toBe(409);
    expect(twice.json.data).toMatchObject({ key: "versions.error.alreadySigned" });
  });

  it("folds F-001's change into the working copy, v0.1.0 still reading as signed, and refuses writes into it", async () => {
    const api = instance();
    await validated(api);
    await api.ok("versions.approve", {}, "marie");

    const [working] = await db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.projectId, projectId), eq(specEntities.key, "F-001")));
    expect((working?.data as Json | undefined)?.criteria[1].text).toBe(NEW_C2);
    expect(
      await db
        .select()
        .from(specEvolutions)
        .where(and(eq(specEvolutions.projectId, projectId), isNull(specEvolutions.deletedAt))),
    ).toEqual([]);

    // v0.1.0 resolves to what Marie signed: in the agency's sheet, its list, and her own reading.
    const sheet = await api.ok("functional.get", { feature: "F-001" });
    expect(sheet.feature.criteria[1].text).toBe(OLD_C2);
    expect(sheet.changes).toEqual([{ version: "0.2.0", line: NEW_C2, revision: 0 }]);
    expect(
      (await api.ok("functional.get", { feature: "F-001", at: "0.2.0" })).feature.criteria[1].text,
    ).toBe(NEW_C2);
    const hers = await api.ok("functional.clientSpec", {}, "marie");
    const rappels = hers.groups.find((group: Json) => group.id === "rappels");
    expect(rappels.features[0].criteria).toEqual(["La veille à 18 h.", OLD_C2]);

    // Writing F-001 directly, or planning into or out of v0.1.0, is refused.
    const direct = await api.call("functional.updateFeature", {
      feature: "F-001",
      baseVersion: working?.version,
      title: "Autre",
    });
    expect(direct.status).toBe(400);
    expect(JSON.stringify(direct.json)).toContain("functional.error.signed");
    const out = await api.call("functional.updateFeature", {
      feature: "F-002",
      baseVersion: 1,
      plannedFor: "0.2.0",
    });
    expect(out.status).toBe(400);
    const into = await api.call("functional.createFeature", {
      group: "rappels",
      title: "Encore",
      plannedFor: "0.1.0",
    });
    expect(into.status).toBe(400);

    // A next change for v0.2.0 starts from what the working copy holds now.
    await api.ok("functional.updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "Recevoir un rappel par SMS avec le prénom",
    });
    const next = await api.ok("functional.get", { feature: "F-001", at: "0.2.0" });
    expect(next.feature).toMatchObject({ title: "Recevoir un rappel par SMS avec le prénom" });
    expect(next.feature.criteria[1].text).toBe(NEW_C2);
  });

  it("refuses to sign v0.2.0 while v0.1.0 is not signed", async () => {
    const api = instance();
    await api.ok("versions.create", { number: "0.2.0" });
    const { group } = await api.ok("functional.createGroup", { title: "Fidélité" });
    await api.ok("functional.createFeature", {
      group: group.id,
      title: "Une carte de fidélité",
      criteria: ["Un tampon par visite."],
      plannedFor: "0.2.0",
    });
    await api.ok("framing.freeze", { deliverable: "functional", version: "0.2.0" });
    await api.ok("versions.submit", { version: "0.2.0", note: "" });
    await api.ok("functional.validateGroup", { group: "fidelite" }, "marie");
    const refused = await api.call("versions.approve", { version: "0.2.0" }, "marie");
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({
      key: "versions.error.lowerUnsigned",
      params: { version: "0.2.0", lower: "0.1.0" },
    });
    expect((await versionRow(2))?.state).toBe("with_client");
  });

  it("refuses while a group is still to validate, and before the version is handed to her", async () => {
    const api = instance();
    const early = await api.call("versions.approve", {}, "marie");
    expect(early.status).toBe(400);
    expect(early.json.data).toMatchObject({ key: "versions.error.notToSign" });
    await handed(api);
    await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
    expect((await api.ok("functional.clientSpec", {}, "marie")).canSign).toBe(false);
    const refused = await api.call("versions.approve", {}, "marie");
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({ key: "versions.error.notAllValidated" });
    expect(await db.select().from(versionEntities)).toEqual([]);
  });

  it("refuses the team, and a Viewer of the client", async () => {
    const api = instance();
    await validated(api);
    for (const user of ["awa", "moussa", "paul"]) {
      expect((await api.call("versions.approve", {}, user)).status, user).toBe(403);
    }
    expect((await versionRow(1))?.state).toBe("with_client");
  });
});

describe("the tag of the signed version (KO-606)", () => {
  it("after the sync and the tag job, the page says Koklo set spec-v0.1.0 on the commit that holds content.yaml", async () => {
    const api = instance();
    await validated(api);
    const out = await api.ok("versions.approve", {}, "marie");
    const [job] = api.h.tags;
    if (!job) throw new Error("no tag job");
    const codecs = defaultCodecs();
    const git = new MemoryGit();
    // A fake GitHub: the sync commits the signature (and stops there), then the job tags that commit.
    expect(await tagVersion({ db, codecs, git }, job)).toEqual({ kind: "waiting" });
    expect(
      await syncProject({ db, codecs, git, versioned: true, functional: true }, projectId),
    ).toMatchObject({ kind: "committed", more: true });
    const outcome = await tagVersion({ db, codecs, git }, job);
    expect(outcome).toMatchObject({ kind: "set", tag: "spec-v0.1.0" });
    const sha = git.tagged.get("spec-v0.1.0")?.sha;
    expect(git.files(sha).get("versions/v0.1.0/content.yaml")).toContain(
      `fingerprint: ${out.fingerprint}`,
    );
    expect(git.releases.get("spec-v0.1.0")?.body).toContain("Signed by Marie Lefèvre on ");

    const page = await api.ok("versions.get", { version: "0.1.0" }, "moussa");
    expect(page.signature?.tag).toEqual({ name: "spec-v0.1.0", state: "set", sha, reason: null });
  });

  it("GitHub down: the page says the tag is pending, then failed once the job has no try left", async () => {
    const api = instance();
    await validated(api);
    await api.ok("versions.approve", {}, "marie");
    const row = await versionRow(1);
    await db
      .update(projectVersions)
      .set({ tagError: "unreachable" })
      .where(eq(projectVersions.id, row?.id ?? ""));
    const pending = await api.ok("versions.get", { version: "0.1.0" }, "moussa");
    expect(pending.signature?.tag).toMatchObject({ state: "pending", reason: "unreachable" });
    await db
      .update(projectVersions)
      .set({ tagState: "failed", handTagSha: "c".repeat(40), tagError: "taken" })
      .where(eq(projectVersions.id, row?.id ?? ""));
    const failed = await api.ok("versions.get", { version: "0.1.0" }, "moussa");
    expect(failed.signature?.tag).toMatchObject({ state: "failed", reason: "taken", sha: null });
    expect(failed.handTag).toEqual({ name: "spec-v0.1.0", sha: "c".repeat(40) });
  });
});

describe("what changes in the next version, validated by Marie (KO-608)", () => {
  it("lists v0.2.0's changes once v0.1.0 is signed, keeps what did not change validated, and lets her sign v0.2.0", async () => {
    const api = instance();
    await validated(api);
    await api.ok("versions.approve", {}, "marie");
    const { group } = await api.ok("functional.createGroup", { title: "Fidélité" });
    await api.ok("functional.createFeature", {
      group: group.id,
      title: "Une carte de fidélité",
      summary: "Au bout de 10 rendez-vous, une prestation offerte.",
      criteria: ["Un tampon par visite."],
      plannedFor: "0.2.0",
    });
    await api.ok("framing.freeze", { deliverable: "functional", version: "0.2.0" });
    await api.ok("versions.submit", { version: "0.2.0", note: "" });
    const spec = await api.ok("functional.clientSpec", {}, "marie");
    expect(spec.version).toBe("0.2.0");
    expect(spec.whatChanges).toMatchObject({ live: false, total: 2, validated: 0 });
    expect(spec.whatChanges.changes).toMatchObject([
      {
        kind: "new",
        group: { id: "fidelite" },
        title: "Une carte de fidélité",
        where: "new_group",
      },
      { kind: "modified", group: { id: "rappels" }, text: NEW_C2, instead: OLD_C2 },
    ]);
    const states = Object.fromEntries(
      spec.groups.map((item: Json) => [item.id, item.state] as const),
    );
    expect(states).toEqual({
      rappels: "to_validate",
      prestations: "validated",
      fidelite: "to_validate",
    });
    expect(JSON.stringify(spec)).not.toMatch(/F-\d{3}/);
    // The team cannot validate for her.
    const [first] = spec.whatChanges.changes;
    const refused = await api.call("functional.validateChange", {
      group: first.group.id,
      feature: first.feature,
      fingerprint: first.fingerprint,
    });
    expect(refused.status).toBe(403);
    for (const card of spec.whatChanges.changes) {
      await api.ok(
        "functional.validateChange",
        { group: card.group.id, feature: card.feature, fingerprint: card.fingerprint },
        "marie",
      );
    }
    const after = await api.ok("functional.clientSpec", {}, "marie");
    expect(after.whatChanges).toMatchObject({ total: 2, validated: 2 });
    expect(after.canSign).toBe(true);
    expect(await api.ok("functional.clientChanges", {}, "marie")).toMatchObject({
      version: "0.2.0",
      canValidate: true,
      whatChanges: { total: 2, validated: 2 },
    });
    expect(await api.ok("versions.approve", { version: "0.2.0" }, "marie")).toMatchObject({
      version: "0.2.0",
      state: "validated",
    });
  });
});
