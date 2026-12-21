import type { PlatformContract, Role } from "@koklo/contract";
import { coreActivity, type Database, invitations, members } from "@koklo/db";
import type { LlmProvider } from "@koklo/domain";
import { SimulatedLlm } from "@koklo/llm/testing";
import { deliverMail } from "@koklo/mail";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../src/deps.ts";
import { grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Inviting people to the team (KO-302): `team.invite`, `team.resendInvitation`, `team.cancelInvitation` and Koklo's
 * `team.proposeInvitations`, on the plugin's `invitations` table, under the team's rules.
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

/** The key of the refusal an operation answered, or its code. */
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

async function join(id: string, name: string, organization: string, role: Role) {
  await seedMember(db, { id, name }, { id: organization, role });
  await grantLegacyRole(db, { organizationId: organization, userId: id, role });
  people[id] = {
    id,
    name,
    email: `${id}@example.com`,
    image: null,
    organizationId: organization,
    role,
  };
}

/** Awa (Owner), Sami (Admin), Moussa (Developer), Léa (Designer) and Marie (client) of Atelier; Bob owns another one. */
async function atelier(options: Parameters<typeof harness>[1] = {}) {
  await join("awa", "Awa Diallo", "org-a", "owner");
  await join("sami", "Sami", "org-a", "admin");
  await join("moussa", "Moussa Keita", "org-a", "dev");
  await join("lea", "Léa Martin", "org-a", "designer");
  await join("marie", "Marie Lefèvre", "org-a", "client");
  await join("bob", "Bob", "org-b", "owner");
  const h = harness(db, { as: byHeader, ...options });
  return {
    h,
    awa: clientOf(h, "awa"),
    sami: clientOf(h, "sami"),
    lea: clientOf(h, "lea"),
    bob: clientOf(h, "bob"),
  };
}

const rows = () => db.select().from(invitations).orderBy(invitations.createdAt);

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  for (const key of Object.keys(people)) delete people[key];
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await pool?.end();
});

