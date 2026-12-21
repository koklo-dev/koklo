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
import { clientSpace, productSpace } from "@koklo/kit";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAccess } from "../src/access.ts";
import type { Actor } from "../src/deps.ts";
import { PROJECT_MANAGER_ROLES } from "../src/inviter-standing.ts";
import { type Limits, readLimits } from "../src/limits/config.ts";
import { accessPolicyOf } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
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
  const [row] = await db
    .select()
    .from(invitations)
    .where(eq(invitations.email, people[who]?.email ?? `${who}@example.com`));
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
  it("sends the invitation, makes the company's Client space and shares the project with it, granting nothing yet", async () => {
    const { h, awa, portail, product } = await atelier();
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
    const shares = await db.select().from(coreShares);
    expect(shares).toHaveLength(1);
    expect(shares[0]).toMatchObject({
      resourceKind: "project",
      resourceId: portail.id,
      fromSpaceId: product.id,
      toSpaceId: client?.id,
    });
    // Nobody holds a role in the Client space until the invitation is accepted.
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
    await join("karim", "Karim", "org-a", "client");
    const input = { projectId: portail.id, ...marie };
    expect(
      await refusal(awa["project-info"].inviteClient({ ...input, email: "karim@example.com" })),
    ).toBe("kit.error.clientAlreadyMember");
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
    // Still one Client space and one share: the company is the same.
    expect(await spacesOf(clientSpace.id)).toHaveLength(1);
    expect(await db.select().from(coreShares)).toHaveLength(1);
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
    expect((await spacesOf(clientSpace.id)).map((space) => space.name).sort()).toEqual([
      "Autre Salon",
      "Salon Lumière",
      "nina@gmail.com",
      "omar@gmail.com",
    ]);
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

  it("goes with the project: deleting it removes the invitation's side row", async () => {
    const { awa, portail } = await atelier();
    await awa["project-info"].inviteClient({ projectId: portail.id, ...marie });
    await db.delete(projects).where(eq(projects.id, portail.id));
    expect(await db.select().from(projectClientInvitations)).toEqual([]);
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
    await join("karim", "Karim", "org-a", "client");
    const made = await create(h, "awa", {
      name: "Nouveau",
      client: { name: "Karim", email: "karim@example.com" },
    });
    expect(made.status).toBe(200);
    expect(await db.select().from(invitations)).toEqual([]);
    const { clients } = await awa.projects.people({ projectId: made.body.id });
    expect(clients).toMatchObject([
      { state: "noted", email: "karim@example.com", invitationId: null },
    ]);
    expect((await awa.projects.creationStatus({ projectId: made.body.id })).client?.invited).toBe(
      false,
    );
    await db.update(projectCreations).set({ repository: "done", spec: "done" });
    const status = await awa.projects.creationStatus({ projectId: made.body.id });
    expect(status.steps.find((step) => step.id === "client")?.state).toBe("waiting");
  });

  it("gives a client named without a company a Client space of her own", async () => {
    const { h } = await atelier();
    await create(h, "awa", {
      name: "Nouveau",
      client: { name: "Marie", email: "marie@gmail.com" },
    });
    expect((await spacesOf(clientSpace.id)).map((space) => space.name)).toEqual([
      "marie@gmail.com",
    ]);
    const [line] = await db.select().from(projectClientInvitations);
    expect(line?.company).toBeNull();
  });
});
