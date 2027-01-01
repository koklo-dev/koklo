import type { PlatformContract, Role } from "@koklo/contract";
import {
  coreActivity,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  members,
  projects,
  users,
} from "@koklo/db";
import { eventCatalogOf } from "@koklo/events";
import {
  clientSpace,
  createFormatter,
  createTranslator,
  defineModule,
  defineOperation,
  type Actor as KitActor,
  kitMessages,
  type OperationContext,
  productSpace,
  z,
} from "@koklo/kit";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { and, asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type AccessResource, callOperation, createAccess } from "../src/access.ts";
import type { Actor } from "../src/deps.ts";
import { accessPolicyOf } from "../src/modules.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import {
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  inviteAs,
  PUBLIC_URL,
  seedMember,
} from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

/** Modules standing in for those of later sprints: what matters here is the permissions they declare. */
const writes: string[] = [];
const idea = defineModule({
  id: "idea",
  name: "Idea",
  color: "#f59e0b",
  spaces: ["product", "client"],
  permissions: ["idea.read", "idea.write", "idea.comment"],
  clientOnly: ["idea.comment"],
  operations: [
    defineOperation({
      id: "idea.updatePage",
      summary: "Updates a page of the idea.",
      permission: "idea.write",
      input: z.object({ text: z.string() }),
      output: z.object({ ok: z.boolean() }),
      effect: "write",
      run: async ({ input }) => {
        writes.push(input.text);
        return { ok: true };
      },
      log: () => ({ key: "idea.log.pageUpdated" }),
    }),
  ],
});
const tickets = defineModule({
  id: "tickets",
  name: "Tickets",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: ["tickets.read", "tickets.write", "tickets.move"],
  operations: [],
});
const policy = accessPolicyOf([idea, tickets]);

const person = (userId: string): KitActor => ({ kind: "person", userId });

