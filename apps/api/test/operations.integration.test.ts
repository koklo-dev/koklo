import { coreOperationSpecs } from "@koklo/contract";
import { createOperationsClient, operationErrorOf } from "@koklo/contract/client";
import {
  coreActivity,
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  type Database,
  projects,
} from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import {
  type AnyModule,
  clientSpace,
  defineModule,
  defineOperation,
  defineTable,
  KitManifestError,
  productSpace,
  text,
  z,
} from "@koklo/kit";
import { RPCLink } from "@orpc/client/fetch";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import { agentOperations } from "../src/agents/operations.ts";
import type { Actor } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import type { Invocation } from "../src/operations/invoke.ts";
import { createOperationRegistry } from "../src/operations/registry.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

/** A fixed identity per `x-test-user` header: these tests are about rights, not signing in. */
const people: Record<string, Actor> = {};
function person(id: string, organizationId: string | null): Actor {
  const actor: Actor = {
    id,
    name: id,
    email: `${id}@example.com`,
    image: null,
    organizationId,
    role: null,
  };
  people[id] = actor;
  return actor;
}
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

/** A test-only module with a table, to see what `ctx.db` lets an operation read. */
const notes = defineTable("notes_items", { title: text() });
const noteTitles = defineOperation({
  id: "notes.titles",
  summary: "Lists the titles of the notes the caller can see.",
  permission: "notes.read",
  input: z.object({ spaceId: z.uuid() }),
  output: z.array(z.string()),
  effect: "read",
  async run({ ctx }) {
    return (await ctx.db.select(notes, { orderBy: "title" })).map((note) => note.title);
  },
});
const notesModule = defineModule({
  id: "notes",
  name: "Notes",
  color: "#7c3aed",
  spaces: ["product", "client"],
  permissions: ["notes.read"],
  tables: [notes],
  // Never applied: the test creates the table itself.
  migrations: new URL("./notes-migrations/", import.meta.url),
  operations: [noteTitles],
});

const invocations: Invocation[] = [];
function app(modules: readonly AnyModule[] = [example]): Harness {
  return harness(db, {
    as: byHeader,
    modules: loadModules(modules),
    messages: [exampleMessages],
    middlewares: [
      (invocation, next) => {
        invocations.push(invocation);
        return next();
      },
    ],
  });
}

/** The screen's typed client, generated from the example module's manifest. */
function clientOf(h: Harness, user: string, language = "fr-FR") {
  return createOperationsClient<[typeof example]>(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { "x-test-user": user, "accept-language": language },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return { code: (error as { code?: string }).code, ...operationErrorOf(error) };
  }
  throw new Error("The call succeeded");
}

async function project(organizationId: string, spaceId: string, name: string) {
  const [row] = await db
    .insert(projects)
    .values({ organizationId, spaceId, name, repoOwner: organizationId, repoName: name })
    .returning();
  if (!row) throw new Error("project");
  return row;
}

/**
 * Agence Lune: Jo (Owner), Léa (Designer), Marie (Client of Salon Lumière's space, with which the site is shared).
 * Atelier Soleil, another organization, has its own project. The example module is enabled in Lune's spaces.
 */
