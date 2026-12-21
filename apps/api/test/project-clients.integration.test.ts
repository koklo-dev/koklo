import type { PlatformContract, Role } from "@koklo/contract";
import {
  coreRoleGrants,
  coreShares,
  coreSpaces,
  type Database,
  invitations,
  members,
  projectClientInvitations,
  projectCreations,
  projects,
  users,
} from "@koklo/db";
import { clientSpace, defineModule, productSpace } from "@koklo/kit";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAccess } from "../src/access.ts";
import type { Actor } from "../src/deps.ts";
import { PROJECT_MANAGER_ROLES } from "../src/inviter-standing.ts";
import { type Limits, readLimits } from "../src/limits/config.ts";
import { accessPolicyOf } from "../src/modules.ts";
import { companyKeyOf, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { grantsOfUser } from "./grants.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Inviting a client to a project (KO-304): `project-info.inviteClient`, the acceptance of that invitation, and what the
 * client then sees. Atelier: Awa (Owner), Sami (Admin), Moussa (Developer) and two projects, Portail and Autre.
 */

type Client = ContractRouterClient<PlatformContract>;

let db: Database;
let pool: pg.Pool;
const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

function clientOf(h: Harness, user: string): Client {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { "x-test-user": user },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (error instanceof ORPCError) {
      return (error.data as { key?: string } | undefined)?.key ?? error.code;
    }
    throw error;
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (error instanceof ORPCError) return error.code;
    throw error;
  }
}

function actor(id: string, organizationId: string | null, role: Role | null): Actor {
  return {
    id,
    name: id,
    email: `${id}@example.com`,
    image: null,
    organizationId,
    role,
    // The screen's browser session: accepting an invitation is for a person at the screen.
    sessionId: `session-${id}`,
  };
}

async function join(id: string, name: string, organization: string, role: Role) {
  await seedMember(db, { id, name }, { id: organization, role });
  await grantLegacyRole(db, { organizationId: organization, userId: id, role });
  people[id] = actor(id, organization, role);
}

/** A person with an account and no organization yet, who will accept an invitation (her address is verified). */
async function newcomer(id: string) {
  await seedMember(db, { id, name: id }, null);
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, id));
  people[id] = actor(id, null, null);
}

/** `newcomer`, at the address her company gave her. */
async function newcomerAt(id: string, email: string, name = id) {
  await newcomer(id);
  await db.update(users).set({ email, name }).where(eq(users.id, id));
  people[id] = { ...actor(id, null, null), email };
}

async function atelier(options: Parameters<typeof harness>[1] = {}) {
  await join("awa", "Awa Diallo", "org-a", "owner");
  await join("sami", "Sami", "org-a", "admin");
  await join("moussa", "Moussa Keita", "org-a", "dev");
  await join("bob", "Bob", "org-b", "owner");
  const product = await defaultSpaceOf(db, "org-a", productSpace, "awa");
  const made = async (name: string) => {
    const [row] = await db
      .insert(projects)
      .values({
        organizationId: "org-a",
        spaceId: product.id,
        name,
        repoOwner: "atelier",
        repoName: name.toLowerCase(),
      })
      .returning();
    if (!row) throw new Error("project");
    return row;
  };
  const portail = await made("Portail");
  const autre = await made("Autre");
  const h = harness(db, { as: byHeader, ...options });
  return {
    h,
    product,
    portail,
    autre,
    as: (user: string) => clientOf(h, user),
    awa: clientOf(h, "awa"),
    sami: clientOf(h, "sami"),
  };
}

const marie = {
  name: "Marie Lefèvre",
  email: "marie@salon-lumiere.fr",
  company: "Salon Lumière",
  role: "client",
} as const;

/** The invitation sent to `who`'s address, and what accepting it answers (the arrival, or the refusal's key). */
async function accept(h: Harness, who: string) {
  const rows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.email, people[who]?.email ?? `${who}@example.com`));
  // The one still waiting, else the latest.
  const row = rows.find((candidate) => candidate.status === "pending") ?? rows.at(-1);
  const id = row?.id ?? "";
  const answer = await refusal(clientOf(h, who).team.acceptInvitation({ invitationId: id }));
  return { id, answer };
}

const spacesOf = (template: string) =>
  db.select().from(coreSpaces).where(eq(coreSpaces.template, template));

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  for (const key of Object.keys(people)) delete people[key];
});

afterAll(async () => {
  await pool?.end();
});

