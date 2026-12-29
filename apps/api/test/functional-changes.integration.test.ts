import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentConversations,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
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

/** KO-508: the client asks for a change on a group, the team answers her from Chez Marie, over Postgres and the screen's door. */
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

const ASKED = "J’aimerais que le SMS commence par le prénom de la cliente.";
const ANSWER = "Bonne idée. On l’ajoute à v0.2.0, vous pouvez valider le groupe tel qu’il est.";

describe("functional.requestChange and functional.answerChange (KO-508)", () => {
  it("records her request, tells the team once, lists it in Chez Marie, and the answer reaches her once", async () => {
    const api = instance();
    await frozen(api);
    // Before the version is with her, she cannot ask.
    const early = await api.call(
      "functional.requestChange",
      { group: "rappels", text: ASKED },
      "marie",
    );
    expect(early.status).toBe(400);
    expect(early.json.data).toMatchObject({ key: "functional.error.notWithClient" });
    await api.ok("versions.submit", { note: "" });
    expect((await api.ok("functional.clientSpec", {}, "marie")).canRequest).toBe(true);
    expect((await api.ok("functional.clientSpec", {}, "paul")).canRequest).toBe(false);

    // A Viewer and the agency may not ask in her name; an empty request is refused.
    for (const user of ["paul", "awa", "moussa"]) {
      const refused = await api.call(
        "functional.requestChange",
        { group: "rappels", text: ASKED },
        user,
      );
      expect(refused.status, user).toBe(403);
    }
    const empty = await api.call(
      "functional.requestChange",
      { group: "rappels", text: "  " },
      "marie",
    );
    expect(empty.status).toBe(400);
    expect(empty.json.data).toMatchObject({ key: "functional.error.changeEmpty" });

    const asked = await api.ok(
      "functional.requestChange",
      { group: "rappels", feature: 1, text: ASKED },
      "marie",
    );
    expect(asked).toMatchObject({
      version: "0.1.0",
      group: { id: "rappels" },
      feature: "Rappels 1",
    });
    const again = await api.call(
      "functional.requestChange",
      { group: "rappels", text: "Et ?" },
      "marie",
    );
    expect(again.status).toBe(409);
    expect(again.json.data).toMatchObject({ key: "functional.error.changeWaiting" });

    // The team: one line in each member's bell, the request in Chez Marie with the operation that answers it.
    const bell = await api.ok("notifications.list", {}, "moussa");
    expect(
      bell.items.filter((item: Json) => item.message.key === "functional.notice.changeRequested"),
    ).toEqual([
      expect.objectContaining({
        app: "versions",
        message: expect.objectContaining({
          params: expect.objectContaining({ person: "Marie Lefèvre", group: "Rappels" }),
        }),
      }),
    ]);
    const page = await api.ok("versions.get");
    expect(page.changes).toEqual([
      {
        id: asked.id,
        deliverable: "functional",
        part: "Rappels",
        item: "Rappels 1",
        text: ASKED,
        at: expect.any(String),
        author: "Marie Lefèvre",
        answer: null,
        answerWith: "functional.answerChange",
        plannedIn: null,
      },
    ]);
    const spec = await api.ok("functional.clientSpec", {}, "marie");
    expect(spec.groups[1]).toMatchObject({ id: "rappels", state: "change_requested" });

    // She may not answer herself; Awa answers once.
    expect(
      (await api.call("functional.answerChange", { id: asked.id, text: "Oui" }, "marie")).status,
    ).toBe(403);
    await api.ok("functional.answerChange", { id: asked.id, text: ANSWER }, "awa");
    const twice = await api.call(
      "functional.answerChange",
      { id: asked.id, text: "Encore" },
      "moussa",
    );
    expect(twice.status).toBe(409);
    expect(twice.json.data).toMatchObject({ key: "functional.error.changeAnswered" });
    const hers = await api.ok("notifications.list", {}, "marie");
    expect(
      hers.items.filter((item: Json) => item.message.key === "functional.notice.changeAnswered"),
    ).toEqual([
      expect.objectContaining({
        app: "idea",
        path: "/functional/rappels",
        message: expect.objectContaining({
          params: expect.objectContaining({ person: "Awa Diallo" }),
        }),
      }),
    ]);
    // Paul reads the project but asked nothing: he is not told.
    expect(
      (await api.ok("notifications.list", {}, "paul")).items.filter(
        (item: Json) => item.message.key === "functional.notice.changeAnswered",
      ),
    ).toEqual([]);

    // She reads the answer on the group, which waits for her validation; the team's line says who answered.
    const after = await api.ok("functional.clientSpec", {}, "marie");
    expect(after.groups[1]).toMatchObject({
      state: "change_requested",
      changes: [
        { text: ASKED, mine: true, item: "Rappels 1", answer: { text: ANSWER, by: "Awa Diallo" } },
      ],
    });
    expect((await api.ok("versions.get")).changes[0]).toMatchObject({
      answer: { text: ANSWER, by: "Awa Diallo" },
      answerWith: null,
    });
    await api.ok("functional.validateGroup", { group: "rappels" }, "marie");
    expect((await api.ok("functional.clientSpec", {}, "marie")).groups[1].state).toBe("validated");

    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "functional.requestChange"));
    expect(logged).toMatchObject([
      { userId: "marie", messageKey: "functional.log.changeRequested" },
    ]);
    const answered = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "functional.answerChange"));
    expect(answered).toMatchObject([
      { userId: "awa", messageKey: "functional.log.changeAnswered" },
    ]);
    const archive = await buildOrganizationArchive(db, installedModules, "org-a");
    expect(JSON.stringify(archive)).toContain(ASKED);
  });

  it("gives the client side the requests of her version only, with names and no one's id", async () => {
    const api = instance();
    await frozen(api);
    await api.ok("versions.submit", { note: "" });
    const asked = await api.ok(
      "functional.requestChange",
      { group: "prestations", text: ASKED },
      "marie",
    );
    await api.ok("functional.answerChange", { id: asked.id, text: ANSWER }, "moussa");
    const read = await api.ok("functional.changes", {}, "paul");
    expect(read).toMatchObject({
      version: "0.1.0",
      canAnswer: false,
      changes: [{ author: "Marie Lefèvre", mine: false, answer: { by: "Moussa" } }],
    });
    const said = JSON.stringify(read);
    for (const word of ['"marie"', '"moussa"', "F-0", "Carte cadeau"])
      expect(said).not.toContain(word);
    expect(await api.ok("functional.changes", { version: "0.2.0" }, "marie")).toEqual({
      version: null,
      changes: [],
      canAnswer: false,
    });
    expect((await api.ok("functional.changes", {}, "moussa")).canAnswer).toBe(true);
  });

  it("waits for a person's confirmation when an agent asks or answers", async () => {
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
        "functional.requestChange",
        { projectId, group: "rappels", text: ASKED },
        {
          actor: { kind: "agent", userId: "marie", agentId: "koklo" },
          organizationId: "org-a",
          locale: "fr",
          timeZone: "UTC",
          conversationId: conversation?.id ?? "",
        },
      ),
    ).rejects.toMatchObject({ name: "ConfirmationPending" });
    const rows = await db.execute("select 1 from functional_change_requests" as never);
    expect(rows.rows).toEqual([]);
    expect(await db.select().from(coreAgentConfirmations)).toMatchObject([
      { status: "pending", operationId: "functional.requestChange", userId: "marie" },
    ]);
  });
});