async function organizations() {
  await seedMember(db, { id: "jo", name: "Jo" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  await seedMember(db, { id: "sol", name: "Sol" }, { id: "soleil", role: "owner" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "jo");
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  const sunny = await defaultSpaceOf(db, "soleil", productSpace, "sol");
  await grantLegacyRole(db, { organizationId: "lune", userId: "jo", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await grantLegacyRole(db, { organizationId: "soleil", userId: "sol", role: "owner" });
  await db.insert(coreRoleGrants).values({
    organizationId: "lune",
    userId: "marie",
    scope: "space",
    scopeId: salon.id,
    role: "client",
  });
  await db.insert(coreSpaceModules).values(
    [product, salon, sunny].map((space) => ({
      spaceId: space.id,
      moduleId: "example",
      organizationId: space.organizationId,
    })),
  );
  const site = await project("lune", product.id, "site-salon");
  const intranet = await project("lune", product.id, "intranet");
  const elsewhere = await project("soleil", sunny.id, "soleil-site");
  await db.insert(coreShares).values({
    organizationId: "lune",
    resourceKind: "project",
    resourceId: site.id,
    fromSpaceId: product.id,
    toSpaceId: salon.id,
  });
  for (const [id, organizationId] of [
    ["jo", "lune"],
    ["lea", "lune"],
    ["marie", "lune"],
    ["sol", "soleil"],
  ] as const) {
    person(id, organizationId);
  }
  return { product, salon, sunny, site, intranet, elsewhere };
}

describe("operations as oRPC routes (KO-003)", () => {
  it("answers example.hello with a typed response, in the caller's language", async () => {
    const { site } = await organizations();
    const h = app();
    invocations.length = 0;

    const answer = await clientOf(h, "lea").example.hello({ projectId: site.id, name: "Léa" });
    expectTypeOf(answer).toEqualTypeOf<{ projectId: string; greeting: string }>();
    expect(answer).toEqual({ projectId: site.id, greeting: "Bonjour Léa !" });
    const english = await clientOf(h, "marie", "en-GB").example.hello({
      projectId: site.id,
      name: "Marie",
    });
    expect(english.greeting).toBe("Hello Marie!");
    expect(invocations.map((call) => [call.door, call.entry.route])).toEqual([
      ["screen", "/rpc/example/hello"],
      ["screen", "/rpc/example/hello"],
    ]);
  });

  it("refuses a write to a person without its permission, and writes nothing", async () => {
    const { site } = await organizations();
    const h = app();
    const input = { projectId: site.id, name: "Marie" };

    // The refusal says whom the permission belongs to, in the caller's language (KO-004).
    expect(await failureOf(clientOf(h, "marie").example.wave(input))).toEqual({
      code: "FORBIDDEN",
      key: "kit.error.permissionHeldBy",
      params: {
        permission: "example.write",
        roles: "Propriétaire, Admin, Développeur·euse et Designer",
      },
    });
    expect(await db.select().from(coreActivity)).toEqual([]);
    expect(await db.select().from(coreEvents)).toEqual([]);

    expect(await clientOf(h, "lea").example.wave({ projectId: site.id, name: "Léa" })).toEqual({
      waved: true,
    });
    const entries = await db.select().from(coreActivity);
    expect(entries.map((entry) => [entry.userId, entry.door, entry.messageKey])).toEqual([
      ["lea", "screen", "example.log.waved"],
    ]);
    expect((await db.select().from(coreEvents)).map((event) => event.name)).toEqual([
      "example.waved",
    ]);
  });

  it("answers NOT_FOUND for a project of another organization, or of a space out of reach", async () => {
    const { elsewhere, intranet } = await organizations();
    const h = app();
    const notFound = { code: "NOT_FOUND", key: "kit.error.notFound", params: {} };

    expect(
      await failureOf(clientOf(h, "jo").example.hello({ projectId: elsewhere.id, name: "Jo" })),
    ).toEqual(notFound);
    expect(
      await failureOf(clientOf(h, "jo").example.wave({ projectId: elsewhere.id, name: "Jo" })),
    ).toEqual(notFound);
    // Marie only reaches the shared site: the intranet of the Product space does not exist for her.
    expect(
      await failureOf(clientOf(h, "marie").example.hello({ projectId: intranet.id, name: "M" })),
    ).toEqual(notFound);
    expect(await db.select().from(coreActivity)).toEqual([]);
  });

  it("refuses callers without a session or an organization, and malformed input", async () => {
    const { site, product } = await organizations();
    const h = app();
    person("newcomer", null);
    const hello = { projectId: site.id, name: "Léa" };

    expect(await failureOf(clientOf(h, "nobody").example.hello(hello))).toMatchObject({
      code: "UNAUTHORIZED",
      key: "kit.error.signedOut",
    });
    expect(await failureOf(clientOf(h, "newcomer").example.hello(hello))).toMatchObject({
      code: "FORBIDDEN",
      key: "kit.error.noOrganization",
    });
    expect(
      await failureOf(clientOf(h, "lea").example.hello({ projectId: site.id, name: "" })),
    ).toMatchObject({ code: "BAD_REQUEST", key: "kit.error.invalidInput" });

    // A module disabled in the project's space is refused, even to the Owner.
    await db.delete(coreSpaceModules).where(eq(coreSpaceModules.spaceId, product.id));
    expect(await failureOf(clientOf(h, "jo").example.hello(hello))).toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("gives operations a ctx.db scoped to the organization and the spaces the person can access", async () => {
    const { product, salon, sunny } = await organizations();
    await db.execute(sql`
      create table notes_items (
        id uuid primary key default gen_random_uuid(),
        organization_id text not null references organizations(id),
        space_id uuid not null references core_spaces(id),
        title text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`);
    await db.execute(sql`
      insert into notes_items (organization_id, space_id, title) values
        ('lune', ${product.id}, 'Product note'),
        ('lune', ${salon.id}, 'Salon note'),
        ('soleil', ${sunny.id}, 'Soleil note')`);
    await db.insert(coreSpaceModules).values(
      [product, salon, sunny].map((space) => ({
        spaceId: space.id,
        moduleId: "notes",
        organizationId: space.organizationId,
      })),
    );
    const h = app([example, notesModule]);
    const titles = (user: string, spaceId: string) =>
      h.app.request("/rpc/notes/titles", {
        method: "POST",
        headers: { "x-test-user": user, "content-type": "application/json" },
        body: JSON.stringify({ json: { spaceId } }),
      });

    const owner = await titles("jo", product.id);
    expect(owner.status).toBe(200);
    expect(await owner.json()).toMatchObject({ json: ["Product note", "Salon note"] });
    // Marie only reaches Salon Lumière's space: the Product space's note is out of her reach.
    const client = await titles("marie", salon.id);
    expect(client.status).toBe(200);
    expect(await client.json()).toMatchObject({ json: ["Salon note"] });
  });

  it("serves who is signed in as an operation, ported from the hand-written routes (KO-019)", async () => {
    await organizations();
    const response = await app().app.request("/rpc/me/get", {
      method: "POST",
      headers: { "x-test-user": "lea", "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ json: { activeOrganizationId: "lune" } });
  });
});

describe("operation registry (KO-003)", () => {
  it("names each operation's route and MCP tool", () => {
    const registry = createOperationRegistry(loadModules([example]));
    expect(registry.get("example.wave")).toMatchObject({
      ownerId: "example",
      route: "/rpc/example/wave",
      tool: "example_wave",
    });
    expect(registry.get("example.nope")).toBeUndefined();
  });

  it("refuses a module that would shadow a hand-written route or a platform operation", () => {
    const me = { ...example, id: "me", operations: [] };
    const validated = loadModules([example]);
    const clashing = {
      ...validated,
      modules: [me],
      operations: [{ ...example.operations[0], id: "me.hello" }],
    };
    // `me` is the core's since KO-019 (`me.get`, ported from the hand-written routes).
    const meGet = defineOperation({
      ...coreOperationSpecs.meGet,
      run: () => Promise.reject(new Error("not called")),
    });
    expect(() => createOperationRegistry(clashing, [meGet])).toThrow(KitManifestError);
    const agents = { ...validated, operations: [{ ...example.operations[0], id: "agents.hello" }] };
    expect(() => createOperationRegistry(agents, agentOperations)).toThrow(KitManifestError);
  });
});
