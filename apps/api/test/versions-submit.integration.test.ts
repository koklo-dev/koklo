import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
  specEntities,
  versionSubmissions,
} from "@koklo/db";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { Forbidden, productSpace } from "@koklo/kit";
import { KOKLO_BRAND, renderMail } from "@koklo/mail";
import { versionsMessages } from "@koklo/versions";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import type { OperationMiddleware } from "../src/operations/invoke.ts";
import { buildOrganizationArchive } from "../src/privacy/archive.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-506: the version page, submitting it to the client, reminding her, over Postgres and the screen's door. */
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
  refuseMail = false,
  middlewares: readonly OperationMiddleware[] = [],
) {
  const h = harness(db, {
    middlewares,
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
    messages: [functionalMessages, framingMessages, versionsMessages],
    ...(refuseMail ? { refuseMail: () => true } : {}),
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

/** Two groups of the Functional spec with features in them, then frozen for v0.1.0. */
async function frozen({ ok }: Api) {
  for (const title of ["Prestations", "Rappels"]) {
    const { group } = await ok("functional.createGroup", { title });
    await ok("functional.createFeature", {
      group: group.id,
      title: `${title} 1`,
      criteria: ["One.", "Two."],
    });
  }
  await ok("framing.freeze", { deliverable: "functional" });
}

const versionRow = async () => {
  const [row] = await db
    .select()
    .from(projectVersions)
    .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, 1)));
  return row!;
};

const NOTE = "Bonjour Marie, voici la première version.";

describe("versions.get (KO-506)", () => {
  it("says what keeps the version, then that it is ready, with what the client receives", async () => {
    const api = instance();
    const before = await api.ok("versions.get");
    expect(before).toMatchObject({
      version: { number: "0.1.0", state: "framing" },
      versions: [{ number: "0.1.0", state: "framing", current: true }],
      blockers: ["notFrozen"],
      receives: [],
      client: { name: "Marie Lefèvre", firstName: "Marie" },
      submission: null,
      canManage: true,
    });
    expect(before.steps.map((step: Json) => step.state)).toEqual([
      "current",
      "todo",
      "todo",
      "todo",
      "todo",
    ]);
    await frozen(api);
    const ready = await api.ok("versions.get");
    expect(ready).toMatchObject({
      blockers: [],
      toReview: 0,
      receives: [{ id: "functional", groups: 2, features: 2 }],
      framing: { frozen: 1 },
      progress: [],
      changes: [],
    });
    expect(ready.framing.frozenAt).toEqual(expect.any(String));
    expect(ready.contents[0]).toEqual({
      deliverable: "functional",
      state: "frozen",
      counts: { groups: 2, features: 2, criteria: 4 },
      measures: [],
    });
    expect(ready.contents.map((line: Json) => line.deliverable)).not.toContain("versions");
    // A Developer reads it but may not submit; the client side reads none of it.
    expect((await api.ok("versions.get", {}, "moussa")).canManage).toBe(false);
    expect((await api.call("versions.get", {}, "marie")).status).toBe(403);
  });

  it("is not served without the Versions module, while the versions list still is", async () => {
    const api = instance(["framing", "functional", "review"]);
    expect((await api.call("versions.get")).status).toBe(404);
    expect((await api.ok("versions.list")).versions).toHaveLength(1);
  });
});

