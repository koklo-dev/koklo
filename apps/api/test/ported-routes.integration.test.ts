import type { PlatformContract } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import { coreActivity, type Database, users } from "@koklo/db";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** The operations that replaced the hand-written routes (KO-019), beyond what the API's first tests covered. */

/** A feature as the Functional app writes it (`@koklo/spec-format`). */
const feature = (titre: string) => ({
  id: "F-001",
  titre,
  statut: "brouillon",
  priorite: "must",
  tables: [],
  endpoints: [],
  ecrans: [],
  roles: [],
  regles: [],
  nfr: [],
  description: "Une description.",
  criteres: [],
});

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

const people: Record<string, Actor> = {};

async function member(id: string, role: "owner" | "dev" | "business") {
  await seedMember(db, { id, name: id }, { id: "lune", role });
  await grantLegacyRole(db, { organizationId: "lune", userId: id, role });
  people[id] = {
    id,
    name: id,
    email: `${id}@example.com`,
    image: null,
    organizationId: "lune",
    role,
  };
}

function clientOf(h: Harness, user: string): ContractRouterClient<PlatformContract> {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { "x-test-user": user },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function keyOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return operationErrorOf(error)?.key;
  }
}

describe("the operations ported from the hand-written routes (KO-019)", () => {
  /** Jo (Owner) creates a project, Moussa (developer) writes in it. */
  async function team() {
    await member("jo", "owner");
    await member("moussa", "dev");
    const h = harness(db, { as: (request) => people[request.headers.get("x-test-user") ?? ""] });
    const jo = clientOf(h, "jo");
    const project = await jo.projects.create({
      name: "Site",
      repository: { mode: "link", repoOwner: "lune", repoName: "site" },
    });
    return { h, jo, moussa: clientOf(h, "moussa"), project };
  }

  it("writes the spec with version checks", async () => {
    const { jo, moussa, project } = await team();

    const created = await moussa.functional.createEntity({
      projectId: project.id,
      kind: "feature",
      data: feature("Réserver"),
    });
    const listed = await jo.functional.listEntities({ projectId: project.id, kind: "feature" });
    expect(listed.items.map((item) => [item.key, item.sync])).toEqual([["F-001", "pending"]]);
    expect(listed.lastChangeId).toBe(created.changeId);

    const stale = moussa.functional.updateEntity({
      projectId: project.id,
      kind: "feature",
      key: "F-001",
      baseVersion: created.version - 1,
      data: feature("Autre"),
    });
    expect(await keyOf(stale)).toBe("kit.error.editedMeanwhile");
    expect(
      await keyOf(moussa.functional.createEntity({ projectId: project.id, kind: "?", data: {} })),
    ).toBe("kit.error.unknownKind");
  });

  it("gives the sync state, retries it, and logs who did what", async () => {
    const { h, moussa, project } = await team();
    await moussa.functional.createEntity({
      projectId: project.id,
      kind: "feature",
      data: feature("Réserver"),
    });
    const status = await moussa.sync.status({ projectId: project.id });
    expect(status).toMatchObject({ pending: 1, conflicts: 0, repo: { name: "site" } });
    expect(await moussa.conflicts.list({ projectId: project.id })).toEqual([]);
    expect(await moussa.sync.retry({ projectId: project.id })).toEqual({ queued: true });
    expect(h.synced).toContain(project.id);

    const log = await db.select().from(coreActivity).orderBy(asc(coreActivity.occurredAt));
    expect(log.map((entry) => [entry.operationId, entry.door, entry.userId])).toEqual([
      ["projects.create", "screen", "jo"],
      ["functional.createEntity", "screen", "moussa"],
      ["sync.retry", "screen", "moussa"],
    ]);
  });

  it("keeps the organization's settings to its Owner and Admin", async () => {
    await member("jo", "owner");
    await member("moussa", "dev");
    const h = harness(db, { as: (request) => people[request.headers.get("x-test-user") ?? ""] });
    expect(await clientOf(h, "jo").settings.getGithub()).toEqual({
      mode: "local",
      configured: false,
      installations: [],
    });
    expect(await keyOf(clientOf(h, "jo").settings.startGithubInstall())).toBe(
      "kit.error.githubNotConfigured",
    );
    expect(await keyOf(clientOf(h, "moussa").settings.listAiKeys())).toBe(
      "kit.error.permissionHeldBy",
    );
  });

  it("answers who is signed in before she has an organization", async () => {
    await seedMember(db, { id: "solo", name: "Solo" }, null);
    people.solo = {
      id: "solo",
      name: "Solo",
      email: "solo@example.com",
      image: null,
      organizationId: null,
      role: null,
    };
    const h = harness(db, { as: () => people.solo });
    expect(await clientOf(h, "solo").me.get()).toMatchObject({
      user: { id: "solo", email: "solo@example.com" },
      organizations: [],
      activeOrganizationId: null,
    });
    expect(await keyOf(clientOf(h, "solo").projects.list())).toBe("kit.error.noOrganization");
  });

  it("saves her language and time zone before she has an organization (KO-110)", async () => {
    await seedMember(db, { id: "solo", name: "Solo" }, null);
    people.solo = {
      id: "solo",
      name: "Solo",
      email: "solo@example.com",
      image: null,
      organizationId: null,
      role: null,
    };
    const h = harness(db, { as: () => people.solo });
    const saved = await clientOf(h, "solo").account.setPreferences({
      locale: "fr-FR",
      timeZone: "Africa/Lome",
      formatRegion: "TG",
    });
    expect(saved).toMatchObject({ locale: "fr-FR", timeZone: "Africa/Lome" });
    const [row] = await db.select().from(users).where(eq(users.id, "solo"));
    expect(row).toMatchObject({ locale: "fr-FR", timeZone: "Africa/Lome", formatRegion: "TG" });
    // The activity log belongs to an organization, and she has none yet.
    expect(await db.select().from(coreActivity)).toEqual([]);
    // Everything else about an organization stays closed to her.
    expect(await keyOf(clientOf(h, "solo").projects.list())).toBe("kit.error.noOrganization");
  });
});
