import type { PlatformContract } from "@koklo/contract";
import {
  coreActivity,
  coreRateLimits,
  type Database,
  invitations,
  members,
  sessions,
  users,
} from "@koklo/db";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readLimits } from "../src/limits/config.ts";
import { grantsOfUser } from "./grants.ts";
import {
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  inviteAs,
  PUBLIC_URL,
} from "./helpers.ts";

/**
 * Accepting an invitation (KO-303): `team.acceptInvitation` and `team.declineInvitation` for the person the invitation is
 * written for, and the public page of its link, with real sign-ins (the operations need a browser session).
 */

type Client = ContractRouterClient<PlatformContract>;

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await pool?.end();
});

const post = (h: Harness, path: string, body: unknown, cookie = "") =>
  h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie },
      body: JSON.stringify(body),
    }),
  );

/** Signs in by link, as the screen does, and answers the cookie. */
async function signIn(h: Harness, email: string): Promise<string> {
  await post(h, "/sign-in/magic-link", { email, callbackURL: "/" });
  const link = h.mail
    .filter((mail) => mail.to === email)
    .at(-1)
    ?.text.match(/https?:\/\/\S+/)?.[0];
  const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
  return verified.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
}

function clientOf(h: Harness, cookie: string): Client {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { cookie, origin: PUBLIC_URL },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function keyOf(promise: Promise<unknown>): Promise<string> {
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

const view = async (h: Harness, id: string, headers: Record<string, string> = {}) => {
  const response = await h.app.fetch(
    new Request(`${PUBLIC_URL}/api/invitations/${id}`, { headers }),
  );
  return {
    status: response.status,
    response,
    body: (await response.json()) as Record<string, unknown>,
  };
};

/** Awa owns Atelier and invites Léa as Designer; Léa has an account already or not. */
async function atelier(options: Parameters<typeof harness>[1] = {}) {
  const h = harness(db, options);
  const awaCookie = await signIn(h, "awa@example.com");
  await db.update(users).set({ name: "Awa Diallo" }).where(eq(users.email, "awa@example.com"));
  const created = await createOrganizationAs(h, awaCookie, {
    name: "Atelier Lumière",
    slug: "atelier",
  });
  const organizationId = ((await created.json()) as { id: string }).id;
  const awa = clientOf(h, awaCookie);
  const invite = async (email = "lea@example.com", role = "designer") => {
    const response = await inviteAs(h, awaCookie, [{ email, role }]);
    expect(response.status).toBe(200);
    const [row] = await db.select().from(invitations).where(eq(invitations.email, email));
    return row?.id ?? "";
  };
  return { h, awa, awaCookie, organizationId, invite };
}

const membersOf = (organizationId: string) =>
  db.select().from(members).where(eq(members.organizationId, organizationId));

describe("team.acceptInvitation (KO-303)", () => {
  it("makes the invited person a member with her role, her grants and the organization open on her session", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const cookie = await signIn(h, "lea@example.com");
    const lea = clientOf(h, cookie);
    const arrival = await lea.team.acceptInvitation({ invitationId: id });
    expect(arrival).toEqual({
      organizationId,
      organizationName: "Atelier Lumière",
      role: "designer",
      inviter: "Awa Diallo",
    });
    const [person] = await db.select().from(users).where(eq(users.email, "lea@example.com"));
    const [member] = (await membersOf(organizationId)).filter((m) => m.userId === person?.id);
    expect(member?.role).toBe("designer");
    expect((await grantsOfUser(db, person?.id ?? "")).map((grant) => grant.role)).toEqual([
      "designer",
    ]);
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(row?.status).toBe("accepted");
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, person?.id ?? ""));
    expect(session?.activeOrganizationId).toBe(organizationId);
    // The desktop opens on it, and she is not asked which organization to pick.
    const me = await lea.me.get({});
    expect(me.activeOrganizationId).toBe(organizationId);
    expect(me.organizations).toMatchObject([{ id: organizationId, role: "designer" }]);
    expect(new Date(me.organizations[0]?.joinedAt ?? "").getTime()).toBeGreaterThan(0);
    // The team's activity log holds that she joined, never her address.
    const log = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.organizationId, organizationId));
    expect(JSON.stringify(log)).toContain("invitationAccepted");
    expect(JSON.stringify(log)).not.toContain("lea@example.com");
  });

  it("refuses an expired invitation and creates no member", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    await db
      .update(invitations)
      .set({ expiresAt: new Date("2026-02-02T09:59:00.000Z") })
      .where(eq(invitations.id, id));
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationExpired",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  /** Carl joins as `role` through an invitation of Awa; he then invites Léa as `leaRole`. */
  async function invitedBy(role: "admin" | "owner", leaRole: "designer" | "owner") {
    const ctx = await atelier();
    const carlInvite = await ctx.invite("carl@example.com", role);
    const carlCookie = await signIn(ctx.h, "carl@example.com");
    await clientOf(ctx.h, carlCookie).team.acceptInvitation({ invitationId: carlInvite });
    const response = await inviteAs(ctx.h, carlCookie, [
      { email: "lea@example.com", role: leaRole },
    ]);
    expect(response.status).toBe(200);
    const [row] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.email, "lea@example.com"));
    const [carl] = await db.select().from(users).where(eq(users.email, "carl@example.com"));
    const lea = clientOf(ctx.h, await signIn(ctx.h, "lea@example.com"));
    return { ...ctx, id: row?.id ?? "", carlId: carl?.id ?? "", lea };
  }

  it("refuses an invitation whose inviter was removed, and closes her invitations", async () => {
    const { awa, id, carlId, lea, organizationId } = await invitedBy("admin", "designer");
    await awa.team.removeMember({ userId: carlId });
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationClosed",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  it("refuses an Owner invitation once its inviter is no longer an Owner", async () => {
    const { awa, id, carlId, lea, organizationId } = await invitedBy("owner", "owner");
    await awa.team.changeRole({ userId: carlId, role: "admin" });
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationClosed",
    );
    expect(await membersOf(organizationId)).toHaveLength(2);
  });

  it("closes the invitations of an Admin demoted to a role that cannot invite", async () => {
    const { awa, id, carlId, lea } = await invitedBy("admin", "designer");
    await awa.team.changeRole({ userId: carlId, role: "designer" });
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationClosed",
    );
  });

  it("re-checks the inviter at acceptance, whatever the row says, and the public page agrees", async () => {
    const { h, id, carlId, lea, organizationId } = await invitedBy("owner", "owner");
    // Changed behind the operations' back: the invitation still reads `pending`.
    await db
      .update(members)
      .set({ role: "admin" })
      .where(and(eq(members.organizationId, organizationId), eq(members.userId, carlId)));
    expect((await view(h, id)).body.state).toBe("canceled");
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationInviterGone",
    );
    await db
      .delete(members)
      .where(and(eq(members.organizationId, organizationId), eq(members.userId, carlId)));
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationInviterGone",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  it("refuses a canceled invitation", async () => {
    const { h, awa, organizationId, invite } = await atelier();
    const id = await invite();
    await awa.team.cancelInvitation({ invitationId: id });
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationClosed",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  it("refuses any account but the invited address, and leaves the invitation waiting", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const stranger = clientOf(h, await signIn(h, "stranger@example.com"));
    expect(await keyOf(stranger.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationOtherAddress",
    );
    expect(await keyOf(stranger.team.declineInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationOtherAddress",
    );
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(row?.status).toBe("pending");
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  it("compares addresses without case, and refuses plus-tags and look-alikes", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    // Written with capitals by the person who invited, as typed.
    await db.update(invitations).set({ email: "Lea@Example.com" }).where(eq(invitations.id, id));
    for (const other of ["lea+x@example.com", "l\u0435a@example.com"]) {
      // The session is a real one; the address is set afterwards, since no mail goes to a look-alike.
      const stranger = clientOf(h, await signIn(h, "stranger@example.com"));
      await db.update(users).set({ email: other }).where(eq(users.email, "stranger@example.com"));
      expect(await keyOf(stranger.team.acceptInvitation({ invitationId: id }))).toBe(
        "kit.error.invitationOtherAddress",
      );
      await db.delete(users).where(eq(users.email, other));
    }
    expect(await membersOf(organizationId)).toHaveLength(1);
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe("OK");
    expect(await membersOf(organizationId)).toHaveLength(2);
  });

  it("does not take an address that was never verified for the invited one", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    await db.update(users).set({ emailVerified: false }).where(eq(users.email, "lea@example.com"));
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationUnverified",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
  });

  it("refuses a second acceptance, and two made together give one member", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    await lea.team.acceptInvitation({ invitationId: id });
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationAccepted",
    );
    const second = await atelier2(h, "karim@example.com", id);
    expect(second).toBe("kit.error.invitationOtherAddress");

    const again = await invite("karim@example.com", "dev");
    const karim = clientOf(h, await signIn(h, "karim@example.com"));
    const results = await Promise.all([
      keyOf(karim.team.acceptInvitation({ invitationId: again })),
      keyOf(karim.team.acceptInvitation({ invitationId: again })),
      keyOf(karim.team.acceptInvitation({ invitationId: again })),
    ]);
    expect(results.filter((key) => key === "OK")).toHaveLength(1);
    expect(results.filter((key) => key === "kit.error.invitationAccepted")).toHaveLength(2);
    const karimId = (await db.select().from(users).where(eq(users.email, "karim@example.com")))[0]
      ?.id;
    expect((await membersOf(organizationId)).filter((m) => m.userId === karimId)).toHaveLength(1);
  });

  async function atelier2(h: Harness, email: string, id: string) {
    const other = clientOf(h, await signIn(h, email));
    return keyOf(other.team.acceptInvitation({ invitationId: id }));
  }

  it("never leaves an accepted invitation without a member, whoever wins against a cancel", async () => {
    const { h, awa, organizationId, invite } = await atelier();
    const outcomes = new Set<string>();
    for (let round = 0; round < 12; round += 1) {
      const email = `p${round}@example.com`;
      const id = await invite(email, "dev");
      const person = clientOf(h, await signIn(h, email));
      const [accepted, canceled] = await Promise.all([
        keyOf(person.team.acceptInvitation({ invitationId: id })),
        keyOf(awa.team.cancelInvitation({ invitationId: id })),
      ]);
      const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
      const [user] = await db.select().from(users).where(eq(users.email, email));
      const member = (await membersOf(organizationId)).find((m) => m.userId === user?.id);
      outcomes.add(`${accepted}/${canceled}`);
      if (accepted === "OK") {
        expect(row?.status).toBe("accepted");
        expect(member).toBeDefined();
        expect(canceled).toBe("kit.error.invitationAccepted");
      } else {
        expect(row?.status).toBe("canceled");
        expect(member).toBeUndefined();
        expect(accepted).toBe("kit.error.invitationClosed");
      }
    }
    expect(outcomes.size).toBeGreaterThan(0);
  });

  it("does not let team.invite for the same address slip in beside an acceptance", async () => {
    const { h, awaCookie, organizationId, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    const [accepted, reinvited] = await Promise.all([
      keyOf(lea.team.acceptInvitation({ invitationId: id })),
      inviteAs(h, awaCookie, [{ email: "lea@example.com", role: "admin" }]),
    ]);
    // Either she was in first and the second call is refused (already a member), or the second was refused as a
    // duplicate of the invitation waiting: she ends up a member once, with the role she was invited with.
    expect(accepted).toBe("OK");
    expect(reinvited.status).not.toBe(200);
    const all = await membersOf(organizationId);
    expect(all.filter((m) => m.role === "designer")).toHaveLength(1);
    expect(all.filter((m) => m.role === "admin")).toHaveLength(0);
  });

  it("does not know an id that is no invitation, and refuses an agent or a token", async () => {
    const { h, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    expect(
      await keyOf(
        lea.team.acceptInvitation({ invitationId: "00000000-0000-4000-8000-000000000000" }),
      ),
    ).toBe("kit.error.notFound");
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: "nope" }))).toBe(
      "kit.error.notFound",
    );
    // A call that is not a person at a browser (a local agent over MCP, an app) never joins an organization for her.
    const asAgent = harness(db, {
      as: () => ({
        id: "x",
        name: "x",
        email: "lea@example.com",
        image: null,
        organizationId: null,
        role: null,
      }),
    });
    const noSession = clientOf(asAgent, "");
    expect(await keyOf(noSession.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationScreenOnly",
    );
  });
});