describe("project-info.inviteClient (KO-304)", () => {
  it("sends the invitation and makes the company's Client space, but shares nothing and grants nothing until she accepts", async () => {
    const { h, awa, portail } = await atelier();
    const line = await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    expect(line).toMatchObject({
      name: "Marie Lefèvre",
      email: "marie@salon-lumiere.fr",
      state: "invited",
      company: "Salon Lumière",
      role: "client",
    });
    const [row] = await db.select().from(invitations);
    expect(row).toMatchObject({
      email: "marie@salon-lumiere.fr",
      role: "client",
      status: "pending",
    });
    expect(row?.inviterId).toBe("awa");
    expect(line.invitationId).toBe(row?.id);
    const [client] = await spacesOf(clientSpace.id);
    expect(client?.name).toBe("Salon Lumière");
    // The space is resolved now and kept on the invitation; the acceptance does not look the name up again.
    const [side] = await db.select().from(projectClientInvitations);
    expect(side?.clientSpaceId).toBe(client?.id);
    // No share before she accepts: the colleagues who already hold a role in that space see nothing.
    expect(await db.select().from(coreShares)).toEqual([]);
    expect(await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.role, "client"))).toEqual(
      [],
    );
    expect(h.queuedMail).toHaveLength(1);
    expect(h.queuedMail[0]?.to).toEqual({ email: "marie@salon-lumiere.fr" });
  });

  it("shows her on the project's People page as a code sent, and not in the team's invitations", async () => {
    const { awa, portail, autre } = await atelier();
    const { invitationId } = await awa["project-info"].inviteClient({
      projectId: portail.id,
      ...marie,
    });
    const { clients } = await awa.projects.people({ projectId: portail.id });
    expect(clients).toEqual([
      {
        name: "Marie Lefèvre",
        email: "marie@salon-lumiere.fr",
        state: "invited",
        at: null,
        company: "Salon Lumière",
        role: "client",
        invitationId,
      },
    ]);
    expect((await awa.projects.people({ projectId: autre.id })).clients).toEqual([]);
    expect((await awa.team.members({})).invitations).toEqual([]);
    // "Resend the code" is the team's resend, on the same invitation.
    expect((await awa.team.resendInvitation({ invitationId: invitationId ?? "" })).id).toBe(
      invitationId,
    );
  });

  it("is for the roles that hold project.manage: Owner and Admin, not a Developer nor a client", async () => {
    const { as, sami, portail } = await atelier();
    await join("karim", "Karim", "org-a", "client");
    const input = { projectId: portail.id, ...marie };
    expect(await codeOf(as("moussa")["project-info"].inviteClient(input))).toBe("FORBIDDEN");
    // A client who does not see the project is not told it exists.
    expect(await codeOf(as("karim")["project-info"].inviteClient(input))).toBe("NOT_FOUND");
    expect(await db.select().from(invitations)).toEqual([]);
    expect((await sami["project-info"].inviteClient(input)).state).toBe("invited");
    // The list the acceptance relies on is the policy's own.
    const holders = createAccess(db, accessPolicyOf()).holdersOf("project.manage");
    expect([...holders].sort()).toEqual(
      PROJECT_MANAGER_ROLES.map((role) => `kit.role.${role}`).sort(),
    );
  });

  it("does not reach another organization's project: it is not found, and nothing is made", async () => {
    const { as, portail } = await atelier();
    const [other] = await db
      .insert(projects)
      .values({
        organizationId: "org-b",
        spaceId: (await defaultSpaceOf(db, "org-b", productSpace, "bob")).id,
        name: "Ailleurs",
        repoOwner: "b",
        repoName: "ailleurs",
      })
      .returning();
    expect(
      await codeOf(as("bob")["project-info"].inviteClient({ projectId: portail.id, ...marie })),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        as("awa")["project-info"].inviteClient({ projectId: other?.id ?? "", ...marie }),
      ),
    ).toBe("NOT_FOUND");
    expect(await db.select().from(invitations)).toEqual([]);
    expect(await spacesOf(clientSpace.id)).toEqual([]);
    expect(await db.select().from(coreShares)).toEqual([]);
  });

  it("refuses an address already in the organization or already invited, and sends nothing", async () => {
    const { h, awa, portail } = await atelier();
    const input = { projectId: portail.id, ...marie };
    // An address of the agency is never invited as a client.
    for (const email of ["moussa@example.com", "sami@example.com", "awa@example.com"]) {
      expect(await refusal(awa["project-info"].inviteClient({ ...input, email }))).toBe(
        "kit.error.clientAlreadyMember",
      );
    }
    await awa["project-info"].inviteClient(input);
    expect(
      await refusal(
        awa["project-info"].inviteClient({ ...input, email: " MARIE@salon-lumiere.fr " }),
      ),
    ).toBe("kit.error.clientAlreadyInvited");
    expect(await db.select().from(invitations)).toHaveLength(1);
    expect(h.queuedMail).toHaveLength(1);
  });

  it("does not count an invitation that was canceled or expired: the address can be invited again", async () => {
    const { awa, portail } = await atelier();
    const first = await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });
    const second = await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    expect(second.invitationId).not.toBe(first.invitationId);
    const [old] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, first.invitationId ?? ""));
    expect(old?.status).toBe("canceled");
    // Still one Client space: the company is the same, and nothing is shared before an acceptance.
    expect(await spacesOf(clientSpace.id)).toHaveLength(1);
    expect(await db.select().from(coreShares)).toEqual([]);
  });

  it("asks for a name, a one-line company and a role among Client and Viewer", async () => {
    const { awa, portail } = await atelier();
    const input = { projectId: portail.id, ...marie };
    expect(
      await codeOf(awa["project-info"].inviteClient({ ...input, role: "owner" as never })),
    ).toBe("BAD_REQUEST");
    expect(await codeOf(awa["project-info"].inviteClient({ ...input, name: " " }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(awa["project-info"].inviteClient({ ...input, email: "nope" }))).toBe(
      "BAD_REQUEST",
    );
    const viewer = await awa["project-info"].inviteClient({
      ...input,
      company: "Salon\n  Lumière ",
      role: "business",
    });
    expect(viewer.company).toBe("Salon Lumière");
    expect(viewer.role).toBe("business");
  });
});

