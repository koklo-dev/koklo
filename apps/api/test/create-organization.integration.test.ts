import type { PlatformContract } from "@koklo/contract";
import {
  coreActivity,
  coreRoleGrants,
  coreSpaceModules,
  coreSpaces,
  type Database,
  members,
  organizations,
  sessions,
  users,
} from "@koklo/db";
import type { MailJobData } from "@koklo/mail";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { ApiDeps } from "../src/deps.ts";
import {
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  PUBLIC_URL,
  seedMember,
} from "./helpers.ts";

/**
 * Creating the organization during onboarding (KO-103, `team.createOrganization` and `team.checkSlug`): real sessions
 * (Better Auth), the way the screen's calls arrive, then the agent door.
 */

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

/** Awa has an account and no organization; Léa is in Atelier Lumière (taken address) as a Designer. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, null);
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "atelier-lumiere", role: "designer" });
  await db
    .update(users)
    .set({ locale: "fr-FR", timeZone: "Europe/Paris" })
    .where(eq(users.id, "awa"));
  return harness(db);
}

async function cookieOf(h: Harness, id: string) {
  const asked = await h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL },
      body: JSON.stringify({ email: `${id}@example.com`, callbackURL: "/" }),
    }),
  );
  expect(asked.status).toBe(200);
  const job = h.queuedMail.at(-1) as MailJobData;
  const verified = await h.app.fetch(
    new Request((job.content as { url: string }).url, { redirect: "manual" }),
  );
  const cookie = verified.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return cookie;
}

async function signIn(h: Harness, id: string, cookie?: string) {
  const client: ContractRouterClient<PlatformContract> = createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      fetch: async (request) => h.app.fetch(request as Request),
      headers: { cookie: cookie ?? (await cookieOf(h, id)) },
    }),
  );
  return client;
}

describe("team.checkSlug", () => {
  it("says an address is free", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    expect(await awa.team.checkSlug({ slug: "atelier-nord" })).toEqual({
      slug: "atelier-nord",
      status: "free",
      suggestion: null,
    });
  });

  it("flags an address already taken and suggests another one, with the place of her time zone first", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    // The time zone the screen sends is the browser's; hers is Paris.
    expect(await awa.team.checkSlug({ slug: "atelier-lumiere" })).toEqual({
      slug: "atelier-lumiere",
      status: "taken",
      suggestion: expect.stringMatching(/^atelier-lumiere-[a-z0-9-]+$/),
    });
  });

  it("suggests a numbered address when the place one is taken too, and never a taken one", async () => {
    const h = await world();
    await db
      .insert(organizations)
      .values({ id: "paris", name: "Paris", slug: "atelier-lumiere-paris" });
    const awa = await signIn(h, "awa");
    const check = await awa.team.checkSlug({ slug: "atelier-lumiere" });
    expect(check.status).toBe("taken");
    expect(check.suggestion).not.toBeNull();
    expect(check.suggestion).not.toBe("atelier-lumiere");
    expect(check.suggestion).not.toBe("atelier-lumiere-paris");
    expect(await awa.team.checkSlug({ slug: check.suggestion ?? "" })).toMatchObject({
      status: "free",
    });
  });

  it("treats the application's own routes as taken and a malformed address as invalid", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    expect(await awa.team.checkSlug({ slug: "api" })).toMatchObject({ status: "taken" });
    expect(await awa.team.checkSlug({ slug: "Atelier Lumière" })).toEqual({
      slug: "Atelier Lumière",
      status: "invalid",
      suggestion: null,
    });
  });
});

describe("team.createOrganization", () => {
  it("makes the person its Owner, with her language and time zone, and a Product space she leads", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const created = await awa.team.createOrganization({
      name: "Atelier Nord",
      slug: "atelier-nord",
      defaultLocale: "en",
      logoColor: "#0E7490",
    });
    expect(created).toMatchObject({
      name: "Atelier Nord",
      slug: "atelier-nord",
      defaultLocale: "en",
      defaultTimeZone: "Europe/Paris",
    });

    const [organization] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, created.id));
    expect(organization).toMatchObject({
      defaultLocale: "en",
      defaultTimeZone: "Europe/Paris",
      logoColor: "#0e7490",
      logo: null,
    });

    // Owner: the membership, and the organization-wide grant that access policy reads.
    const [membership] = await db.select().from(members).where(eq(members.userId, "awa"));
    expect(membership).toMatchObject({ organizationId: created.id, role: "owner" });
    expect(membership?.lastOpenedAt).not.toBeNull();
    const grants = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "awa"));
    expect(grants).toEqual([
      expect.objectContaining({
        organizationId: created.id,
        scope: "organization",
        scopeId: created.id,
        role: "owner",
      }),
    ]);

    // The Product space, led by her, called by its template's name (renamable later), with its modules.
    const spaces = await db
      .select()
      .from(coreSpaces)
      .where(eq(coreSpaces.organizationId, created.id));
    expect(spaces).toEqual([
      expect.objectContaining({ template: "product", leadId: "awa", name: null }),
    ]);
    const modules = await db
      .select()
      .from(coreSpaceModules)
      .where(eq(coreSpaceModules.spaceId, spaces[0]?.id ?? ""));
    expect(modules.length).toBeGreaterThan(0);

    // She is signed in to it and may manage it, on the screen's own session.
    const me = await awa.me.get();
    expect(me.activeOrganizationId).toBe(created.id);
    expect(me.organizations).toEqual([
      expect.objectContaining({ id: created.id, role: "owner", logo: null, logoColor: "#0e7490" }),
    ]);
    expect(
      await awa.organization.setDefaults({ defaultLocale: "en", defaultTimeZone: "UTC" }),
    ).toEqual({ defaultLocale: "en", defaultTimeZone: "UTC" });
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, "awa"));
    expect(session?.activeOrganizationId).toBe(created.id);

    // The log says who created it, in the new organization.
    const entries = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.organizationId, created.id));
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operationId: "team.createOrganization",
          userId: "awa",
          door: "screen",
          messageKey: "kit.log.organizationCreated",
        }),
      ]),
    );
  });

  it("uses the owner's own language for the projects when none is given", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const created = await awa.team.createOrganization({
      name: "Atelier Nord",
      slug: "atelier-nord",
    });
    expect(created.defaultLocale).toBe("fr");
  });

  it("keeps a small logo picture", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const logo = "data:image/png;base64,iVBORw0KGgo=";
    const created = await awa.team.createOrganization({
      name: "Atelier Nord",
      slug: "atelier-nord",
      logo,
    });
    const [organization] = await db
      .select({ logo: organizations.logo })
      .from(organizations)
      .where(eq(organizations.id, created.id));
    expect(organization?.logo).toBe(logo);
    expect((await awa.me.get()).organizations[0]?.logo).toBe(logo);
  });

  it("refuses an address already taken, and creates nothing", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    await expect(
      awa.team.createOrganization({ name: "Atelier Lumière", slug: "atelier-lumiere" }),
    ).rejects.toMatchObject({ code: "CONFLICT", data: { key: "kit.error.slugTaken" } });
    expect(await db.select().from(organizations)).toHaveLength(1);
    expect(await db.select().from(members).where(eq(members.userId, "awa"))).toEqual([]);
    expect(await db.select().from(coreSpaces)).toEqual([]);
    expect((await awa.me.get()).organizations).toEqual([]);
  });

  it("refuses a malformed or reserved address, a bad colour and a picture that is not one", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    for (const bad of [
      { slug: "Atelier Nord" },
      { slug: "api" },
      { slug: "a" },
      { slug: "atelier-nord", logoColor: "red" },
      { slug: "atelier-nord", logo: "data:text/html;base64,PHNjcmlwdD4=" },
      { slug: "atelier-nord", name: "   " },
    ]) {
      await expect(
        awa.team.createOrganization({ name: "Atelier Nord", ...bad }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(await db.select().from(members).where(eq(members.userId, "awa"))).toEqual([]);
  });

  it("is for a person without an organization: someone who belongs to one is refused", async () => {
    const h = await world();
    const lea = await signIn(h, "lea");
    await expect(
      lea.team.createOrganization({ name: "Another", slug: "another" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      data: { key: "kit.error.alreadyInOrganization" },
    });
    expect(await db.select().from(organizations)).toHaveLength(1);
  });

  it("is created once: a second call, the first one done, is refused", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    await awa.team.createOrganization({ name: "Atelier Nord", slug: "atelier-nord" });
    await expect(
      awa.team.createOrganization({ name: "Atelier Sud", slug: "atelier-sud" }),
    ).rejects.toMatchObject({ data: { key: "kit.error.alreadyInOrganization" } });
    expect(
      await db.select().from(organizations).where(eq(organizations.slug, "atelier-sud")),
    ).toEqual([]);
  });

  it("lets only one of two people who ask for the same address have it", async () => {
    const h = await world();
    await seedMember(db, { id: "jo", name: "Jo" }, null);
    const awa = await signIn(h, "awa");
    const jo = await signIn(h, "jo");
    const results = await Promise.allSettled([
      awa.team.createOrganization({ name: "Atelier Nord", slug: "atelier-nord" }),
      jo.team.createOrganization({ name: "Atelier Nord", slug: "atelier-nord" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(
      await db.select().from(organizations).where(eq(organizations.slug, "atelier-nord")),
    ).toHaveLength(1);
    expect(await db.select().from(coreSpaces)).toHaveLength(1);
    expect(
      await db
        .select()
        .from(coreRoleGrants)
        .where(and(eq(coreRoleGrants.role, "owner"))),
    ).toHaveLength(1);
  });

  it("is on the three doors: screen, MCP tool and agent tool, and the agent's call creates it for its person", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const doors = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
    });
    expect(doors.registry.get("team.createOrganization")).toMatchObject({
      route: "/rpc/team/createOrganization",
      tool: "team_createOrganization",
      operation: { permission: "person.self", effect: "write" },
    });
    expect(doors.registry.get("team.checkSlug")).toMatchObject({
      route: "/rpc/team/checkSlug",
      tool: "team_checkSlug",
      operation: { permission: "person.self", effect: "read" },
    });
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, "awa"));
    const tools = doors.agentTools({
      userId: "awa",
      organizationId: null,
      request: null,
      ...(session ? { sessionId: session.id } : {}),
    });
    const context = { toolCallId: "call-1", messages: [], context: {} };
    const checked = await tools.team_checkSlug?.execute?.({ slug: "atelier-lumiere" }, context);
    expect(checked).toMatchObject({ status: "done", output: { status: "taken" } });
    const output = await tools.team_createOrganization?.execute?.(
      { name: "Atelier Nord", slug: "atelier-nord" },
      context,
    );
    expect(output).toMatchObject({ status: "done", output: { slug: "atelier-nord" } });
    const [grant] = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "awa"));
    expect(grant).toMatchObject({ role: "owner", scope: "organization" });
    const [entry] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "team.createOrganization"));
    expect(entry).toMatchObject({ door: "agent", userId: "awa" });
    expect((await awa.me.get()).organizations).toHaveLength(1);
  });
});

describe("one organization per person, however the calls arrive", () => {
  it("lets exactly one of three concurrent calls of the same person create an organization", async () => {
    const h = await world();
    const cookie = await cookieOf(h, "awa");
    const calls = ["atelier-nord", "atelier-sud", "atelier-est"].map((slug) =>
      createOrganizationAs(h, cookie, { name: `Atelier ${slug}`, slug }),
    );
    const statuses = (await Promise.all(calls)).map((response) => response.status).sort();
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(await db.select().from(members).where(eq(members.userId, "awa"))).toHaveLength(1);
    const owned = await db
      .select({ id: coreSpaces.id })
      .from(coreSpaces)
      .innerJoin(members, eq(members.organizationId, coreSpaces.organizationId))
      .where(eq(members.userId, "awa"));
    expect(owned).toHaveLength(1);
  });
});

describe("the plugin's own organization routes follow the same rules", () => {
  const route = (h: Harness, path: string, cookie: string, body: unknown) =>
    h.app.fetch(
      new Request(`${PUBLIC_URL}/api/auth/organization/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie },
        body: JSON.stringify(body),
      }),
    );

  it("is closed for creation: only team.createOrganization creates one", async () => {
    const h = await world();
    const cookie = await cookieOf(h, "awa");
    const refused = await route(h, "create", cookie, { name: "Api", slug: "api" });
    expect(refused.status).toBe(403);
    const free = await route(h, "create", cookie, { name: "Nord", slug: "atelier-nord" });
    expect(free.status).toBe(403);
    expect(await db.select().from(organizations)).toHaveLength(1);
  });

  it("refuses an update that is not a valid address, a data-URL picture or a colour", async () => {
    const h = await world();
    const cookie = await cookieOf(h, "awa");
    const created = (await (
      await createOrganizationAs(h, cookie, { name: "Atelier Nord", slug: "atelier-nord" })
    ).json()) as { id: string };
    const update = (data: Record<string, unknown>) =>
      route(h, "update", cookie, { organizationId: created.id, data });
    for (const data of [
      { slug: "api" },
      { slug: "Not Valid" },
      { logo: "https://tracker.example/pixel.png" },
      { logo: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" },
      { logo: "javascript:alert(1)" },
    ]) {
      expect((await update(data)).status, JSON.stringify(data)).toBe(400);
    }
    const [row] = await db.select().from(organizations).where(eq(organizations.id, created.id));
    expect(row).toMatchObject({ slug: "atelier-nord", logo: null });
    // The mark's colour is no field of the plugin: it is never written through this route.
    const colour = await update({ logoColor: "red" });
    expect(colour.status).not.toBe(200);

    const picture = "data:image/png;base64,iVBORw0KGgo=";
    expect((await update({ slug: "atelier-nord-2", logo: picture, name: "Nord" })).status).toBe(
      200,
    );
    const [after] = await db.select().from(organizations).where(eq(organizations.id, created.id));
    expect(after).toMatchObject({ slug: "atelier-nord-2", logo: picture });
  });
});
