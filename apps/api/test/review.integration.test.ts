import type { Database } from "@koklo/db";
import {
  coreRoleGrants,
  coreShares,
  projects,
  projectVersions,
  specEntities,
  versionDeliverables,
} from "@koklo/db";
import { productSpace } from "@koklo/kit";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

interface Line {
  id: string;
  takesPart: boolean;
  dismissed: boolean;
  toReview: number;
  reviewed: number;
  total: number;
}
interface Answer {
  version: { number: string; state: string };
  deliverables: Line[];
  toReview: number;
}

/** KO-501: `review.overview` over Postgres, the counts Functional gives it, its permission, and the preview flag. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, role] of [
    ["awa", "owner"],
    ["moussa", "dev"],
    ["marie", "client"],
  ] as const) {
    await seedMember(db, { id, name: id }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name: id,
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
  // The client is on the project, so it exists for her: what refuses her is the permission, not a hidden project.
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

type Preview = "framing" | "functional" | "review";

function instance(previewModules: readonly Preview[] = ["framing", "functional", "review"]) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
  });
  return async (user: string, input: Record<string, unknown> = { projectId }) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/review/overview`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: input }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Answer };
    return { status: response.status, json: body.json as Answer };
  };
}

const currentVersion = async () => {
  const [row] = await db
    .select()
    .from(projectVersions)
    .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, 1)));
  return row!;
};

/** A feature of the Functional spec: proposed by Koklo (to review), kept by a person, or written by one. */
async function feature(key: string, how: "proposed" | "kept" | "written") {
  const version = await currentVersion();
  await db.insert(specEntities).values({
    projectId,
    kind: "functional.feature",
    key,
    path: `functional/rappels/${key}.yaml`,
    plannedVersionId: version.id,
    data: {
      id: key,
      group: "rappels",
      title: key,
      summary: "",
      description: "",
      criteria: [],
      ...(how === "written" ? {} : { proposedBy: "koklo" }),
      ...(how === "proposed" ? { toReview: true } : {}),
    },
  });
}

describe("review.overview (KO-501)", () => {
  it("gives the seven deliverables, Functional's counts from functional.reviewSummary", async () => {
    for (const key of ["F-001", "F-002", "F-003"]) await feature(key, "proposed");
    await feature("F-004", "kept");
    await feature("F-005", "written");
    const { status, json } = await instance()("moussa");
    expect(status).toBe(200);
    expect(json.version).toEqual({ number: "0.1.0", state: "framing" });
    expect(json.deliverables.map((line) => line.id)).toEqual([
      "functional",
      "data",
      "architecture",
      "technical",
      "security",
      "design",
      "quality",
    ]);
    expect(json.deliverables[0]).toMatchObject({
      takesPart: true,
      dismissed: false,
      toReview: 3,
      reviewed: 1,
      total: 4,
    });
    expect(json.deliverables[1]).toMatchObject({ takesPart: false, toReview: 0, total: 0 });
    expect(json.toReview).toBe(3);
  });

  it("says Architecture is set aside for the version", async () => {
    await db.insert(versionDeliverables).values({
      organizationId: "org-a",
      versionId: (await currentVersion()).id,
      deliverable: "architecture",
      state: "dismissed",
    });
    const { json } = await instance()("awa");
    expect(json.deliverables[2]).toMatchObject({ id: "architecture", dismissed: true });
  });

  it("leaves Functional out of the review while its module is off", async () => {
    await feature("F-001", "proposed");
    const { json } = await instance(["framing", "review"])("awa");
    expect(json.deliverables[0]).toMatchObject({ takesPart: false, toReview: 0 });
    expect(json.toReview).toBe(0);
  });

  it("is refused to the client side, who holds no review.read", async () => {
    expect((await instance()("marie")).status).toBe(403);
  });

  it("is not served while the instance does not list review", async () => {
    expect((await instance(["framing", "functional"])("awa")).status).toBe(404);
  });
});
