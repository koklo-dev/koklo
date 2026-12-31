import type { Database } from "@koklo/db";
import { coreRoleGrants, coreShares, projects } from "@koklo/db";
import { finDesignEntities } from "@koklo/design";
import { productSpace } from "@koklo/kit";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-701: the Design's reads over Postgres, through the spec the codecs validate, its permission and the preview flag. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["moussa", "Moussa Keita", "dev"],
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

type Preview = "framing" | "functional" | "review" | "versions" | "design";

function instance(previewModules: readonly Preview[] = ["framing", "design"]) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
  });
  return async (
    user: string,
    operation: string,
    input: Record<string, unknown> = { projectId },
  ) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: input }),
    });
    // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
    const body = (await response.json().catch(() => ({}))) as { json?: any };
    return { status: response.status, json: body.json };
  };
}

/** Board FinDesign's Design, written the way every door writes: `writeEntity` and each kind's codec. */
async function finDesign() {
  const codecs = defaultCodecs();
  const author = { id: "awa", name: "Awa Diallo", email: "awa@example.com" };
  for (const entity of finDesignEntities("marie")) {
    await writeEntity(db, codecs, {
      op: "create",
      kind: entity.kind,
      data: entity.data,
      projectId,
      author,
    });
  }
}

describe("the Design's reads (KO-701)", () => {
  it("says nothing is proposed yet on a new project", async () => {
    const call = instance();
    const { status, json } = await call("awa", "design.overview");
    expect(status).toBe(200);
    expect(json).toMatchObject({ canWrite: true, empty: true, system: null, logo: null });
  });

  it("reads board FinDesign from the spec", async () => {
    await finDesign();
    const call = instance();
    const { json } = await call("moussa", "design.overview");
    expect(json.empty).toBe(false);
    expect(json.client).toBe("Marie");
    expect(json.system.validated.name).toBe("Marie Lefèvre");
    expect(json.screens).toEqual({ total: 14, validated: 3, withClient: 1, toReview: 1 });
    expect(json.journeys.map((line: { count: number }) => line.count)).toEqual([7, 2, 5]);
    expect((await call("awa", "design.system")).json.system.colors).toHaveLength(5);
    expect((await call("awa", "design.supports")).json.supports[0].id).toBe("phone");
    const salon = await call("awa", "design.screens", { projectId, journey: "P-salon" });
    expect(salon.json.screens.map((screen: { id: string }) => screen.id)).toEqual([
      "S-09",
      "S-10",
      "S-11",
      "S-12",
      "S-13",
    ]);
    expect((await call("awa", "design.journeys")).json.journeys[0].title).toBe("Réserver");
  });

  it("keeps the client's logo, and refuses a link in its place", async () => {
    const call = instance();
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect((await call("moussa", "design.setLogo", { projectId, logo: png })).status).toBe(200);
    expect((await call("awa", "design.overview")).json.logo).toBe(png);
    const link = await call("awa", "design.setLogo", { projectId, logo: "https://x.test/l.png" });
    expect(link.status).toBe(400);
    await call("awa", "design.setLogo", { projectId, logo: null });
    expect((await call("awa", "design.overview")).json.logo).toBeNull();
  });

  it("is the agency's: the client side reads none of it", async () => {
    const call = instance();
    expect((await call("marie", "design.overview")).status).not.toBe(200);
    expect((await call("marie", "design.setLogo", { projectId, logo: null })).status).not.toBe(200);
  });

  it("serves nothing while the instance does not list design", async () => {
    const call = instance(["framing"]);
    expect((await call("awa", "design.overview")).status).toBe(404);
  });
});