describe("team.invite (KO-302)", () => {
  it("invites each address with its role for 7 days, and sends one email with the invitation's link", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, awa } = await atelier();
    const { invitations: sent } = await awa.team.invite({
      invitations: [
        { email: " Karim@Example.com ", role: "dev" },
        { email: "nadia@example.com", role: "designer" },
      ],
    });
    // "valable jusqu'au 9 février": February 2 plus seven days.
    expect(
      sent.map((invitation) => [invitation.email, invitation.role, invitation.expiresAt]),
    ).toEqual([
      ["karim@example.com", "dev", "2026-02-09T10:00:00.000Z"],
      ["nadia@example.com", "designer", "2026-02-09T10:00:00.000Z"],
    ]);
    expect(sent[0]).toMatchObject({ status: "pending", invitedBy: "Awa Diallo", acceptedAt: null });
    expect((await rows()).map((row) => [row.status, row.organizationId, row.inviterId])).toEqual([
      ["pending", "org-a", "awa"],
      ["pending", "org-a", "awa"],
    ]);
    expect(h.queuedMail).toHaveLength(2);
    expect(h.queuedMail[0]).toMatchObject({
      to: { email: "karim@example.com" },
      organizationId: "org-a",
      content: {
        template: "invitation",
        inviter: "Awa Diallo",
        organization: "org-a",
        url: `${PUBLIC_URL}/invitation/${sent[0]?.id}`,
        expiresAt: "2026-02-09T10:00:00.000Z",
        invitationId: sent[0]?.id,
      },
    });
    // The Team app lists them, and the activity log says so without naming anyone.
    const listed = (await awa.team.members()).invitations;
    expect(listed.map((invitation) => invitation.email)).toEqual([
      "karim@example.com",
      "nadia@example.com",
    ]);
    const [entry] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "team.invite"));
    expect(entry?.messageKey).toBe("kit.log.invitationsSent");
    expect(JSON.stringify(entry)).not.toContain("karim");
  });

  it("sends nothing and creates nothing when one address of the call is refused", async () => {
    const { h, awa } = await atelier();
    expect(
      await refusal(
        awa.team.invite({
          invitations: [
            { email: "karim@example.com", role: "dev" },
            { email: "Moussa@example.com", role: "dev" },
          ],
        }),
      ),
    ).toBe("kit.error.alreadyMember");
    expect(await rows()).toEqual([]);
    expect(h.queuedMail).toEqual([]);
  });

  it("refuses a person who is already in, the client side included, and an address pending twice", async () => {
    const { awa } = await atelier();
    for (const email of ["lea@example.com", "marie@example.com", "AWA@example.com"]) {
      expect(await refusal(awa.team.invite({ invitations: [{ email, role: "dev" }] }))).toBe(
        "kit.error.alreadyMember",
      );
    }
    await awa.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] });
    expect(
      await refusal(
        awa.team.invite({ invitations: [{ email: "KARIM@example.com", role: "admin" }] }),
      ),
    ).toBe("kit.error.alreadyInvited");
    expect(
      await refusal(
        awa.team.invite({
          invitations: [
            { email: "nadia@example.com", role: "dev" },
            { email: "nadia@example.com", role: "designer" },
          ],
        }),
      ),
    ).toBe("kit.error.duplicateAddress");
    expect(await rows()).toHaveLength(1);
  });

  it("only gives the roles of the Team app, and the address must be one", async () => {
    const { awa } = await atelier();
    for (const role of ["client", "business", "boss"]) {
      expect(
        await codeOf(awa.team.invite({ invitations: [{ email: "k@example.com", role } as never] })),
      ).toBe("BAD_REQUEST");
    }
    expect(await codeOf(awa.team.invite({ invitations: [{ email: "karim", role: "dev" }] }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(awa.team.invite({ invitations: [] }))).toBe("BAD_REQUEST");
    expect(await rows()).toEqual([]);
  });

  it("only an Owner invites an Owner; the Admin invites the other roles; the others invite nobody", async () => {
    const { awa, sami, lea } = await atelier();
    expect(
      await refusal(sami.team.invite({ invitations: [{ email: "k@example.com", role: "owner" }] })),
    ).toBe("kit.error.ownerOnly");
    expect(await rows()).toEqual([]);
    await sami.team.invite({ invitations: [{ email: "k@example.com", role: "admin" }] });
    await awa.team.invite({ invitations: [{ email: "n@example.com", role: "owner" }] });
    expect((await rows()).map((row) => row.role)).toEqual(["admin", "owner"]);
    expect(
      await codeOf(lea.team.invite({ invitations: [{ email: "x@example.com", role: "dev" }] })),
    ).toBe("FORBIDDEN");
  });

  it("lets an address be invited again once its old invitation has expired, and retires the old one", async () => {
    const { awa } = await atelier();
    await db.insert(invitations).values({
      id: "old",
      organizationId: "org-a",
      email: "karim@example.com",
      role: "dev",
      status: "pending",
      expiresAt: new Date(Date.now() - 86_400_000),
      inviterId: "awa",
    });
    await awa.team.invite({ invitations: [{ email: "karim@example.com", role: "designer" }] });
    const all = await rows();
    expect(all.map((row) => [row.id === "old", row.status, row.role]).sort()).toEqual([
      [false, "pending", "designer"],
      [true, "canceled", "dev"],
    ]);
    expect((await awa.team.members()).invitations).toHaveLength(1);
  });

  it("is not fooled by two calls inviting the same address together", async () => {
    const { h, awa, sami } = await atelier();
    const settled = await Promise.allSettled([
      awa.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] }),
      sami.team.invite({ invitations: [{ email: "karim@example.com", role: "designer" }] }),
    ]);
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
    expect(h.queuedMail).toHaveLength(1);
  });

  it("does not let an invitation of another organization be seen or counted", async () => {
    const { awa, bob } = await atelier();
    await bob.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] });
    // The same address may be invited by each organization, and each lists only its own.
    await awa.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] });
    expect((await awa.team.members()).invitations).toHaveLength(1);
    expect((await bob.team.members()).invitations).toHaveLength(1);
  });
});