describe("versions.submit (KO-506)", () => {
  it("is refused while the Functional spec is not frozen, or a proposal waits in the Review", async () => {
    const api = instance();
    const out = await api.call("versions.submit", { note: NOTE });
    expect(out.status).toBe(400);
    expect(out.json.data).toMatchObject({
      key: "versions.error.notFrozen",
      params: { version: "0.1.0" },
    });
    await frozen(api);
    // A proposal of Koklo appears after the freeze (written in git and imported, say).
    const [feature] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.kind, "functional.feature"));
    await db
      .update(specEntities)
      .set({ data: { ...(feature!.data as object), proposedBy: "koklo", toReview: true } })
      .where(eq(specEntities.id, feature!.id));
    const waiting = await api.call("versions.submit", { note: NOTE });
    expect(waiting.json.data).toMatchObject({
      key: "versions.error.toReview",
      params: { count: 1 },
    });
    expect((await api.ok("versions.get")).blockers).toEqual(["toReview"]);
    expect((await versionRow()).state).toBe("framing");
    expect(api.h.queuedMail).toEqual([]);
  });

  it("is refused when the Review's counts of a deliverable are refused to the person", async () => {
    // The Functional module refuses its counts (the person may not read it): what waits there is not known.
    const refuse: OperationMiddleware = async (invocation, next) => {
      if (invocation.entry.operation.id === "functional.reviewSummary") throw new Forbidden();
      return next();
    };
    const api = instance(undefined, false, [refuse]);
    await frozen(instance());
    const page = await api.ok("versions.get");
    expect(page).toMatchObject({ blockers: ["reviewHidden"], toReview: 0 });
    const out = await api.call("versions.submit", { note: NOTE });
    expect(out.status).toBe(400);
    expect(out.json.data).toMatchObject({ key: "versions.error.reviewHidden" });
    expect((await versionRow()).state).toBe("framing");
    expect(api.h.queuedMail).toEqual([]);
  });

  it("is refused without a client account in the project: the page offers to invite one", async () => {
    const api = instance();
    await frozen(api);
    await db.delete(coreShares);
    expect((await api.ok("versions.get")).blockers).toEqual(["noClient"]);
    const out = await api.call("versions.submit", { note: NOTE });
    expect(out.json.data).toMatchObject({ key: "versions.error.noClient" });
  });

  it("is for the Owner and the Admin: a Developer and the client cannot submit", async () => {
    const api = instance();
    await frozen(api);
    expect((await api.call("versions.submit", { note: NOTE }, "moussa")).status).toBe(403);
    expect((await api.call("versions.submit", { note: NOTE }, "marie")).status).toBe(403);
    expect((await versionRow()).state).toBe("framing");
  });

  it("hands the version to the client: one email with the note, her bell, the log and her validation stage", async () => {
    const api = instance();
    await frozen(api);
    const sent = await api.ok("versions.submit", { note: `${NOTE}\u0007` });
    expect(sent).toMatchObject({ version: "0.1.0", state: "with_client" });
    expect((await versionRow()).state).toBe("with_client");
    const [stored] = await db.select().from(versionSubmissions);
    expect(stored).toMatchObject({ submittedBy: "awa", clientId: "marie", note: NOTE });

    // One email, to Marie, with Awa's note and the link to her project.
    expect(api.h.queuedMail).toHaveLength(1);
    const [job] = api.h.queuedMail;
    expect(job).toMatchObject({
      to: { userId: "marie" },
      organizationId: "org-a",
      content: {
        template: "notice",
        subject: { key: "versions.mail.submittedSubject" },
        body: {
          key: "versions.mail.submittedBodyNote",
          params: { client: "Marie", author: "Awa Diallo", project: "Portail", note: NOTE },
        },
        action: { url: `${PUBLIC_URL}/?p=${projectId}&w=idea&f=idea` },
      },
    });
    const mail = await renderMail(job!.content, {
      email: "marie@example.com",
      preferences: { locale: "fr", timeZone: "Europe/Paris" },
      brand: KOKLO_BRAND,
      catalogs: [versionsMessages],
    });
    expect(mail.subject).toBe("Portail : la version 0.1.0 attend votre validation");
    expect(mail.text).toContain(NOTE);
    expect(mail.text).toContain("Awa Diallo vous soumet la version 0.1.0 de Portail");

    // Her bell, and the log.
    const bell = await api.ok("notifications.list", {}, "marie");
    expect(bell.items[0]).toMatchObject({
      app: "idea",
      message: { key: "versions.notice.submitted", params: { version: "0.1.0" } },
    });
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "versions.submit"));
    expect(logged).toMatchObject([{ userId: "awa", messageKey: "versions.log.submitted" }]);

    // The team's badge says "to validate"; hers too, with the version she validates; her desktop is at validation.
    const ours = await api.ok("projects.get", {}, "awa");
    expect(ours).toMatchObject({ version: "0.1.0", stage: "validation" });
    const hersProject = await api.ok("projects.get", {}, "marie");
    expect(hersProject).toMatchObject({ version: "0.1.0", stage: null });
    const desktop = await api.ok("desktop.get", {}, "marie");
    expect(desktop.projects[0]).toMatchObject({ id: projectId, stage: "validation" });

    // The page says where it stands; a second submission is refused and sends nothing.
    const page = await api.ok("versions.get");
    expect(page).toMatchObject({
      version: { state: "with_client" },
      blockers: ["submitted"],
      submission: { by: "Awa Diallo", note: NOTE, remindedAt: null, remindable: false },
      progress: [{ part: "functional", validated: 0, total: 2 }],
    });
    expect(page.steps.map((step: Json) => step.state)).toEqual([
      "done",
      "current",
      "todo",
      "todo",
      "todo",
    ]);
    const again = await api.call("versions.submit", { note: NOTE });
    expect(again.status).toBe(409);
    expect(again.json.data).toMatchObject({ key: "versions.error.submitted" });
    expect(api.h.queuedMail).toHaveLength(1);
  });

  it("keeps the submission when the mail queue is down: Marie can be reminded later", async () => {
    const api = instance(undefined, true);
    await frozen(api);
    await api.ok("versions.submit", { note: "" });
    expect((await versionRow()).state).toBe("with_client");
    expect(api.h.queuedMail).toEqual([]);
  });

  it("writes the version's new state to versions.yaml and keeps the submission in the organization's export", async () => {
    const api = instance();
    await frozen(api);
    await api.ok("versions.submit", { note: NOTE });
    const [file] = await db
      .select()
      .from(specEntities)
      .where(eq(specEntities.kind, "project-versions"));
    expect(JSON.stringify(file?.data)).toContain("with_client");
    const archive = await buildOrganizationArchive(db, installedModules, "org-a");
    expect(archive["koklo/version-submissions.json"]).toMatchObject([{ note: NOTE }]);
  });
});

describe("versions.remind (KO-506)", () => {
  it("is refused before the version is with the client, then once a day at most", async () => {
    const api = instance();
    await frozen(api);
    expect((await api.call("versions.remind")).json.data).toMatchObject({
      key: "versions.error.notWithClient",
    });
    await api.ok("versions.submit", { note: NOTE });
    // The submission's email went today.
    expect((await api.call("versions.remind")).json.data).toMatchObject({
      key: "versions.error.submittedToday",
    });
    await db
      .update(versionSubmissions)
      .set({ submittedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000) });
    expect((await api.ok("versions.get")).submission.remindable).toBe(true);
    await api.ok("versions.remind");
    expect(api.h.queuedMail).toHaveLength(2);
    expect(api.h.queuedMail[1]).toMatchObject({
      to: { userId: "marie" },
      content: { subject: { key: "versions.mail.remindSubject" } },
    });
    const twice = await api.call("versions.remind");
    expect(twice.status).toBe(409);
    expect(twice.json.data).toMatchObject({ key: "versions.error.remindedToday" });
    expect(api.h.queuedMail).toHaveLength(2);
    expect((await api.call("versions.remind", {}, "moussa")).status).toBe(403);
    const [stored] = await db.select().from(versionSubmissions);
    expect(stored).toMatchObject({ reminders: 1 });
  });
});
