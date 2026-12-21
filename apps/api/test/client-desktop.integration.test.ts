import type { PlatformContract, Role } from "@koklo/contract";
import {
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  invitations,
  members,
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
 * The desktop of a person on the client side (KO-306): `desktop.get`, and that nothing of the agency comes with it.
 * Atelier: Awa (Owner), Sami (Admin), Moussa (Developer) and two projects, Portail and Autre.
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

async function accept(h: Harness, who: string) {
  const rows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.email, people[who]?.email ?? `${who}@example.com`));
  const row = rows.find((candidate) => candidate.status === "pending") ?? rows.at(-1);
  return refusal(clientOf(h, who).team.acceptInvitation({ invitationId: row?.id ?? "" }));
}

/** Marie is invited to Portail, arrives, and is the person of the tests. */
async function arrived() {
  const world = await atelier();
  await world.awa["project-info"].inviteClient({ projectId: world.portail.id, ...marie });
  await newcomerAt("marie", "marie@salon-lumiere.fr", "Marie Lefèvre");
  expect(await accept(world.h, "marie")).toBe("OK");
  people.marie = { ...actor("marie", "org-a", "client"), email: "marie@salon-lumiere.fr" };
  return world;
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  for (const key of Object.keys(people)) delete people[key];
});

afterAll(async () => {
  await pool?.end();
});

describe("desktop.get (KO-306)", () => {
  it("gives a client her Client space, its modules and the project shared with it, and nothing else", async () => {
    const { h, portail } = await arrived();
    const desktop = await clientOf(h, "marie").desktop.get({});
    const [space] = await db.select().from(coreSpaces).where(eq(coreSpaces.template, "client"));
    expect(desktop).toEqual({
      kind: "client",
      agency: "org-a",
      spaces: [{ id: space?.id, name: "Salon Lumière" }],
      modules: [...clientSpace.defaultModules].sort(),
      projects: [
        {
          id: portail.id,
          stage: "idea",
          ideaPublishedAt: null,
          contact: { name: "Awa Diallo" },
        },
      ],
    });
  });

  it("tells the stage the project stands at once the idea is published, and when", async () => {
    const { h, portail } = await arrived();
    await db.insert(coreEvents).values({
      organizationId: "org-a",
      projectId: portail.id,
      actorKind: "person",
      userId: "awa",
      name: "idea.published",
      payload: {},
      occurredAt: new Date("2026-02-02T10:00:00Z"),
    });
    const [project] = (await clientOf(h, "marie").desktop.get({})).projects;
    expect(project).toMatchObject({
      stage: "framing",
      ideaPublishedAt: "2026-02-02T10:00:00.000Z",
    });
  });

  it("never shows another company's space, its modules or its projects", async () => {
    const { h, awa, portail, autre } = await arrived();
    await awa["project-info"].inviteClient({
      projectId: autre.id,
      name: "Léo",
      email: "leo@autre.fr",
      company: "Autre Salon",
    });
    await newcomerAt("leo", "leo@autre.fr", "Léo");
    expect(await accept(h, "leo")).toBe("OK");
    people.leo = { ...actor("leo", "org-a", "client"), email: "leo@autre.fr" };
    const [others] = await db.select().from(coreSpaces).where(eq(coreSpaces.name, "Autre Salon"));
    // The other space has one more module: Marie's desktop does not hold it, and Léo's does not hold hers.
    await db.insert(coreSpaceModules).values({
      spaceId: others?.id ?? "",
      organizationId: "org-a",
      moduleId: "tickets",
    });
    const mine = await clientOf(h, "marie").desktop.get({});
    expect(mine.spaces.map((space) => space.name)).toEqual(["Salon Lumière"]);
    expect(mine.modules).not.toContain("tickets");
    expect(mine.projects.map((project) => project.id)).toEqual([portail.id]);
    const his = await clientOf(h, "leo").desktop.get({});
    expect(his.spaces.map((space) => space.name)).toEqual(["Autre Salon"]);
    expect(his.modules).toContain("tickets");
    expect(his.projects.map((project) => project.id)).toEqual([autre.id]);
  });

  it("says nothing of the agency to the agency's people: they have no client desktop", async () => {
    const { as } = await arrived();
    for (const who of ["awa", "sami", "moussa"]) {
      expect(await as(who).desktop.get({})).toEqual({
        kind: "team",
        agency: null,
        spaces: [],
        modules: [],
        projects: [],
      });
    }
  });

  it("holds nothing of the agency in what she reads at sign-in: her organization, her project, no version", async () => {
    const { h, portail } = await arrived();
    const marieCalls = clientOf(h, "marie");
    const me = await marieCalls.me.get({});
    // Her organization only (Bob's is another one), and the one project she may read.
    expect(me.organizations.map((organization) => organization.id)).toEqual(["org-a"]);
    expect(me.organizations[0]).toMatchObject({ role: "client", projectCount: 1 });
    const list = await marieCalls.projects.list({});
    expect(list.map((project) => [project.id, project.version, project.stage])).toEqual([
      [portail.id, null, null],
    ]);
    // The agency's repository is not told to her, however she asks for the project.
    for (const project of [list[0], await marieCalls.projects.get({ projectId: portail.id })]) {
      expect([project?.repoOwner, project?.repoName, project?.branch]).toEqual(["", "", ""]);
    }
  });

  it("refuses her what the agency keeps: its people, its projects' people, its usage, its conflicts and its invitations", async () => {
    const { h, portail, autre } = await arrived();
    const marieCalls = clientOf(h, "marie");
    expect(await codeOf(marieCalls.team.members({}))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.team.summary({}))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.team.roles({}))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.projects.people({ projectId: portail.id }))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.agent.monthlyUsage({}))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.sync.status({ projectId: portail.id }))).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.conflicts.list({ projectId: portail.id }))).toBe("FORBIDDEN");
    expect(
      await codeOf(marieCalls["project-info"].inviteClient({ projectId: portail.id, ...marie })),
    ).toBe("FORBIDDEN");
    expect(await codeOf(marieCalls.team.invite({ invitations: [] } as never))).not.toBe("OK");
    // A project that is not shared with her does not exist for her.
    expect(await codeOf(marieCalls.projects.get({ projectId: autre.id }))).toBe("NOT_FOUND");
    expect(await codeOf(marieCalls.sync.status({ projectId: autre.id }))).toBe("NOT_FOUND");
  });
});