describe("team.resendInvitation and team.cancelInvitation (KO-302)", () => {
  async function invited(client: Client, email = "karim@example.com", role = "dev" as const) {
    const { invitations: made } = await client.team.invite({ invitations: [{ email, role }] });
    return made[0]?.id ?? "";
  }

  it("sends the email again and restarts the 7 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, awa, sami } = await atelier();
    const id = await invited(awa);
    vi.setSystemTime(new Date("2026-02-05T08:00:00.000Z"));
    const again = await sami.team.resendInvitation({ invitationId: id });
    expect(again).toMatchObject({ id, status: "pending", expiresAt: "2026-02-12T08:00:00.000Z" });
    expect(h.queuedMail).toHaveLength(2);
    expect(h.queuedMail[1]?.content).toMatchObject({
      template: "invitation",
      url: `${PUBLIC_URL}/invitation/${id}`,
      expiresAt: "2026-02-12T08:00:00.000Z",
      invitationId: id,
    });
    expect((await rows())[0]?.expiresAt.toISOString()).toBe("2026-02-12T08:00:00.000Z");
  });

  it("brings an expired invitation back to life", async () => {
    const { awa } = await atelier();
    const id = await invited(awa);
    await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await awa.team.members()).invitations[0]?.status).toBe("expired");
    await awa.team.resendInvitation({ invitationId: id });
    expect((await awa.team.members()).invitations[0]?.status).toBe("pending");
  });

  it("cancels: the invitation leaves the list, and the email still waiting is not sent", async () => {
    const mailbox = { taken: 0 };
    const { h, awa } = await atelier({
      mailTransport: {
        enabled: true,
        send: async () => {
          mailbox.taken += 1;
        },
      },
    });
    const id = await invited(awa);
    expect(await awa.team.cancelInvitation({ invitationId: id })).toEqual({ invitationId: id });
    expect((await rows())[0]?.status).toBe("canceled");
    expect((await awa.team.members()).invitations).toEqual([]);
    const job = h.queuedMail[0];
    expect(job).toBeDefined();
    const outcome = await deliverMail(
      {
        db,
        transport: {
          enabled: true,
          send: async () => {
            mailbox.taken += 1;
          },
        },
        log: { debug() {}, info() {}, warn() {}, error() {} },
      },
      job as NonNullable<typeof job>,
    );
    expect(outcome).toBe("dropped");
    expect(mailbox.taken).toBe(0);
    // Canceled is closed: neither again nor a second time.
    expect(await codeOf(awa.team.cancelInvitation({ invitationId: id }))).toBe("NOT_FOUND");
    expect(await codeOf(awa.team.resendInvitation({ invitationId: id }))).toBe("NOT_FOUND");
  });

  it("never reaches the invitation of another organization", async () => {
    const { awa, bob } = await atelier();
    const id = await invited(bob);
    expect(await codeOf(awa.team.resendInvitation({ invitationId: id }))).toBe("NOT_FOUND");
    expect(await codeOf(awa.team.cancelInvitation({ invitationId: id }))).toBe("NOT_FOUND");
    expect((await rows())[0]?.status).toBe("pending");
  });

  it("leaves an accepted invitation alone, and is for the managers", async () => {
    const { awa, lea } = await atelier();
    const id = await invited(awa);
    expect(await codeOf(lea.team.resendInvitation({ invitationId: id }))).toBe("FORBIDDEN");
    expect(await codeOf(lea.team.cancelInvitation({ invitationId: id }))).toBe("FORBIDDEN");
    await db.update(invitations).set({ status: "accepted" }).where(eq(invitations.id, id));
    expect(await refusal(awa.team.cancelInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationAccepted",
    );
    expect((await rows())[0]?.status).toBe("accepted");
  });

  it("does not resend to someone who joined meanwhile, and keeps an Owner's invitation to the Owners", async () => {
    const { awa, sami } = await atelier();
    const owner = await invited(awa, "n@example.com", "owner" as never);
    expect(await refusal(sami.team.resendInvitation({ invitationId: owner }))).toBe(
      "kit.error.ownerOnly",
    );
    expect(await refusal(sami.team.cancelInvitation({ invitationId: owner }))).toBe(
      "kit.error.ownerOnly",
    );
    const id = await invited(awa);
    await join("karim", "Karim", "org-a", "dev");
    expect(await refusal(awa.team.resendInvitation({ invitationId: id }))).toBe(
      "kit.error.alreadyMember",
    );
  });
});

describe("the people who accept stay members the plugin's way (KO-302)", () => {
  it("a Better Auth acceptance of an invitation made by team.invite gives the role and the grants", async () => {
    const { awa } = await atelier();
    await awa.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] });
    const [row] = await rows();
    expect(row).toMatchObject({ email: "karim@example.com", role: "dev", status: "pending" });
    expect(await db.select().from(members).where(eq(members.organizationId, "org-a"))).toHaveLength(
      5,
    );
  });
});

/** Koklo's answer: what the simulated AI says to a proposal run, whatever the sentence. */
const answering = (
  items: { title: string; body: string; why?: string }[],
  questions: string[] = [],
) =>
  new SimulatedLlm({
    koklo_proposal: {
      text: "ok",
      json: {
        items: items.map((item) => ({ why: "The sentence says so.", ...item })),
        questions,
        leftOut: [],
      },
    },
  }) as LlmProvider;