describe("team.declineInvitation (KO-303)", () => {
  it("closes the invitation for good: the link no longer works", async () => {
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    expect(await lea.team.declineInvitation({ invitationId: id })).toEqual({ invitationId: id });
    expect((await view(h, id)).body.state).toBe("canceled");
    expect(await keyOf(lea.team.acceptInvitation({ invitationId: id }))).toBe(
      "kit.error.invitationClosed",
    );
    expect(await membersOf(organizationId)).toHaveLength(1);
    // Refused invitations leave the team's list as canceled ones do.
    expect(
      await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.id, id), eq(invitations.status, "rejected"))),
    ).toHaveLength(1);
  });
});

describe("the page of an invitation's link (KO-303)", () => {
  it("shows the board's lines to whoever holds the id, before any sign-in, and never caches them", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, invite } = await atelier();
    const id = await invite();
    const { body, response } = await view(h, id);
    expect(body).toEqual({
      state: "pending",
      email: "lea@example.com",
      role: "designer",
      organization: { name: "Atelier Lumière", logo: null, logoColor: null },
      inviter: "Awa Diallo",
      expiresAt: "2026-02-09T10:00:00.000Z",
      project: null,
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("says expired without the address, and tells nothing about a canceled, refused, used or unknown invitation", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, awa, invite } = await atelier();
    const expired = await invite("a@example.com");
    const canceled = await invite("b@example.com");
    const used = await invite("c@example.com");
    await awa.team.cancelInvitation({ invitationId: canceled });
    const person = clientOf(h, await signIn(h, "c@example.com"));
    await person.team.acceptInvitation({ invitationId: used });
    vi.setSystemTime(new Date("2026-02-10T10:00:00.000Z"));
    expect((await view(h, expired)).body).toEqual({
      state: "expired",
      email: null,
      role: "designer",
      organization: { name: "Atelier Lumière", logo: null, logoColor: null },
      inviter: "Awa Diallo",
      expiresAt: "2026-02-09T10:00:00.000Z",
      project: null,
    });
    const nothing = {
      email: null,
      role: null,
      organization: null,
      inviter: null,
      expiresAt: null,
      project: null,
    };
    expect((await view(h, canceled)).body).toEqual({ state: "canceled", ...nothing });
    expect((await view(h, used)).body).toEqual({ state: "accepted", ...nothing });
    expect((await view(h, "00000000-0000-4000-8000-000000000000")).body).toEqual({
      state: "unavailable",
      ...nothing,
    });
    expect((await view(h, "not-an-id")).body).toEqual({ state: "unavailable", ...nothing });
  });

  it("does not name an inviter who left the organization", async () => {
    const { h, awa, organizationId, invite } = await atelier();
    const id = await invite();
    const [awaUser] = await db.select().from(users).where(eq(users.email, "awa@example.com"));
    await db.insert(members).values({
      id: "second-owner",
      organizationId,
      userId: (await signUp(h, "zed@example.com")) ?? "",
      role: "owner",
    });
    await db.delete(members).where(eq(members.userId, awaUser?.id ?? ""));
    expect((await view(h, id)).body.inviter).toBeNull();
    void awa;
  });

  async function signUp(h: Harness, email: string) {
    await signIn(h, email);
    return (await db.select().from(users).where(eq(users.email, email)))[0]?.id;
  }

  it("is rate limited per client address, and the limit is not shared between addresses", async () => {
    const limits = { ...readLimits({}), invitationPage: { limit: 3, windowSeconds: 900 } };
    const { h } = await atelier({ limits });
    const id = "00000000-0000-4000-8000-000000000000";
    const from = (address: string) => ({ "x-forwarded-for": address });
    for (let call = 0; call < 3; call += 1) {
      expect((await view(h, id, from("203.0.113.9"))).status).toBe(200);
    }
    const refused = await view(h, id, from("203.0.113.9"));
    expect(refused.status).toBe(429);
    expect(Number(refused.response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await view(h, id, from("203.0.113.10"))).status).toBe(200);
    expect(await db.select().from(coreRateLimits)).not.toHaveLength(0);
  });
});

