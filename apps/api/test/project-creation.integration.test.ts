import {
  coreRoleGrants,
  coreShares,
  type Database,
  organizations,
  projectCreations,
  projects,
  users,
} from "@koklo/db";
import { clientSpace, productSpace } from "@koklo/kit";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Creating a project over the real API (KO-106): concurrent creations, what a person types, and what each role may read
 * on Project info. Agence Lune: Awa (Owner), Dan (Developer), Léa (Designer), Marie (Client of Salon Lumière's space).
 */

let db: Database;
let pool: pg.Pool;
let h: Harness;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  h = harness(db, { as: (request) => people[request.headers.get("x-test-user") ?? ""] });
});

afterAll(async () => {
  await pool?.end();
});

async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "dan", name: "Dan" }, { id: "lune", role: "dev" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  for (const [userId, role] of [
    ["awa", "owner"],
    ["dan", "dev"],
    ["lea", "designer"],
  ] as const) {
    await grantLegacyRole(db, { organizationId: "lune", userId, role });
  }
  await db.insert(coreRoleGrants).values({
    organizationId: "lune",
    userId: "marie",
    scope: "space",
    scopeId: salon.id,
    role: "client",
  });
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: product.id,
      name: "site-salon",
      repoOwner: "lune",
      repoName: "site-salon",
    })
    .returning();
  if (!site) throw new Error("project");
  await db.insert(coreShares).values({
    organizationId: "lune",
    resourceKind: "project",
    resourceId: site.id,
    fromSpaceId: product.id,
    toSpaceId: salon.id,
  });
  for (const id of ["awa", "dan", "lea", "marie"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role: null,
    };
  }
  return { site };
}

/** What an operation answers, loosely typed: each test reads the fields it is about. */
// biome-ignore lint/suspicious/noExplicitAny: a test reads whatever the answer holds
type Answer = any;

async function call(user: string, operation: string, input: unknown) {
  const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  return { status: response.status, body: (await response.json()) as { json: Answer } };
}