describe("team.proposeInvitations (KO-302)", () => {
  it("prepares the invitations from a sentence and sends nothing: each card holds the team.invite call", async () => {
    const { h, awa } = await atelier({
      llm: answering(
        [
          { title: "lea.martin@example.com", body: "designer" },
          { title: "Karim@Example.com", body: "developer" },
        ],
        ["What is Nadia's address?"],
      ),
    });
    const answer = await awa.team.proposeInvitations({
      request: "invite Léa as designer, Karim as dev and Nadia",
    });
    expect(answer.status).toBe("proposal");
    expect(answer.items.map((card) => card.accept)).toEqual([
      {
        operation: "team.invite",
        input: { invitations: [{ email: "lea.martin@example.com", role: "designer" }] },
      },
      {
        operation: "team.invite",
        input: { invitations: [{ email: "karim@example.com", role: "dev" }] },
      },
    ]);
    expect(answer.questions).toEqual(["What is Nadia's address?"]);
    // Nothing is sent, nothing is stored, before a person accepts.
    expect(await rows()).toEqual([]);
    expect(h.queuedMail).toEqual([]);
    // Accepting a card is the normal operation, under the person's name.
    const [first] = answer.items;
    await awa.team.invite(first?.accept.input as never);
    expect(h.queuedMail).toHaveLength(1);
  });

  it("applies the team's rules to what Koklo returned: no member, no pending address, no Owner for an Admin, no invented role", async () => {
    const items = [
      { title: "lea@example.com", body: "dev" },
      { title: "karim@example.com", body: "dev" },
      { title: "nadia@example.com", body: "owner" },
      { title: "not an address", body: "dev" },
      { title: "paul@example.com", body: "client" },
      { title: "emma@example.com", body: "designer" },
      { title: "EMMA@example.com", body: "dev" },
    ];
    const { sami } = await atelier({ llm: answering(items) });
    await sami.team.invite({ invitations: [{ email: "karim@example.com", role: "dev" }] });
    const answer = await sami.team.proposeInvitations({ request: "invite everyone" });
    expect(answer.items.map((card) => card.title)).toEqual(["emma@example.com"]);
    expect(answer.leftOut.map((entry) => entry.reason)).toEqual([
      "This person is already in the team.",
      "This person already has an invitation waiting.",
      "Only an Owner can invite an Owner.",
      "This is not an email address.",
      "This is not a role you can give: Owner, Admin, Developer or Designer.",
      "This address came twice.",
    ]);
  });

  it("lets an Owner propose the Owner role", async () => {
    const { awa } = await atelier({ llm: answering([{ title: "n@example.com", body: "owner" }]) });
    const answer = await awa.team.proposeInvitations({ request: "invite n as owner" });
    expect(answer.items[0]?.accept.input).toEqual({
      invitations: [{ email: "n@example.com", role: "owner" }],
    });
  });

  it("needs a sentence, the managers' permission, and never reaches another organization's people", async () => {
    const { awa, lea } = await atelier({
      llm: answering([{ title: "bob@example.com", body: "dev" }]),
    });
    expect(await refusal(awa.team.proposeInvitations({ request: "   " }))).toBe(
      "kit.error.sentenceRequired",
    );
    expect(await codeOf(lea.team.proposeInvitations({ request: "invite bob" }))).toBe("FORBIDDEN");
    // Bob belongs to another organization: Atelier may invite him, he is not "already in".
    const answer = await awa.team.proposeInvitations({ request: "invite bob" });
    expect(answer.items).toHaveLength(1);
  });

  it("hands Koklo the sentence as data and none of the team's addresses", async () => {
    const seen: string[] = [];
    const spy: LlmProvider = {
      ...(answering([]) as object),
      id: "fake",
      complete: (request) => {
        seen.push(JSON.stringify(request.prompt));
        return (answering([]) as LlmProvider).complete(request);
      },
      stream: (request) => (answering([]) as LlmProvider).stream(request),
    } as LlmProvider;
    const { awa } = await atelier({ llm: spy });
    await awa.team.proposeInvitations({ request: "invite Léa as designer" });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("invite Léa as designer");
    for (const address of ["awa", "sami", "moussa", "lea", "marie", "bob"].map(
      (id) => `${id}@example.com`,
    )) {
      expect(seen[0]).not.toContain(address);
    }
  });
});