describe("asking the team for a new invitation (KO-303)", () => {
  const ask = (h: Harness, id: string, headers: Record<string, string> = {}) =>
    h.app.fetch(
      new Request(`${PUBLIC_URL}/api/invitations/${id}/ask`, { method: "POST", headers }),
    );

  it("mails the person who invited, once an hour, and sends the same answer whatever the id", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, invite } = await atelier();
    const id = await invite();
    const before = h.queuedMail.length;
    // Still valid: nothing to ask.
    expect((await ask(h, id)).status).toBe(200);
    expect(h.queuedMail).toHaveLength(before);
    vi.setSystemTime(new Date("2026-02-10T10:00:00.000Z"));
    const first = await ask(h, id);
    expect(await first.json()).toEqual({ ok: true });
    const sent = h.queuedMail.slice(before);
    expect(sent).toHaveLength(1);
    const [awaUser] = await db.select().from(users).where(eq(users.email, "awa@example.com"));
    expect(sent[0]).toMatchObject({
      to: { userId: awaUser?.id },
      content: {
        template: "notice",
        subject: { key: "kit.email.invitationAsk.subject", params: { email: "lea@example.com" } },
      },
    });
    // Asked again at once: held back, and the person is told nothing different.
    expect(await (await ask(h, id)).json()).toEqual({ ok: true });
    expect(h.queuedMail.slice(before)).toHaveLength(1);
    vi.setSystemTime(new Date("2026-02-10T11:30:00.000Z"));
    await db.delete(coreRateLimits);
    await ask(h, id);
    expect(h.queuedMail.slice(before)).toHaveLength(2);
    // An id that is none, a canceled or a used invitation: the same answer, no mail.
    for (const other of ["00000000-0000-4000-8000-000000000000", "nope"]) {
      expect(await (await ask(h, other)).json()).toEqual({ ok: true });
    }
    expect(h.queuedMail.slice(before)).toHaveLength(2);
  });

  it("goes to the Owners when the inviter has left, and never to other organizations", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const { h, organizationId, invite } = await atelier();
    const id = await invite();
    const [zed] = await db
      .insert(users)
      .values({ id: "zed", name: "Zed", email: "zed@example.com" })
      .returning();
    await db
      .insert(members)
      .values({ id: "m-zed", organizationId, userId: zed?.id ?? "", role: "owner" });
    const [awaUser] = await db.select().from(users).where(eq(users.email, "awa@example.com"));
    await db.delete(members).where(eq(members.userId, awaUser?.id ?? ""));
    vi.setSystemTime(new Date("2026-02-10T10:00:00.000Z"));
    const before = h.queuedMail.length;
    await ask(h, id);
    expect(h.queuedMail.slice(before).map((job) => job.to)).toEqual([{ userId: "zed" }]);
  });

  it("has its own organization budget: it neither reads nor spends the invitation emails", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const limits = {
      ...readLimits({}),
      invitationsPerOrganization: { limit: 1, windowSeconds: 86_400 },
    };
    const { h, invite } = await atelier({ limits });
    const id = await invite();
    vi.setSystemTime(new Date("2026-02-10T10:00:00.000Z"));
    const before = h.queuedMail.length;
    await ask(h, id);
    expect(h.queuedMail.length).toBeGreaterThan(before);
    const keys = (await db.select().from(coreRateLimits)).map((row) => row.key);
    expect(keys.some((key) => key.startsWith("invitation:ask-organization:"))).toBe(true);
    expect(keys.filter((key) => key.startsWith("invitation:organization:"))).toHaveLength(1);
  });

  it("is limited per client address", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-02T10:00:00.000Z") });
    const limits = {
      ...readLimits({}),
      invitationPage: { limit: 2, windowSeconds: 900 },
    };
    const { h, invite } = await atelier({ limits });
    const id = await invite();
    vi.setSystemTime(new Date("2026-02-10T10:00:00.000Z"));
    expect((await ask(h, id, { "x-forwarded-for": "198.51.100.1" })).status).toBe(200);
    expect((await ask(h, id, { "x-forwarded-for": "198.51.100.1" })).status).toBe(200);
    const refused = await ask(h, id, { "x-forwarded-for": "198.51.100.1" });
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).not.toBeNull();
  });
});