/** Agence Lune: Jo (Owner), Léa (Designer) and Salon Lumière's Client space, with Marie (Client) and Paul (Viewer). */
async function agency() {
  await seedMember(db, { id: "jo", name: "Jo" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  await seedMember(db, { id: "paul", name: "Paul" }, { id: "lune", role: "business" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "jo");
  const salon = await createSpace(db, {
    organizationId: "lune",
    template: clientSpace,
    name: "Salon Lumière",
  });
  await grantLegacyRole(db, { organizationId: "lune", userId: "jo", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db.insert(coreRoleGrants).values([
    { organizationId: "lune", userId: "marie", scope: "space", scopeId: salon.id, role: "client" },
    { organizationId: "lune", userId: "paul", scope: "space", scopeId: salon.id, role: "viewer" },
  ]);
  const project = async (name: string) => {
    const [row] = await db
      .insert(projects)
      .values({
        organizationId: "lune",
        spaceId: product.id,
        name,
        repoOwner: "lune",
        repoName: name,
      })
      .returning();
    if (!row) throw new Error("project");
    return row;
  };
  const site = await project("site-salon");
  const intranet = await project("intranet");
  await db.insert(coreShares).values({
    organizationId: "lune",
    resourceKind: "project",
    resourceId: site.id,
    fromSpaceId: product.id,
    toSpaceId: salon.id,
  });
  return { product, salon, site, intranet };
}

function context(actor: KitActor, projectId: string): OperationContext {
  const fail = () => Promise.reject(new Error("not wired"));
  const noop = () => undefined;
  const db: OperationContext["db"] = {
    select: fail,
    get: fail,
    insert: fail,
    update: fail,
    delete: fail,
    transaction: (work) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  };
  return {
    actor,
    can: () => Promise.resolve(true),
    organizationId: "lune",
    spaceId: null,
    projectId,
    locale: "fr-FR",
    timeZone: "Africa/Lome",
    t: createTranslator([kitMessages]).forLocale("fr-FR"),
    format: createFormatter("fr-FR", "Africa/Lome"),
    db,
    call: fail,
    emit: () => Promise.resolve(),
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: fail, get: fail, delete: fail, signedUrl: fail },
    vault: { read: fail, write: fail, delete: fail },
    spec: {
      list: fail,
      keys: fail,
      versions: fail,
      evolutions: fail,
      snapshot: fail,
      file: fail,
      lock: fail,
      write: fail,
    },
    mail: { send: fail },
    people: { names: fail, organizationName: fail, notify: fail },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}

describe("can (KO-006)", () => {
  it("refuses a write operation to a Viewer of Salon Lumière's Client space, and runs nothing", async () => {
    const { site } = await agency();
    const access = createAccess(db, policy);
    const resource: AccessResource = { type: "project", id: site.id };
    const [operation] = idea.operations;
    if (!operation) throw new Error("operation");
    writes.length = 0;

    const runtime = { db, catalog: eventCatalogOf([idea]) };
    const call = (actor: KitActor, text: string) =>
      callOperation(
        access,
        runtime,
        { operation, input: { text }, door: "screen", contextFor: () => context(actor, site.id) },
        resource,
      );
    expect(await errorCode(call(person("paul"), "x"))).toBe("FORBIDDEN");
    expect(writes).toEqual([]);
    expect(await access.can(person("paul"), "idea.read", resource)).toBe(true);
    expect(await access.can(person("paul"), "idea.comment", resource)).toBe(false);
    expect(await access.can(person("marie"), "idea.comment", resource)).toBe(true);
    expect(await access.can(person("marie"), "idea.write", resource)).toBe(false);

    expect(await call(person("lea"), "hello")).toEqual({ ok: true });
    expect(writes).toEqual(["hello"]);
    // The write left its log entry (KO-007); the refused one left none.
    expect(
      (await db.select().from(coreActivity)).map((entry) => [entry.userId, entry.messageKey]),
    ).toEqual([["lea", "idea.log.pageUpdated"]]);
  });

  it("shows Marie only the project shared with her space, and nothing else of the Product space", async () => {
    const { product, salon, site, intranet } = await agency();
    const access = createAccess(db, policy);
    const marie = person("marie");

    expect(await access.visibleProjectIds(marie, "lune")).toEqual(new Set([site.id]));
    expect(await access.can(marie, "project.read", { type: "project", id: intranet.id })).toBe(
      false,
    );
    expect(await access.can(marie, "idea.read", { type: "project", id: intranet.id })).toBe(false);
    expect(await access.can(marie, "space.read", { type: "space", id: product.id })).toBe(false);
    expect(await access.accessibleSpaceIds(marie, "lune")).toEqual(new Set([salon.id]));
    // Tickets are a Product module, not enabled in a Client space: Marie cannot read them, even shared.
    expect(await access.can(marie, "tickets.read", { type: "project", id: site.id })).toBe(false);

    expect(await access.visibleProjectIds(person("lea"), "lune")).toEqual(
      new Set([site.id, intranet.id]),
    );
    expect(await access.accessibleSpaceIds(person("jo"), "lune")).toEqual(
      new Set([product.id, salon.id]),
    );
  });

  it("refuses a module disabled in a space, even to the Owner", async () => {
    const { product, site } = await agency();
    const access = createAccess(db, policy);
    const project: AccessResource = { type: "project", id: site.id };
    const jo = person("jo");
    expect(await access.can(jo, "tickets.move", project)).toBe(true);
    expect(await access.can({ kind: "system" }, "tickets.move", project)).toBe(true);

    await db
      .delete(coreSpaceModules)
      .where(
        and(eq(coreSpaceModules.spaceId, product.id), eq(coreSpaceModules.moduleId, "tickets")),
      );

    expect(await access.can(jo, "tickets.move", project)).toBe(false);
    expect(await access.can(jo, "tickets.read", { type: "space", id: product.id })).toBe(false);
    expect(await access.can({ kind: "system" }, "tickets.move", project)).toBe(false);
    expect(await access.can(jo, "idea.write", project)).toBe(true);
    expect(await access.can(jo, "project.manage", project)).toBe(true);
  });

  it("gives the organization's roles on the organization only to Owner and Admin", async () => {
    await agency();
    const access = createAccess(db, policy);
    const lune: AccessResource = { type: "organization", id: "lune" };
    expect(await access.can(person("jo"), "organization.delete", lune)).toBe(true);
    expect(await access.can(person("lea"), "organization.manage", lune)).toBe(false);
    expect(await access.can(person("lea"), "project.manage", lune)).toBe(false);
    expect(await access.can(person("stranger"), "project.read", lune)).toBe(false);
  });

  it("lists who holds a permission on a project from the grants, agrees with can, and leaves out people who left (KO-307)", async () => {
    const { site, intranet } = await agency();
    const access = createAccess(db, policy);
    const project: AccessResource = { type: "project", id: site.id };
    const everyone = ["jo", "lea", "marie", "paul"];
    for (const permission of ["idea.write", "idea.read", "idea.comment", "project.read"]) {
      const expected: string[] = [];
      for (const id of everyone) {
        if (await access.can(person(id), permission, project)) expected.push(id);
      }
      expect([...(await access.holding(permission, project))].sort()).toEqual(expected.sort());
    }
    expect([...(await access.holding("idea.write", project))].sort()).toEqual(["jo", "lea"]);
    expect(await access.holding("idea.comment", project)).toEqual(["marie"]);
    // Among some people only, and not the ones who cannot.
    expect(await access.holding("idea.read", project, ["marie", "lea", "nobody"])).toEqual(
      expect.arrayContaining(["marie", "lea"]),
    );
    expect(await access.holding("idea.read", project, ["nobody"])).toEqual([]);
    // Another project of the agency is not shared with her.
    expect(await access.holding("idea.read", { type: "project", id: intranet.id })).not.toContain(
      "marie",
    );
    expect(await access.holding("idea.read", { type: "project", id: "nope" })).toEqual([]);
    await db.execute("delete from members where user_id = 'lea'");
    expect(await access.holding("idea.write", project)).toEqual(["jo"]);
  });

  it("follows the person behind an agent, refuses unknown resources and people who left", async () => {
    const { site } = await agency();
    const access = createAccess(db, policy);
    const project: AccessResource = { type: "project", id: site.id };
    const agent: KitActor = { kind: "agent", userId: "lea", agentId: "claude" };
    expect(await access.can(agent, "idea.write", project)).toBe(true);
    expect(await access.can(person("lea"), "idea.write", { type: "project", id: "nope" })).toBe(
      false,
    );
    expect(
      await access.can(person("lea"), "idea.write", {
        type: "space",
        id: "00000000-0000-4000-8000-000000000000",
      }),
    ).toBe(false);
    await expect(access.authorize(person("lea"), "idea.write", project)).resolves.toBeUndefined();

    await db.execute("delete from members where user_id = 'lea'");
    expect(await access.can(person("lea"), "idea.read", project)).toBe(false);
  });
});

type Client = ContractRouterClient<PlatformContract>;

function clientOf(h: Harness, headers: Record<string, string>): Client {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers,
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function post(h: Harness, path: string, body: unknown, cookie = "") {
  return h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie },
      body: JSON.stringify(body),
    }),
  );
}

async function signIn(h: Harness, email: string): Promise<string> {
  await post(h, "/sign-in/magic-link", { email, callbackURL: "/" });
  const link = h.mail.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
  const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
  return verified.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
}

async function grantsOf(userId: string) {
  return db
    .select({
      scope: coreRoleGrants.scope,
      scopeId: coreRoleGrants.scopeId,
      role: coreRoleGrants.role,
    })
    .from(coreRoleGrants)
    .where(eq(coreRoleGrants.userId, userId))
    .orderBy(asc(coreRoleGrants.role));
}

describe("organization life (KO-006)", () => {
  it("creates the Product space with the organization, led by its creator", async () => {
    const h = harness(db);
    const jo = await signIn(h, "jo@example.com");
    const created = await createOrganizationAs(h, jo, { name: "Agence Lune", slug: "lune" });
    const organization = (await created.json()) as { id: string };
    const spaces = await db.select().from(coreSpaces);
    expect(spaces).toEqual([
      expect.objectContaining({ organizationId: organization.id, template: "product", name: null }),
    ]);
    const [space] = spaces;
    const [user] = await db
      .execute<{ id: string }>("select id from users where email = 'jo@example.com'")
      .then((r) => r.rows);
    expect(space?.leadId).toBe(user?.id);
    const modules = await db
      .select({ id: coreSpaceModules.moduleId })
      .from(coreSpaceModules)
      .where(eq(coreSpaceModules.spaceId, space?.id ?? ""));
    expect(modules.map((row) => row.id).sort()).toEqual([...productSpace.defaultModules].sort());
    expect(await grantsOf(user?.id ?? "")).toEqual([
      { scope: "organization", scopeId: organization.id, role: "owner" },
    ]);

    // A project created by the Owner lands in the Product space.
    const people: Record<string, Actor> = {
      jo: {
        id: user?.id ?? "",
        name: "Jo",
        email: "jo@example.com",
        image: null,
        organizationId: organization.id,
        role: "owner",
      },
    };
    const api = harness(db, { as: () => people.jo });
    const project = await clientOf(api, {}).projects.create({
      name: "Site",
      repository: { mode: "link", repoOwner: "lune", repoName: "site" },
    });
    const [row] = await db.select().from(projects).where(eq(projects.id, project.id));
    expect(row?.spaceId).toBe(space?.id);
  });

  it("keeps grants in step with invitations and closes the plugin's own role and removal routes", async () => {
    const h = harness(db);
    const jo = await signIn(h, "jo@example.com");
    const organization = (await (
      await createOrganizationAs(h, jo, { name: "Agence Lune", slug: "lune" })
    ).json()) as { id: string };
    const [product] = await db.select().from(coreSpaces);

    await inviteAs(h, jo, [{ email: "lea@example.com", role: "dev" }]);
    const invitationId = h.mail.at(-1)?.text.match(/invitation\/([\w-]+)/)?.[1];
    const lea = await signIn(h, "lea@example.com");
    // The plugin's own acceptance is closed too (KO-303): `team.acceptInvitation` gives the role and the grant.
    expect((await post(h, "/organization/accept-invitation", { invitationId }, lea)).status).toBe(
      404,
    );
    await clientOf(h, { cookie: lea, origin: PUBLIC_URL }).team.acceptInvitation({
      invitationId: invitationId ?? "",
    });
    const [leaRow] = await db.select().from(users).where(eq(users.email, "lea@example.com"));
    const [memberRow] = await db
      .select()
      .from(members)
      .where(eq(members.userId, leaRow?.id ?? ""));
    const member = { id: memberRow?.id ?? "", userId: leaRow?.id ?? "" };
    expect(await grantsOf(member.userId)).toEqual([
      { scope: "space", scopeId: product?.id, role: "developer" },
    ]);

    // Better Auth's own routes to change a role, remove a member or leave are closed: `team.changeRole` and
    // `team.removeMember` do it, with the Owner rules and the scoped grants (KO-301); inviting is `team.invite` (KO-302).
    for (const [path, body] of [
      ["/organization/update-member-role", { memberId: member.id, role: "business" }],
      ["/organization/remove-member", { memberIdOrEmail: member.id }],
      ["/organization/leave", { organizationId: organization.id }],
      ["/organization/invite-member", { email: "karim@example.com", role: "owner" }],
      ["/organization/cancel-invitation", { invitationId: "anything" }],
    ] as const) {
      const response = await post(h, path, body, path.endsWith("leave") ? lea : jo);
      expect(response.status, path).toBe(404);
    }
    for (const path of ["/organization/list-invitations", "/organization/get-full-organization"]) {
      const response = await h.app.fetch(
        new Request(`${PUBLIC_URL}/api/auth${path}?organizationId=${organization.id}`, {
          headers: { cookie: lea },
        }),
      );
      expect(response.status, path).toBe(404);
    }
    expect(await grantsOf(member.userId)).toEqual([
      { scope: "space", scopeId: product?.id, role: "developer" },
    ]);
  });

  it("closes the plugin's reads that list the organization's people, for a client too (KO-304 review)", async () => {
    const h = harness(db);
    const jo = await signIn(h, "jo@example.com");
    const organization = (await (
      await createOrganizationAs(h, jo, { name: "Agence Lune", slug: "lune" })
    ).json()) as { id: string };
    const owner = clientOf(h, { cookie: jo, origin: PUBLIC_URL });
    const project = await owner.projects.create({
      name: "Site",
      repository: { mode: "link", repoOwner: "lune", repoName: "site" },
    });
    await owner["project-info"].inviteClient({
      projectId: project.id,
      name: "Marie",
      email: "marie@example.com",
      company: "Salon Lumière",
    });
    const invitationId = h.mail.at(-1)?.text.match(/invitation\/([\w-]+)/)?.[1];
    const marie = await signIn(h, "marie@example.com");
    await clientOf(h, { cookie: marie, origin: PUBLIC_URL }).team.acceptInvitation({
      invitationId: invitationId ?? "",
    });
    for (const path of [
      "/organization/list-members",
      "/organization/get-active-member",
      "/organization/get-active-member-role",
      "/organization/get-organization",
      "/organization/list-roles",
      "/organization/list-invitations",
      "/organization/get-full-organization",
    ]) {
      const response = await h.app.fetch(
        new Request(`${PUBLIC_URL}/api/auth${path}?organizationId=${organization.id}`, {
          headers: { cookie: marie },
        }),
      );
      expect(response.status, path).toBe(404);
    }
    const permission = await post(
      h,
      "/organization/has-permission",
      { permissions: { organization: ["update"] } },
      marie,
    );
    expect(permission.status).toBe(404);
  });

  it("lists for a client only the projects shared with her space", async () => {
    const { site } = await agency();
    const people: Record<string, Actor> = {};
    const as = (id: string, role: Role): Actor => {
      people[id] = {
        id,
        name: id,
        email: `${id}@example.com`,
        image: null,
        organizationId: "lune",
        role,
      };
      return people[id];
    };
    as("marie", "client");
    as("jo", "owner");
    const h = harness(db, { as: (request) => people[request.headers.get("x-test-user") ?? ""] });
    const marie = clientOf(h, { "x-test-user": "marie" });
    expect((await marie.projects.list()).map((project) => project.id)).toEqual([site.id]);
    expect(await clientOf(h, { "x-test-user": "jo" }).projects.list()).toHaveLength(2);
  });
});