describe("the invitation of a client is accepted like the team's (KO-304, KO-303)", () => {
  it("gives her the Client role in her company's space, and she sees that project only", async () => {
    const { h, awa, portail, autre } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    const { answer } = await accept(h, "marie");
    expect(answer).toBe("OK");
    const [space] = await spacesOf(clientSpace.id);
    expect(await grantsOfUser(db, "marie")).toEqual([
      { scope: "space", scopeId: space?.id, role: "client" },
    ]);
    const [member] = await db.select().from(members).where(eq(members.userId, "marie"));
    expect(member?.role).toBe("client");
    people.marie = { ...actor("marie", "org-a", "client"), email: "marie@salon-lumiere.fr" };
    const mariesProjects = await clientOf(h, "marie").projects.list({});
    expect(mariesProjects.map((project) => project.id)).toEqual([portail.id]);
    expect(await codeOf(clientOf(h, "marie").projects.get({ projectId: autre.id }))).toBe(
      "NOT_FOUND",
    );
    // The team and the people are the agency's.
    expect(await codeOf(clientOf(h, "marie").team.members({}))).toBe("FORBIDDEN");
    expect(await codeOf(clientOf(h, "marie").projects.people({ projectId: portail.id }))).toBe(
      "FORBIDDEN",
    );
  });

  it("does not put her in the organization's first Client space, which may hold other shared projects", async () => {
    const { h, awa, portail, autre, product } = await atelier();
    // A Client space made before (the legacy role's one), with the other project shared with it.
    const legacy = await defaultSpaceOf(db, "org-a", clientSpace);
    await db.insert(coreShares).values({
      organizationId: "org-a",
      resourceKind: "project",
      resourceId: autre.id,
      fromSpaceId: product.id,
      toSpaceId: legacy.id,
    });
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    expect((await accept(h, "marie")).answer).toBe("OK");
    const grants = await grantsOfUser(db, "marie");
    expect(grants).toHaveLength(1);
    expect(grants[0]?.scopeId).not.toBe(legacy.id);
    people.marie = { ...actor("marie", "org-a", "client"), email: "marie@salon-lumiere.fr" };
    expect((await clientOf(h, "marie").projects.list({})).map((project) => project.id)).toEqual([
      portail.id,
    ]);
  });

  it("puts a second person of the same company in the same Client space, whatever the project", async () => {
    const { h, awa, portail, autre } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await awa["project-info"].inviteClient({
      projectId: autre.id,
      name: "Paul Roy",
      email: "paul@salon-lumiere.fr",
      company: "  salon   LUMIÈRE ",
      role: "business",
    });
    expect(await spacesOf(clientSpace.id)).toHaveLength(1);
    for (const who of ["marie", "paul"]) {
      await newcomer(who);
      await db
        .update(users)
        .set({ email: `${who}@salon-lumiere.fr` })
        .where(eq(users.id, who));
      people[who] = { ...actor(who, null, null), email: `${who}@salon-lumiere.fr` };
      expect((await accept(h, who)).answer).toBe("OK");
    }
    const [space] = await spacesOf(clientSpace.id);
    expect(await grantsOfUser(db, "marie")).toEqual([
      { scope: "space", scopeId: space?.id, role: "client" },
    ]);
    // The Viewer role (`business`) is the reading one of the same space.
    expect(await grantsOfUser(db, "paul")).toEqual([
      { scope: "space", scopeId: space?.id, role: "viewer" },
    ]);
    expect(
      await db
        .select()
        .from(coreShares)
        .where(eq(coreShares.toSpaceId, space?.id ?? "")),
    ).toHaveLength(2);
    // One company, one space: both projects shared with it are open to both of them, each with her own role.
    const { clients } = await awa.projects.people({ projectId: autre.id });
    expect(
      clients.map((person) => [person.email, person.state, person.role, person.company]),
    ).toEqual([
      ["marie@salon-lumiere.fr", "joined", "client", "Salon Lumière"],
      ["paul@salon-lumiere.fr", "joined", "business", "Salon Lumière"],
    ]);
  });

  it("makes another company another space, and a person without company a space of her own", async () => {
    const { awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await awa["project-info"].inviteClient({
      projectId: portail.id,
      name: "Léo",
      email: "leo@autre.fr",
      company: "Autre Salon",
    });
    await awa["project-info"].inviteClient({
      projectId: portail.id,
      name: "Nina",
      email: "nina@gmail.com",
    });
    await awa["project-info"].inviteClient({
      projectId: portail.id,
      name: "Omar",
      email: "omar@gmail.com",
    });
    // Two companies, and one unnamed space for each person with no company: never named after an address.
    const made = await spacesOf(clientSpace.id);
    expect(made.map((space) => space.name ?? "").sort()).toEqual([
      "",
      "",
      "Autre Salon",
      "Salon Lumière",
    ]);
    expect(made.filter((space) => space.solo)).toHaveLength(2);
    expect(made.map((space) => space.name).join("|")).not.toContain("@");
    const { clients } = await awa.projects.people({ projectId: portail.id });
    expect(clients.find((person) => person.email === "nina@gmail.com")?.company).toBeNull();
  });

  it("shows her as arrived on the People page, with her company and her role", async () => {
    const { h, awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await newcomerAt("marie", "marie@salon-lumiere.fr", "Marie Lefèvre");
    await accept(h, "marie");
    const { clients } = await awa.projects.people({ projectId: portail.id });
    expect(clients).toHaveLength(1);
    expect(clients[0]).toMatchObject({
      name: "Marie Lefèvre",
      email: "marie@salon-lumiere.fr",
      state: "joined",
      company: "Salon Lumière",
      role: "client",
      invitationId: null,
    });
    expect(clients[0]?.at).not.toBeNull();
  });

  it("opens nothing once the inviter no longer holds project.manage, however the role was changed", async () => {
    const { h, as, portail } = await atelier();
    await as("sami")["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    // A row left by an old change (not through team.changeRole, which closes the invitations itself).
    await db.update(members).set({ role: "dev" }).where(eq(members.userId, "sami"));
    expect((await accept(h, "marie")).answer).toBe("kit.error.invitationInviterGone");
    expect(await db.select().from(members).where(eq(members.userId, "marie"))).toEqual([]);
    expect(
      await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie")),
    ).toEqual([]);
    // The link tells nothing more than a canceled one.
    const [row] = await db.select().from(invitations);
    const page = await h.app.fetch(new Request(`${PUBLIC_URL}/api/invitations/${row?.id}`));
    expect(await page.json()).toMatchObject({ state: "canceled", organization: null });
  });

  it("is closed when team.changeRole takes project.manage from the inviter", async () => {
    const { h, awa, as, portail } = await atelier();
    await as("sami")["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await awa.team.changeRole({ userId: "sami", role: "dev" });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    expect((await accept(h, "marie")).answer).toBe("kit.error.invitationClosed");
    expect((await awa.projects.people({ projectId: portail.id })).clients).toEqual([]);
  });

  it("is for the address it is written for, and for a verified one", async () => {
    const { h, awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await newcomer("eve");
    const [row] = await db.select().from(invitations);
    expect(
      await refusal(clientOf(h, "eve").team.acceptInvitation({ invitationId: row?.id ?? "" })),
    ).toBe("kit.error.invitationOtherAddress");
    expect(await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "eve"))).toEqual(
      [],
    );
  });

  it("goes with the project: deleting it removes the side row and cancels the invitation, which then opens nothing", async () => {
    const { h, awa, portail, autre } = await atelier();
    // An older Client space (the legacy role's one) that a team invitation would have landed in.
    const legacy = await defaultSpaceOf(db, "org-a", clientSpace);
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await db.delete(projects).where(eq(projects.id, portail.id));
    expect(await db.select().from(projectClientInvitations)).toEqual([]);
    const [row] = await db.select().from(invitations);
    expect(row?.status).toBe("canceled");
    const page = await h.app.fetch(new Request(`${PUBLIC_URL}/api/invitations/${row?.id}`));
    expect(await page.json()).toMatchObject({ state: "canceled", organization: null });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    expect((await accept(h, "marie")).answer).toBe("kit.error.invitationClosed");
    expect(await db.select().from(members).where(eq(members.userId, "marie"))).toEqual([]);
    expect(
      await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie")),
    ).toEqual([]);
    expect(await db.select().from(coreShares).where(eq(coreShares.toSpaceId, legacy.id))).toEqual(
      [],
    );
    expect(autre.id).toBeDefined();
  });

  it("closes even a row the trigger did not reach: a client's invitation with no project is never the team's", async () => {
    const { h, awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    // The side row removed behind the trigger's back, the invitation left pending.
    await db.execute(sql`alter table project_client_invitations disable trigger user`);
    await db.delete(projectClientInvitations);
    await db.execute(sql`alter table project_client_invitations enable trigger user`);
    const [row] = await db.select().from(invitations);
    expect(row?.status).toBe("pending");
    const page = await h.app.fetch(new Request(`${PUBLIC_URL}/api/invitations/${row?.id}`));
    expect(await page.json()).toMatchObject({ state: "canceled" });
    await newcomerAt("marie", "marie@salon-lumiere.fr");
    expect((await accept(h, "marie")).answer).toBe("kit.error.invitationClosed");
    expect(await db.select().from(members).where(eq(members.userId, "marie"))).toEqual([]);
  });

  it("never lands a person in a company's or a person's Client space as the default one of the legacy role", async () => {
    const { h, awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await awa["project-info"].inviteClient({
      projectId: portail.id,
      name: "Nina",
      email: "nina@gmail.com",
    });
    const legacy = await defaultSpaceOf(db, "org-a", clientSpace);
    expect(legacy.name).toBeNull();
    expect(legacy.solo).toBe(false);
    expect(await spacesOf(clientSpace.id)).toHaveLength(3);
    expect(h.queuedMail).toHaveLength(2);
  });
});

/** A person invited to `projectId`, who accepts: she is then a member on the client side. */
async function arrive(
  t: Awaited<ReturnType<typeof atelier>>,
  projectId: string,
  who: { id: string; email: string; name?: string; company?: string; role?: "client" | "business" },
) {
  await t.awa["project-info"].inviteClient({
    projectId,
    name: who.name ?? who.id,
    email: who.email,
    ...(who.company ? { company: who.company } : {}),
    role: who.role ?? "client",
  });
  await newcomerAt(who.id, who.email, who.name ?? who.id);
  const { answer } = await accept(t.h, who.id);
  expect(answer).toBe("OK");
  people[who.id] = {
    ...actor(who.id, "org-a", who.role === "business" ? "business" : "client"),
    email: who.email,
  };
}

describe("what is shared, and when (KO-304 review)", () => {
  it("shares the project with the company's space only when she accepts: colleagues see nothing before", async () => {
    const t = await atelier();
    await arrive(t, t.autre.id, {
      id: "paul",
      email: "paul@salon-lumiere.fr",
      company: "Salon Lumière",
    });
    const seen = (user: string) =>
      clientOf(t.h, user)
        .projects.list({})
        .then((list) => list.map((project) => project.id));
    expect(await seen("paul")).toEqual([t.autre.id]);
    // Marie of the same company is invited to Portail: Paul, already in the space, must not see it yet.
    await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    expect(await seen("paul")).toEqual([t.autre.id]);
    await newcomerAt("marie", marie.email);
    expect((await accept(t.h, "marie")).answer).toBe("OK");
    expect((await seen("paul")).sort()).toEqual([t.autre.id, t.portail.id].sort());
    people.marie = { ...actor("marie", "org-a", "client"), email: marie.email };
    expect((await seen("marie")).sort()).toEqual([t.autre.id, t.portail.id].sort());
  });

  it("leaves no share for the colleagues when an invitation is canceled, declined or expired", async () => {
    const t = await atelier();
    await arrive(t, t.autre.id, {
      id: "paul",
      email: "paul@salon-lumiere.fr",
      company: "Salon Lumière",
    });
    const shared = () =>
      db.select().from(coreShares).where(eq(coreShares.resourceId, t.portail.id));
    const paulSees = async () =>
      (await clientOf(t.h, "paul").projects.list({})).map((project) => project.id);
    const line = await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    await t.awa["project-info"].cancelClientInvitation({
      projectId: t.portail.id,
      invitationId: line.invitationId ?? "",
    });
    expect(await shared()).toEqual([]);
    expect(await paulSees()).toEqual([t.autre.id]);
    // Expired: she cannot accept it, and nothing was ever written.
    await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    await db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitations.status, "pending"));
    await newcomerAt("marie", marie.email);
    expect((await accept(t.h, "marie")).answer).toBe("kit.error.invitationExpired");
    expect(await shared()).toEqual([]);
    expect(await paulSees()).toEqual([t.autre.id]);
  });

  it("uses the space stored at the invitation, not the company's name looked up again", async () => {
    const t = await atelier();
    await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    const [side] = await db.select().from(projectClientInvitations);
    // Another space takes the company's name afterwards: the acceptance still goes to the stored one.
    await db
      .update(coreSpaces)
      .set({ createdAt: new Date(Date.now() - 86_400_000) })
      .where(eq(coreSpaces.id, side?.clientSpaceId ?? ""));
    await db
      .insert(coreSpaces)
      .values({ organizationId: "org-a", template: "client", name: "Salon Lumière" });
    await newcomerAt("marie", marie.email);
    expect((await accept(t.h, "marie")).answer).toBe("OK");
    expect((await grantsOfUser(db, "marie"))[0]?.scopeId).toBe(side?.clientSpaceId);
  });

  it("reads one company whatever the Unicode form or the invisible characters", async () => {
    expect(companyKeyOf("Café Lumière")).toBe(companyKeyOf("Cafe\u0301 Lumie\u0300re"));
    expect(companyKeyOf("Salon\u200b Lumière")).toBe(companyKeyOf("salon lumière"));
    expect(companyKeyOf("ＳＡＬＯＮ")).toBe("salon");
    const t = await atelier();
    await t.awa["project-info"].inviteClient({
      projectId: t.portail.id,
      ...marie,
      company: "Cafe\u0301",
    });
    await t.awa["project-info"].inviteClient({
      projectId: t.autre.id,
      name: "Léo",
      email: "leo@cafe.fr",
      company: "Caf\u00e9\u200d",
    });
    expect(await spacesOf(clientSpace.id)).toHaveLength(1);
  });
});

describe("project-info.cancelClientInvitation and removeClient (KO-304 review)", () => {
  it("cancels a waiting invitation: the link stops working and her line goes, for Owner and Admin only", async () => {
    const t = await atelier();
    const line = await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    const input = { projectId: t.portail.id, invitationId: line.invitationId ?? "" };
    expect(await codeOf(t.as("moussa")["project-info"].cancelClientInvitation(input))).toBe(
      "FORBIDDEN",
    );
    expect(await t.sami["project-info"].cancelClientInvitation(input)).toEqual({
      invitationId: line.invitationId,
    });
    expect((await t.awa.projects.people({ projectId: t.portail.id })).clients).toEqual([]);
    await newcomerAt("marie", marie.email);
    expect((await accept(t.h, "marie")).answer).toBe("kit.error.invitationClosed");
    // Twice: nothing waits any more.
    expect(await codeOf(t.awa["project-info"].cancelClientInvitation(input))).toBe("NOT_FOUND");
    // The company's space made for her is kept (a company is a name, not a person), a space of her own is not.
    const solo = await t.awa["project-info"].inviteClient({
      projectId: t.portail.id,
      name: "Nina",
      email: "nina@gmail.com",
    });
    expect((await spacesOf(clientSpace.id)).filter((space) => space.solo)).toHaveLength(1);
    await t.awa["project-info"].cancelClientInvitation({
      projectId: t.portail.id,
      invitationId: solo.invitationId ?? "",
    });
    expect((await spacesOf(clientSpace.id)).filter((space) => space.solo)).toEqual([]);
  });

  it("does not reach another organization's invitation, nor one of another project", async () => {
    const t = await atelier();
    const line = await t.awa["project-info"].inviteClient({ projectId: t.portail.id, ...marie });
    const bob = clientOf(t.h, "bob");
    expect(
      await codeOf(
        bob["project-info"].cancelClientInvitation({
          projectId: t.portail.id,
          invitationId: line.invitationId ?? "",
        }),
      ),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        t.awa["project-info"].cancelClientInvitation({
          projectId: t.autre.id,
          invitationId: line.invitationId ?? "",
        }),
      ),
    ).toBe("NOT_FOUND");
    expect((await db.select().from(invitations))[0]?.status).toBe("pending");
  });

  it("removes a client who joined: her role in the company's space is taken back, she stays a member", async () => {
    const t = await atelier();
    await arrive(t, t.portail.id, { id: "marie", email: marie.email, company: "Salon Lumière" });
    const input = { projectId: t.portail.id, email: marie.email };
    expect(await codeOf(t.as("moussa")["project-info"].removeClient(input))).toBe("FORBIDDEN");
    expect(await codeOf(clientOf(t.h, "bob")["project-info"].removeClient(input))).toBe(
      "NOT_FOUND",
    );
    expect(
      await codeOf(t.awa["project-info"].removeClient({ ...input, projectId: t.autre.id })),
    ).toBe("NOT_FOUND");
    // The agency is removed from the Team app, never from here.
    expect(
      await codeOf(
        t.awa["project-info"].removeClient({
          projectId: t.portail.id,
          email: "moussa@example.com",
        }),
      ),
    ).toBe("NOT_FOUND");
    expect(await t.awa["project-info"].removeClient(input)).toEqual({ email: marie.email });
    expect(await grantsOfUser(db, "marie")).toEqual([]);
    expect(await clientOf(t.h, "marie").projects.list({})).toEqual([]);
    expect(await db.select().from(members).where(eq(members.userId, "marie"))).toHaveLength(1);
    expect((await t.awa.projects.people({ projectId: t.portail.id })).clients).toEqual([]);
  });
});

describe("a person already on the client side, invited to a second project (KO-304 review)", () => {
  it("shares the project with her company's space and tells her in the bell, with no email", async () => {
    const t = await atelier();
    await arrive(t, t.portail.id, { id: "marie", email: marie.email, company: "Salon Lumière" });
    const mailBefore = t.h.queuedMail.length;
    const line = await t.awa["project-info"].inviteClient({
      projectId: t.autre.id,
      name: "Marie",
      email: marie.email,
      company: "Another name, ignored",
      role: "business",
    });
    expect(line).toMatchObject({
      state: "joined",
      company: "Salon Lumière",
      role: "client",
      invitationId: null,
    });
    expect(t.h.queuedMail).toHaveLength(mailBefore);
    expect(await db.select().from(invitations)).toHaveLength(1);
    expect(await spacesOf(clientSpace.id)).toHaveLength(1);
    expect(
      (await clientOf(t.h, "marie").projects.list({})).map((project) => project.id).sort(),
    ).toEqual([t.autre.id, t.portail.id].sort());
    const notified = await clientOf(t.h, "marie").notifications.list({});
    expect(JSON.stringify(notified)).toContain("kit.notification.projectShared");
    // Already open to her: refused, nothing is shared twice.
    expect(
      await refusal(
        t.awa["project-info"].inviteClient({
          projectId: t.autre.id,
          name: "Marie",
          email: marie.email,
        }),
      ),
    ).toBe("kit.error.clientAlreadyMember");
    expect(await grantsOfUser(db, "marie")).toHaveLength(1);
  });

  it("gives her a space and her role when she holds none any more, and keeps refusing the agency", async () => {
    const t = await atelier();
    await arrive(t, t.portail.id, { id: "marie", email: marie.email, company: "Salon Lumière" });
    await t.awa["project-info"].removeClient({ projectId: t.portail.id, email: marie.email });
    await t.awa["project-info"].inviteClient({
      projectId: t.autre.id,
      name: "Marie",
      email: marie.email,
      company: "Salon Lumière",
      role: "business",
    });
    expect(await grantsOfUser(db, "marie")).toEqual([
      { scope: "space", scopeId: expect.any(String), role: "viewer" },
    ]);
    expect(
      await refusal(
        t.awa["project-info"].inviteClient({
          projectId: t.autre.id,
          name: "M",
          email: "moussa@example.com",
        }),
      ),
    ).toBe("kit.error.clientAlreadyMember");
  });

  it("does not use the legacy role's unnamed space, where other companies sit", async () => {
    const t = await atelier();
    await join("karim", "Karim", "org-a", "client");
    const legacy = (await grantsOfUser(db, "karim"))[0]?.scopeId;
    await t.awa["project-info"].inviteClient({
      projectId: t.portail.id,
      name: "Karim",
      email: "karim@example.com",
      company: "Karim SARL",
    });
    const grants = await grantsOfUser(db, "karim");
    expect(grants.map((grant) => grant.scopeId)).toContain(legacy);
    expect(grants).toHaveLength(2);
    const shares = await db.select().from(coreShares);
    expect(shares).toHaveLength(1);
    expect(shares[0]?.toSpaceId).not.toBe(legacy);
  });
});

describe("what a client can read and do (KO-304 review)", () => {
  const ideaModule = defineModule({
    id: "idea",
    name: "Idea",
    color: "#f59e0b",
    spaces: ["product", "client"],
    permissions: ["idea.read", "idea.write", "idea.comment", "idea.validate"],
    operations: [],
  });

  it("lets a Viewer read the shared project, and neither comment nor validate; the Client does both", async () => {
    const t = await atelier();
    await arrive(t, t.portail.id, { id: "marie", email: marie.email, company: "Salon Lumière" });
    await arrive(t, t.portail.id, {
      id: "paul",
      email: "paul@salon-lumiere.fr",
      company: "Salon Lumière",
      role: "business",
    });
    const access = createAccess(db, accessPolicyOf([ideaModule]));
    const on = (id: string) => ({ type: "project" as const, id });
    const as = (userId: string) => ({ kind: "person" as const, userId });
    // Paul's grant is the Viewer role of the company's space; Marie's the Client role of the same space.
    expect(await grantsOfUser(db, "paul")).toEqual([
      { scope: "space", scopeId: expect.any(String), role: "viewer" },
    ]);
    expect(await access.can(as("paul"), "idea.read", on(t.portail.id))).toBe(true);
    expect(await access.can(as("paul"), "idea.comment", on(t.portail.id))).toBe(false);
    expect(await access.can(as("paul"), "idea.validate", on(t.portail.id))).toBe(false);
    expect(await access.can(as("paul"), "idea.write", on(t.portail.id))).toBe(false);
    expect(await access.can(as("marie"), "idea.comment", on(t.portail.id))).toBe(true);
    expect(await access.can(as("marie"), "idea.validate", on(t.portail.id))).toBe(true);
    // Nothing on the project that was not shared with her.
    expect(await access.can(as("marie"), "idea.read", on(t.autre.id))).toBe(false);
    expect(await access.can(as("paul"), "idea.read", on(t.autre.id))).toBe(false);
  });

  it("follows in real time only the project shared with her, with or without Last-Event-ID", async () => {
    const t = await atelier();
    await arrive(t, t.portail.id, { id: "marie", email: marie.email, company: "Salon Lumière" });
    const stream = async (projectId: string, headers: Record<string, string> = {}) => {
      const response = await t.h.app.fetch(
        new Request(`${PUBLIC_URL}/events?projects=${projectId}`, {
          headers: { "x-test-user": "marie", ...headers },
        }),
      );
      await response.body?.cancel();
      return response.status;
    };
    expect(await stream(t.portail.id)).toBe(200);
    expect(await stream(t.autre.id)).toBe(404);
    expect(await stream(t.autre.id, { "last-event-id": "0" })).toBe(404);
    expect(await stream(t.autre.id, { "last-event-id": "5" })).toBe(404);
    // One of the two not shared: the whole request is refused, as for a project that does not exist.
    const mixed = await t.h.app.fetch(
      new Request(`${PUBLIC_URL}/events?projects=${t.portail.id},${t.autre.id}`, {
        headers: { "x-test-user": "marie" },
      }),
    );
    expect(mixed.status).toBe(404);
    // The agency follows both.
    const awa = await t.h.app.fetch(
      new Request(`${PUBLIC_URL}/events?projects=${t.portail.id},${t.autre.id}`, {
        headers: { "x-test-user": "awa" },
      }),
    );
    expect(awa.status).toBe(200);
    await awa.body?.cancel();
  });
});

const limited = (changes: Partial<Limits>): Limits => ({ ...readLimits({}), ...changes });

describe("a client's invitation is throttled like the team's (KO-304, KO-302)", () => {
  it("lets one address receive a few invitations an hour, whoever invites it", async () => {
    const { h, awa, sami, portail } = await atelier({
      limits: limited({ authEmailAddress: { limit: 2, windowSeconds: 3600 } }),
    });
    const input = { projectId: portail.id, ...marie };
    for (const client of [awa, sami]) {
      const { invitationId } = await client["project-info"].inviteClient(input);
      await awa.team.cancelInvitation({ invitationId: invitationId ?? "" });
    }
    expect(await refusal(awa["project-info"].inviteClient(input))).toBe("kit.error.rateLimited");
    expect(await codeOf(sami["project-info"].inviteClient(input))).toBe("TOO_MANY_REQUESTS");
    expect(h.queuedMail).toHaveLength(2);
    // The refused call made no space, no share and no invitation of its own.
    expect(await db.select().from(invitations)).toHaveLength(2);
  });

  it("shares the organization's daily budget with the team's invitations", async () => {
    const { awa, portail } = await atelier({
      limits: limited({ invitationsPerOrganization: { limit: 2, windowSeconds: 86_400 } }),
    });
    await awa.team.invite({ invitations: [{ email: "karim2@example.com", role: "dev" }] });
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    expect(
      await refusal(
        awa["project-info"].inviteClient({
          projectId: portail.id,
          ...marie,
          email: "paul@salon-lumiere.fr",
        }),
      ),
    ).toBe("kit.error.rateLimited");
  });
});

describe("a client named in the new project window (KO-304, KO-106)", () => {
  const create = async (h: Harness, user: string, input: unknown) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/projects/create`, {
      method: "POST",
      headers: { "x-test-user": user, "content-type": "application/json" },
      body: JSON.stringify({ json: input }),
    });
    // biome-ignore lint/suspicious/noExplicitAny: a test reads whatever the answer holds
    const body = ((await response.json()) as { json: any }).json;
    return { status: response.status, body };
  };

  it("is kept with the creation and invited when the project is made, her step done once the spec is", async () => {
    const { h, awa } = await atelier();
    const made = await create(h, "awa", {
      name: "Nouveau",
      client: { name: "Marie Lefèvre", email: "Marie@Salon-Lumiere.fr", company: "Salon Lumière" },
    });
    expect(made.status).toBe(200);
    const [creation] = await db
      .select()
      .from(projectCreations)
      .where(eq(projectCreations.projectId, made.body.id));
    expect(creation).toMatchObject({
      clientName: "Marie Lefèvre",
      clientEmail: "marie@salon-lumiere.fr",
      clientCompany: "Salon Lumière",
    });
    const [row] = await db.select().from(invitations);
    expect(row).toMatchObject({ email: "marie@salon-lumiere.fr", role: "client" });
    expect(h.queuedMail).toHaveLength(1);
    expect((await awa.projects.people({ projectId: made.body.id })).clients[0]).toMatchObject({
      state: "invited",
      company: "Salon Lumière",
    });
    let status = await awa.projects.creationStatus({ projectId: made.body.id });
    expect(status.client).toEqual({
      name: "Marie Lefèvre",
      email: "marie@salon-lumiere.fr",
      invited: true,
    });
    expect(status.steps.find((step) => step.id === "client")?.state).toBe("waiting");
    await db.update(projectCreations).set({ repository: "done", spec: "done" });
    status = await awa.projects.creationStatus({ projectId: made.body.id });
    expect(status.steps.find((step) => step.id === "client")?.state).toBe("done");
  });

  it("keeps her noted, not invited, when her invitation is refused: the project is made all the same", async () => {
    const { h, awa } = await atelier();
    // The address of a colleague of the agency: refused, the project is made anyway.
    const made = await create(h, "awa", {
      name: "Nouveau",
      client: { name: "Moussa", email: "moussa@example.com" },
    });
    expect(made.status).toBe(200);
    expect(await db.select().from(invitations)).toEqual([]);
    const { clients } = await awa.projects.people({ projectId: made.body.id });
    expect(clients).toMatchObject([
      { state: "noted", email: "moussa@example.com", invitationId: null },
    ]);
    expect((await awa.projects.creationStatus({ projectId: made.body.id })).client?.invited).toBe(
      false,
    );
    await db.update(projectCreations).set({ repository: "done", spec: "done" });
    const status = await awa.projects.creationStatus({ projectId: made.body.id });
    // Refused, she stays noted: the step is done with a note, it does not wait forever.
    expect(status.steps.find((step) => step.id === "client")?.state).toBe("done");
    expect(status.client?.invited).toBe(false);
  });

  it("gives a client named without a company a Client space of her own", async () => {
    const { h } = await atelier();
    await create(h, "awa", {
      name: "Nouveau",
      client: { name: "Marie", email: "marie@gmail.com" },
    });
    const [own] = await spacesOf(clientSpace.id);
    expect(own).toMatchObject({ name: null, solo: true });
    expect((await db.select().from(projectClientInvitations))[0]?.clientSpaceId).toBe(own?.id);
    const [line] = await db.select().from(projectClientInvitations);
    expect(line?.company).toBeNull();
  });
});