describe("the plugin's own acceptance routes are closed (KO-303)", () => {
  it("answers 404 to accept, reject, get and list", async () => {
    const { h, invite } = await atelier();
    const id = await invite();
    const cookie = await signIn(h, "lea@example.com");
    for (const [path, body] of [
      ["/organization/accept-invitation", { invitationId: id }],
      ["/organization/reject-invitation", { invitationId: id }],
    ] as const) {
      expect((await post(h, path, body, cookie)).status, path).toBe(404);
    }
    for (const path of [
      `/organization/get-invitation?id=${id}`,
      "/organization/list-user-invitations",
    ]) {
      const response = await h.app.fetch(
        new Request(`${PUBLIC_URL}/api/auth${path}`, { headers: { cookie } }),
      );
      expect(response.status, path).toBe(404);
    }
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(row?.status).toBe("pending");
  });
});

describe("signing in from the invitation page (KO-303)", () => {
  it("lets the invited address in on an instance open to invited people only, then accepts", async () => {
    const { organizationId, invite } = await atelier();
    const id = await invite();
    const h = harness(db, { signup: "invite-only" });
    // A stranger cannot create an account; the invited address can.
    expect(
      (await post(h, "/sign-in/magic-link", { email: "nobody@example.com", callbackURL: "/" }))
        .status,
    ).toBe(200);
    expect(h.mail.filter((mail) => mail.to === "nobody@example.com")).toHaveLength(0);
    const lea = clientOf(h, await signIn(h, "lea@example.com"));
    expect((await lea.team.acceptInvitation({ invitationId: id })).role).toBe("designer");
    expect(await membersOf(organizationId)).toHaveLength(2);
  });
});