describe("concurrent creations (KO-106)", () => {
  it("gives three projects created at once, with the same name, three different repositories", async () => {
    await world();
    const answers = await Promise.all(
      [1, 2, 3].map(() => call("awa", "projects/create", { name: "Portail de réservation" })),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    const names = answers.map((answer) => answer.body.json.repoName as string).sort();
    expect(names).toEqual([
      "portail-de-reservation",
      "portail-de-reservation-2",
      "portail-de-reservation-3",
    ]);
    // One job each, and the repositories are never shared (the index is case-insensitive).
    expect(h.creations).toHaveLength(3);
    expect(new Set(h.creations).size).toBe(3);
    const rows = await db.select().from(projects);
    expect(new Set(rows.map((row) => `${row.repoOwner}/${row.repoName}`.toLowerCase())).size).toBe(
      4,
    );
  });

  it("refuses a repository twice in the database, whatever its case", async () => {
    const { site } = await world();
    await expect(
      db.insert(projects).values({
        organizationId: "lune",
        spaceId: site.spaceId,
        name: "copy",
        repoOwner: "LUNE",
        repoName: "Site-Salon",
      }),
    ).rejects.toThrow();
  });

  it("tells another organization's link no more than a repository that cannot be used", async () => {
    await world();
    await seedMember(db, { id: "zoe", name: "Zoe" }, { id: "autre", role: "owner" });
    await grantLegacyRole(db, { organizationId: "autre", userId: "zoe", role: "owner" });
    people.zoe = {
      id: "zoe",
      name: "Zoe",
      email: "zoe@example.com",
      image: null,
      organizationId: "autre",
      role: null,
    };
    const link = { mode: "link", repoOwner: "lune", repoName: "site-salon" };
    const own = await call("awa", "projects/create", { name: "Copie", repository: link });
    expect(own.body.json.data.key).toBe("kit.error.repositoryAlreadyLinked");
    const foreign = await call("zoe", "projects/create", { name: "Copie", repository: link });
    expect(foreign.body.json.data.key).toBe("kit.error.repositoryNotUsable");
    expect(JSON.stringify(foreign.body)).not.toContain("another project");
  });
});

describe("what a person types (KO-106)", () => {
  it("turns a line break in the sentence, the name or the client's name into a space", async () => {
    await world();
    const made = await call("awa", "projects/create", {
      name: "  Portail\n de   réservation ",
      description: "Un portail\r\noù les clientes\t réservent.\n\nSimple.",
      client: { name: "Marie\nLefèvre", email: "marie@salon-lumiere.fr" },
    });
    expect(made.status).toBe(200);
    expect(made.body.json).toMatchObject({
      name: "Portail de réservation",
      description: "Un portail où les clientes réservent. Simple.",
    });
    const [creation] = await db
      .select()
      .from(projectCreations)
      .where(eq(projectCreations.projectId, made.body.json.id));
    expect(creation?.clientName).toBe("Marie Lefèvre");
    // A sentence of only blanks is no sentence.
    const empty = await call("awa", "projects/create", { name: "Vide", description: " \n\t " });
    expect(empty.body.json.description).toBeNull();
  });

  it("says which field the server refused", async () => {
    await world();
    const refused = await call("awa", "projects/create", {
      name: "A",
      description: "x".repeat(501),
      client: { name: "Marie", email: "nope" },
    });
    expect(refused.status).toBe(400);
    // The paths of the fields, never what was typed in them.
    expect(refused.body.json.data).toEqual({
      key: "kit.error.invalidInput",
      params: { fields: "description,client.email" },
    });
  });
});

describe("a creation that stays stuck (KO-106)", () => {
  it("offers the retry for a creation that has not moved for minutes, and not before", async () => {
    await world();
    const made = await call("awa", "projects/create", { name: "Bloqué" });
    const projectId = made.body.json.id as string;
    expect((await call("awa", "projects/creationStatus", { projectId })).body.json.stalled).toBe(
      false,
    );
    expect((await call("awa", "projects/retryCreation", { projectId })).body.json.queued).toBe(
      false,
    );
    await db
      .update(projectCreations)
      .set({ repository: "running", updatedAt: new Date(Date.now() - 10 * 60 * 1000) })
      .where(eq(projectCreations.projectId, projectId));
    expect((await call("awa", "projects/creationStatus", { projectId })).body.json).toMatchObject({
      state: "running",
      stalled: true,
    });
    expect((await call("awa", "projects/retryCreation", { projectId })).body.json.queued).toBe(
      true,
    );
    expect(h.creations.at(-1)).toBe(projectId);
    expect((await call("awa", "projects/creationStatus", { projectId })).body.json).toMatchObject({
      steps: [{}, { id: "repository", state: "waiting" }, {}],
      stalled: false,
    });
  });
});

describe("Project info for each role, over the real API (KO-106)", () => {
  it("answers the agency, and refuses a Client what is not hers with a 403, never a hang", async () => {
    const { site } = await world();
    await db.update(users).set({ name: "" }).where(eq(users.id, "dan"));
    const projectId = site.id;

    // The agency reads the project's repository: it comes from the list of its projects. The client side is told none.
    for (const user of ["awa", "dan", "lea", "marie"]) {
      const list = await call(user, "projects/list", {});
      expect(list.status, user).toBe(200);
      const agency = user !== "marie";
      expect(list.body.json, user).toEqual([
        expect.objectContaining({
          id: projectId,
          repoOwner: agency ? "lune" : null,
          repoName: agency ? "site-salon" : null,
          branch: agency ? "main" : null,
        }),
      ]);
    }
    // The people are the agency's; a blank name is the part of the address before the @.
    for (const user of ["dan", "lea"]) {
      const people = await call(user, "projects/people", { projectId });
      expect(people.status, user).toBe(200);
      expect(people.body.json.agency.map((person: { name: string }) => person.name)).toEqual([
        "Awa",
        "dan",
        "Léa",
      ]);
    }
    expect((await call("marie", "projects/people", { projectId })).status).toBe(403);
    // The creation status stays the Owner's and the Admin's: no viewer of Project info reads it.
    for (const user of ["dan", "lea", "marie"]) {
      expect((await call(user, "projects/creationStatus", { projectId })).status, user).toBe(403);
    }
    expect((await call("awa", "projects/creationStatus", { projectId })).status).toBe(200);
  });
});

it("keeps the organization's language for the new project", async () => {
  await world();
  await db
    .update(organizations)
    .set({ defaultLocale: "fr-FR" })
    .where(eq(organizations.id, "lune"));
  const made = await call("awa", "projects/create", { name: "Langue" });
  expect(made.body.json.contentLocale).toBe("fr");
});
