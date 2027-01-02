import { coreRoleGrants, coreShares, type Database, projects, projectVersions } from "@koklo/db";
import { productSpace } from "@koklo/kit";
import { ticketsMessages } from "@koklo/tickets";
import { versionsMessages } from "@koklo/versions";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules, loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-901: the Tickets app's overview over Postgres and the screen's door. It follows the signed version, counts its
 * sprints once its tickets exist, reads only for a Designer, and is refused to the client.
 */

let db: Database;
let pool: pg.Pool;
let projectId: string;
let spaceId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["lea", "Léa Martin", "designer"],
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
  spaceId = space.id;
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

function instance() {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: ["framing", "versions", "design", "tickets"],
    modules: loadModules(installedModules, [
      "idea",
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "team",
      "tickets",
    ]),
    messages: [versionsMessages, ticketsMessages],
  });
  return async (user: string, input: Json = {}) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/tickets/overview`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-user": user,
        origin: PUBLIC_URL,
        "accept-language": "fr-FR",
      },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
}

/** Marie signed v0.1.0 (KO-605), as far as the overview reads it. */
const sign = () =>
  db
    .update(projectVersions)
    .set({ state: "validated", validatedAt: new Date("2027-02-09T10:00:00Z") })
    .where(eq(projectVersions.projectId, projectId));

describe("tickets.overview over the screen's door (KO-901)", () => {
  it("says no version is signed, then follows v0.1.0 once Marie signed it, not broken down", async () => {
    const overview = instance();
    const before = await overview("awa");
    expect(before).toMatchObject({ status: 200, json: { version: null, brokenDown: false } });
    await sign();
    const after = await overview("awa", { versionId: "0.1.0" });
    expect(after.json).toEqual({
      version: { number: "0.1.0", state: "validated" },
      brokenDown: false,
      proposed: null,
      tickets: { total: 0, done: 0 },
      sprints: [],
      agents: { working: 0 },
      canManage: true,
    });
  });

  it("counts the sprints once the tickets exist, and opens read-only for a Designer", async () => {
    await sign();
    await db.execute(sql`
      insert into tickets_sprints (organization_id, space_id, project_id, version, number, starts_on, ends_on)
      values ('org-a', ${spaceId}, ${projectId}, '0.1.0', 1, '2027-02-10', '2027-02-17')`);
    for (const [number, state] of [
      [101, "done"],
      [102, "in_progress"],
    ] as const) {
      await db.execute(sql`
        insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state)
        values ('org-a', ${spaceId}, ${projectId}, ${number}, 'Payer l’acompte', '0.1.0', 1, '["F-016"]', ${state})`);
    }
    const overview = instance();
    const lea = await overview("lea");
    expect(lea.status).toBe(200);
    expect(lea.json).toMatchObject({
      brokenDown: true,
      tickets: { total: 2, done: 1 },
      sprints: [{ number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 2, done: 1 }],
      canManage: false,
    });
  });

  it("is refused to the client, who follows the construction in her own app", async () => {
    await sign();
    const marie = await instance()("marie");
    expect(marie.status).toBe(403);
  });
});
