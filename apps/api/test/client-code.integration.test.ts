import type { PlatformContract } from "@koklo/contract";
import {
  coreRateLimits,
  type Database,
  invitations,
  members,
  projects,
  sessions,
  users,
  verifications,
} from "@koklo/db";
import { productSpace } from "@koklo/kit";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq, like } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hashOfCode } from "../src/auth.ts";
import { readLimits } from "../src/limits/config.ts";
import { defaultSpaceOf } from "../src/spaces.ts";
import {
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  PUBLIC_URL,
} from "./helpers.ts";

/**
 * A client signs in with the code of her invitation (KO-305): the page of the link asks for it (`POST
 * /api/invitations/<id>/code`), Better Auth's email code signs her in (`/sign-in/email-otp`), and the acceptance follows
 * the team's rules (KO-303, KO-304). Atelier: Awa (Owner) invites Marie to the Portail project.
 */

type Client = ContractRouterClient<PlatformContract>;

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

const MARIE = "marie@salon-lumiere.fr";

const post = (h: Harness, path: string, body: unknown, headers: Record<string, string> = {}) =>
  h.app.fetch(
    new Request(`${PUBLIC_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, ...headers },
      body: JSON.stringify(body),
    }),
  );

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

function clientOf(h: Harness, cookie: string): Client {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { cookie, origin: PUBLIC_URL },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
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

/** Awa signs in with the team's link, as the screen does, and answers the cookie. */
async function signInByLink(h: Harness, email: string): Promise<string> {
  await post(h, "/api/auth/sign-in/magic-link", { email, callbackURL: "/" });
  const link = h.mail
    .filter((mail) => mail.to === email)
    .at(-1)
    ?.text.match(/https?:\/\/\S+/)?.[0];
  const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
  return cookieOf(verified);
}

/** The 6-digit code of the last client's code email sent to `email`. */
const lastCodeTo = (h: Harness, email: string) =>
  h.mail
    .filter((mail) => mail.to === email)
    .at(-1)
    ?.text.match(/\b(\d{6})\b/)?.[1] ?? "";

/** Awa owns Atelier Lumière, with a project; she invites Marie (Client) to it. */
async function atelier(options: Parameters<typeof harness>[1] = {}) {
  const h = harness(db, options);
  const awaCookie = await signInByLink(h, "awa@example.com");
  await db.update(users).set({ name: "Awa Diallo" }).where(eq(users.email, "awa@example.com"));
  const created = await createOrganizationAs(h, awaCookie, {
    name: "Atelier Lumière",
    slug: "atelier",
    defaultLocale: "fr",
  });
  const organizationId = ((await created.json()) as { id: string }).id;
  const [awa] = await db.select().from(users).where(eq(users.email, "awa@example.com"));
  const product = await defaultSpaceOf(db, organizationId, productSpace, awa?.id ?? "");
  const [portail] = await db
    .insert(projects)
    .values({
      organizationId,
      spaceId: product.id,
      name: "Portail de réservation",
      repoOwner: "atelier",
      repoName: "portail",
    })
    .returning();
  const [autre] = await db
    .insert(projects)
    .values({
      organizationId,
      spaceId: product.id,
      name: "Autre",
      repoOwner: "atelier",
      repoName: "autre",
    })
    .returning();
  const awaClient = clientOf(h, awaCookie);
  const inviteMarie = async (email = MARIE) => {
    await awaClient["project-info"].inviteClient({
      projectId: portail?.id ?? "",
      name: "Marie Lefèvre",
      email,
      company: "Salon Lumière",
      role: "client",
    });
    const [row] = await db.select().from(invitations).where(eq(invitations.email, email));
    return row?.id ?? "";
  };
  const askCode = (id: string, headers: Record<string, string> = {}) =>
    post(h, `/api/invitations/${id}/code`, {}, headers);
  return { h, awaCookie, awaClient, organizationId, portail, autre, inviteMarie, askCode };
}

const signInWithCode = (h: Harness, email: string, otp: string) =>
  post(h, "/api/auth/sign-in/email-otp", { email, otp });

const codeRows = () =>
  db.select().from(verifications).where(like(verifications.identifier, "sign-in-otp-%"));

describe("the client's invitation email (KO-305)", () => {
  it("is the agency's: about her project, holding no code, no link of the team, and no technical footer", async () => {
    const { h, inviteMarie } = await atelier();
    const id = await inviteMarie();
    const mail = h.mail.find((m) => m.to === MARIE);
    expect(mail?.subject).toBe("Votre projet avec Atelier Lumière : Portail de réservation");
    expect(mail?.text).toContain("Portail de réservation");
    expect(mail?.text).toContain(`${PUBLIC_URL}/invitation/${id}`);
    // No code is in it: it is asked for on the page, and lives 10 minutes.
    expect(mail?.text).not.toMatch(/\b\d{6}\b/);
    // The agency's name is on top; the footer "sent by Koklo to …" is the team's.
    expect(mail?.text).not.toContain("Koklo");
    expect(mail?.html).not.toContain("envoyé par Koklo");
    expect(mail?.html).toContain("Atelier Lumière");
  });

  it("keeps the team's invitation as it was, with its footer", async () => {
    const { h, awaCookie } = await atelier();
    const response = await post(
      h,
      "/rpc/team/invite",
      { json: { invitations: [{ email: "lea@example.com", role: "designer" }] } },
      { cookie: awaCookie },
    );
    expect(response.status).toBe(200);
    const mail = h.mail.find((m) => m.to === "lea@example.com");
    expect(mail?.text).toContain("Koklo");
  });
});

describe("POST /api/invitations/:id/code (KO-305)", () => {
  it("sends a 10-minute code to the invited address, hashed in the database, in the agency's voice", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    h.mail.length = 0;
    const response = await askCode(id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const mail = h.mail.filter((m) => m.to === MARIE);
    expect(mail).toHaveLength(1);
    const code = lastCodeTo(h, MARIE);
    expect(code).toMatch(/^\d{6}$/);
    expect(mail[0]?.subject).toBe(`Votre code de connexion à Atelier Lumière : ${code}`);
    expect(mail[0]?.text).toContain("10 minutes");
    expect(mail[0]?.html).not.toContain("envoyé par Koklo");
    const [row] = await codeRows();
    expect(row?.identifier).toBe(`sign-in-otp-${MARIE}`);
    // Stored hashed and counting its wrong tries: the code is nowhere in the row.
    expect(row?.value).not.toContain(code);
    expect(row?.value).toMatch(/:0$/);
    const lifetime = (row?.expiresAt.getTime() ?? 0) - Date.now();
    expect(lifetime).toBeGreaterThan(590_000);
    expect(lifetime).toBeLessThanOrEqual(600_000);
  });

  it("signs her in with the right code, once: the account is hers, verified, and the code is spent", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const signed = await signInWithCode(h, MARIE, code);
    expect(signed.status).toBe(200);
    const cookie = cookieOf(signed);
    const [marie] = await db.select().from(users).where(eq(users.email, MARIE));
    expect(marie?.emailVerified).toBe(true);
    expect((await clientOf(h, cookie).me.get({})).user.email).toBe(MARIE);
    // Used once: the same code opens nothing the second time, and the row is gone.
    expect(await codeRows()).toHaveLength(0);
    const again = await signInWithCode(h, MARIE, code);
    expect(again.status).toBe(400);
    expect(((await again.json()) as { code: string }).code).toBe("INVALID_OTP");
  });

  it("opens only the address it was sent to: another address cannot use Marie's code", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const other = await signInWithCode(h, "paul@salon-lumiere.fr", code);
    expect(other.status).toBe(400);
    expect(other.headers.getSetCookie()).toEqual([]);
    expect(await db.select().from(users).where(eq(users.email, "paul@salon-lumiere.fr"))).toEqual(
      [],
    );
    // Her code is untouched by that attempt: it still opens her own.
    expect((await signInWithCode(h, MARIE, code)).status).toBe(200);
  });

  it("refuses a wrong code, and after 5 wrong tries even the right one: a new code is needed", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await signInWithCode(h, MARIE, wrong);
      expect(response.status).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe("INVALID_OTP");
    }
    const locked = await signInWithCode(h, MARIE, code);
    expect(locked.status).not.toBe(200);
    expect(locked.headers.getSetCookie()).toEqual([]);
    expect(await db.select().from(sessions)).toHaveLength(1); // Awa's only
    // A new code works: the page lets her ask for one once the minute has passed.
    await db.delete(coreRateLimits).where(like(coreRateLimits.key, "invitation:code-cooldown:%"));
    await askCode(id);
    const fresh = lastCodeTo(h, MARIE);
    expect((await signInWithCode(h, MARIE, fresh)).status).toBe(200);
  });

  it("allows 4 wrong tries and the 5th is the last: the right code still works after 4", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 1; attempt <= 4; attempt += 1) await signInWithCode(h, MARIE, wrong);
    expect((await signInWithCode(h, MARIE, code)).status).toBe(200);
  });

  it("expires after 10 minutes: the code is refused as expired", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    await db
      .update(verifications)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verifications.identifier, `sign-in-otp-${MARIE}`));
    const response = await signInWithCode(h, MARIE, code);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("OTP_EXPIRED");
  });

  it("waits a minute between two codes, and the newer code replaces the older one", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const first = lastCodeTo(h, MARIE);
    const sent = h.mail.length;
    const tooSoon = await askCode(id);
    expect(tooSoon.status).toBe(429);
    expect(Number(tooSoon.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(Number(tooSoon.headers.get("retry-after"))).toBeLessThanOrEqual(60);
    const body = (await tooSoon.json()) as { code: string; key: string };
    expect(body).toMatchObject({ code: "RATE_LIMITED", key: "kit.error.rateLimited" });
    expect(h.mail).toHaveLength(sent);
    await db.delete(coreRateLimits).where(like(coreRateLimits.key, "invitation:code-cooldown:%"));
    expect((await askCode(id)).status).toBe(200);
    const second = lastCodeTo(h, MARIE);
    expect(second).not.toBe(first);
    const stale = await signInWithCode(h, MARIE, first);
    expect(stale.status).toBe(400);
    expect((await signInWithCode(h, MARIE, second)).status).toBe(200);
  });

  it("has its own budget of 5 codes an hour per address, apart from the team's link", async () => {
    const limits = { ...readLimits(), authEmailAddress: { limit: 2, windowSeconds: 3600 } };
    const { h, inviteMarie, askCode } = await atelier({ limits });
    const id = await inviteMarie();
    const spent = async () => {
      await db.delete(coreRateLimits).where(like(coreRateLimits.key, "invitation:code-cooldown:%"));
    };
    // The team's link for the same address spends the team's budget (2 an hour here), not the client's.
    for (let link = 0; link < 3; link += 1) {
      await post(h, "/api/auth/sign-in/magic-link", { email: MARIE, callbackURL: "/" });
    }
    for (let ask = 1; ask <= 5; ask += 1) {
      expect((await askCode(id)).status, `ask ${ask}`).toBe(200);
      await spent();
    }
    const sent = h.mail.length;
    const refused = await askCode(id);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(60);
    expect(h.mail).toHaveLength(sent);
    // The client's counters live under their own keys: the team's key is not one of them.
    const keys = (await db.select().from(coreRateLimits)).map((row) => row.key);
    expect(keys).toContain(`invitation:code-address:${MARIE}`);
    expect(keys.filter((key) => key.startsWith("invitation:code-address:"))).toHaveLength(1);
  });

  it("is not locked by the team's link: asking for a link for her address spends none of her budget", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    for (let link = 0; link < 8; link += 1) {
      await post(h, "/api/auth/sign-in/magic-link", { email: MARIE, callbackURL: "/" });
    }
    expect((await askCode(id)).status).toBe(200);
  });

  it("keeps her pending code when a sign-in link is asked for her address: the link goes out, the code stays hers", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const before = await codeRows();
    const link = await post(h, "/api/auth/sign-in/magic-link", { email: MARIE, callbackURL: "/" });
    expect(link.status).toBe(200);
    // The team's link was sent, without a code of its own; her code row was not replaced or retuned.
    const linkMail = h.mail.filter((m) => m.to === MARIE).at(-1);
    expect(linkMail?.text).toMatch(/https?:\/\//);
    expect(linkMail?.text).not.toMatch(/\b\d{6}\b/);
    const after = await codeRows();
    expect(after.map((row) => [row.value, row.expiresAt.getTime()])).toEqual(
      before.map((row) => [row.value, row.expiresAt.getTime()]),
    );
    expect((await signInWithCode(h, MARIE, code)).status).toBe(200);
  });

  it("tunes only the code just issued, whichever kinds are issued at once for one address", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    for (let round = 0; round < 6; round += 1) {
      await db.delete(coreRateLimits);
      await db.delete(verifications);
      h.mail.length = 0;
      await Promise.all([
        askCode(id),
        post(h, "/api/auth/sign-in/magic-link", { email: MARIE, callbackURL: "/" }),
        askCode(id),
        post(h, "/api/auth/sign-in/magic-link", { email: MARIE, callbackURL: "/" }),
      ]);
      const [row] = await codeRows();
      expect(row).toBeDefined();
      const sentCodes = h.mail
        .filter((m) => m.to === MARIE)
        .map((m) => ({
          code: m.text.match(/\b(\d{6})\b/)?.[1] ?? "",
          client: m.subject.startsWith("Votre code de connexion"),
        }))
        .filter((m) => m.code);
      const owner = sentCodes.find((m) => row?.value.startsWith(`${hashOfCode(m.code)}:`));
      // The one stored code is one that was sent, and carries the rule of its own kind.
      expect(owner, `round ${round}`).toBeDefined();
      const lifetime = (row?.expiresAt.getTime() ?? 0) - Date.now();
      if (owner?.client) {
        expect(row?.value).toMatch(/:0$/);
        expect(lifetime).toBeLessThanOrEqual(600_000);
      } else {
        expect(row?.value).toMatch(/:2$/);
        expect(lifetime).toBeGreaterThan(600_000);
      }
    }
  });

  it("never allows more than 5 tries on a code, even when the wrong ones come at once", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const wrong = code === "000000" ? "111111" : "000000";
    // Bursts of parallel wrong guesses: the count of the stored code never goes past 5, and the guesses that race
    // are refused without being examined, so a burst buys no more tries than one at a time.
    for (let burst = 0; burst < 8; burst += 1) {
      const answers = await Promise.all(
        Array.from({ length: 6 }, () => signInWithCode(h, MARIE, wrong)),
      );
      expect(answers.every((response) => response.status !== 200)).toBe(true);
      const [row] = await codeRows();
      if (!row) break;
      expect(Number(row.value.match(/:(\d+)$/)?.[1])).toBeLessThanOrEqual(5);
    }
    // Her 5 tries spent: the right code opens nothing, and the row is gone.
    expect((await signInWithCode(h, MARIE, code)).status).not.toBe(200);
    expect(await codeRows()).toEqual([]);
  });

  it("allows the 5th try when only 4 wrong ones came at once", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const wrong = code === "000000" ? "111111" : "000000";
    await Promise.all(Array.from({ length: 4 }, () => signInWithCode(h, MARIE, wrong)));
    expect((await signInWithCode(h, MARIE, code)).status).toBe(200);
  });

  it("tells a wrong code how many tries are left, from the server's own count", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const code = lastCodeTo(h, MARIE);
    const wrong = code === "000000" ? "111111" : "000000";
    const left: unknown[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await signInWithCode(h, MARIE, wrong);
      const body = (await response.json()) as { code: string; attemptsLeft?: number };
      expect(body.code).toBe("INVALID_OTP");
      left.push(body.attemptsLeft);
    }
    expect(left).toEqual([4, 3, 2]);
  });

  it("answers a failed send with a translated error and charges nothing: she may ask again at once", async () => {
    let down = false;
    const { h, inviteMarie, askCode } = await atelier({
      refuseMail: (job) => down && job.content.template === "clientCode",
    });
    const id = await inviteMarie();
    h.mail.length = 0;
    down = true;
    const failed = await askCode(id);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({
      code: "SEND_FAILED",
      key: "kit.error.codeSendFailed",
    });
    expect(failed.headers.get("cache-control")).toBe("no-store");
    expect(h.mail.filter((m) => m.to === MARIE)).toEqual([]);
    const counters = await db
      .select()
      .from(coreRateLimits)
      .where(like(coreRateLimits.key, "invitation:code-%"));
    expect(counters.every((row) => row.hits === 0)).toBe(true);
    down = false;
    expect((await askCode(id)).status).toBe(200);
    expect(lastCodeTo(h, MARIE)).toMatch(/^\d{6}$/);
  });

  it("refuses with no-store and no-referrer on every 429 of the code route", async () => {
    const { h, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    await askCode(id);
    const minute = await askCode(id);
    expect(minute.status).toBe(429);
    expect(minute.headers.get("cache-control")).toBe("no-store");
    expect(minute.headers.get("referrer-policy")).toBe("no-referrer");
    const from = { "x-forwarded-for": "203.0.113.77" };
    const unknown = "9d4ec33e-6a53-4f9f-a5df-8b4a0cb7c1b2";
    let network: Response | undefined;
    for (let ask = 0; ask < 12; ask += 1) network = await askCode(unknown, from);
    expect(network?.status).toBe(429);
    expect(network?.headers.get("cache-control")).toBe("no-store");
    expect(network?.headers.get("referrer-policy")).toBe("no-referrer");
    expect(h.mail.length).toBeGreaterThan(0);
  });

  it("takes the same least time for a real invitation and for an unknown id", async () => {
    const { h, inviteMarie } = await atelier({ codeMinimumMs: 150 });
    const id = await inviteMarie();
    const timed = async (target: string) => {
      const started = Date.now();
      await post(h, `/api/invitations/${target}/code`, {});
      return Date.now() - started;
    };
    expect(await timed("9d4ec33e-6a53-4f9f-a5df-8b4a0cb7c1b2")).toBeGreaterThanOrEqual(145);
    expect(await timed(id)).toBeGreaterThanOrEqual(145);
  });

  it("limits the asks of one network address, whatever the invitation", async () => {
    const { h, askCode } = await atelier();
    const from = { "x-forwarded-for": "203.0.113.9" };
    const unknown = "9d4ec33e-6a53-4f9f-a5df-8b4a0cb7c1b2";
    const statuses: number[] = [];
    for (let ask = 0; ask < 12; ask += 1) statuses.push((await askCode(unknown, from)).status);
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
    // Another address of the network is not held back by it.
    expect((await askCode(unknown, { "x-forwarded-for": "203.0.113.10" })).status).toBe(200);
    expect(h.mail.filter((m) => m.to === MARIE)).toHaveLength(0);
  });

  it("answers the same for what is no client's invitation, and sends nothing", async () => {
    const { h, awaCookie, awaClient, portail, inviteMarie, askCode } = await atelier();
    const id = await inviteMarie();
    // The team's invitation (a designer) signs in with the team's link, not with this code.
    await post(
      h,
      "/rpc/team/invite",
      { json: { invitations: [{ email: "lea@example.com", role: "designer" }] } },
      { cookie: awaCookie },
    );
    const [team] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.email, "lea@example.com"));
    // Canceled and expired ones.
    await awaClient["project-info"].cancelClientInvitation({
      projectId: portail?.id ?? "",
      invitationId: id,
    });
    const expiredId = await inviteMarie("paul@salon-lumiere.fr");
    await db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitations.id, expiredId));
    h.mail.length = 0;
    const answers = [];
    for (const target of [
      "9d4ec33e-6a53-4f9f-a5df-8b4a0cb7c1b2",
      "not-an-id",
      team?.id ?? "",
      id,
      expiredId,
    ]) {
      const response = await askCode(target);
      answers.push([response.status, await response.json()]);
    }
    expect(answers).toEqual(Array(5).fill([200, { ok: true }]));
    expect(h.mail).toEqual([]);
    expect(await codeRows()).toEqual([]);
  });

  it("sends nothing once the inviter has left the right to invite: the link opens nothing", async () => {
    const { h, inviteMarie, askCode, organizationId } = await atelier();
    const id = await inviteMarie();
    await db.update(members).set({ role: "dev" }).where(eq(members.organizationId, organizationId));
    h.mail.length = 0;
    expect((await askCode(id)).status).toBe(200);
    expect(h.mail).toEqual([]);
  });
});

describe("a client signed in with a code (KO-305)", () => {
  async function signedClient() {
    const t = await atelier();
    const id = await t.inviteMarie();
    await t.askCode(id);
    const signed = await signInWithCode(t.h, MARIE, lastCodeTo(t.h, MARIE));
    const cookie = cookieOf(signed);
    return { ...t, id, cookie, marie: clientOf(t.h, cookie) };
  }

  it("is nobody's member until she accepts: signing in with the code joins nothing", async () => {
    const { marie, organizationId } = await signedClient();
    const me = await marie.me.get({});
    expect(me.organizations).toEqual([]);
    const [person] = await db.select().from(users).where(eq(users.email, MARIE));
    const rows = await db
      .select()
      .from(members)
      .where(eq(members.userId, person?.id ?? ""));
    expect(rows).toEqual([]);
    expect(organizationId).not.toBe("");
  });

  it("accepts the invitation of her address, takes the agency's name for her, and sees her project only", async () => {
    const { marie, id, organizationId, portail, autre } = await signedClient();
    const arrival = await marie.team.acceptInvitation({ invitationId: id });
    expect(arrival).toMatchObject({
      organizationId,
      organizationName: "Atelier Lumière",
      role: "client",
    });
    const [person] = await db.select().from(users).where(eq(users.email, MARIE));
    expect(person?.name).toBe("Marie Lefèvre");
    const listed = await marie.projects.list({});
    expect(listed.map((project) => project.id)).toEqual([portail?.id]);
    expect(await codeOf(marie.projects.get({ projectId: autre?.id ?? "" }))).toBe(
      "kit.error.notFound",
    );
  });

  it("cannot accept another address's invitation, whatever the id", async () => {
    const { cookie, h, inviteMarie } = await signedClient();
    const paulId = await inviteMarie("paul@salon-lumiere.fr");
    expect(await codeOf(clientOf(h, cookie).team.acceptInvitation({ invitationId: paulId }))).toBe(
      "kit.error.invitationOtherAddress",
    );
  });

  it("is limited to her Client space: no team, no people, and the plugin's org-wide reads are closed", async () => {
    const { h, marie, id, cookie } = await signedClient();
    await marie.team.acceptInvitation({ invitationId: id });
    expect(await codeOf(marie.team.members({}))).toBe("kit.error.permissionHeldBy");
    for (const path of [
      "/organization/list-members",
      "/organization/get-full-organization",
      "/organization/list-invitations",
      "/organization/get-active-member",
      "/organization/list-roles",
    ]) {
      const response = await h.app.fetch(
        new Request(`${PUBLIC_URL}/api/auth${path}`, {
          headers: { cookie, origin: PUBLIC_URL },
        }),
      );
      expect(response.status, path).toBe(404);
    }
    // Nor the other ways to open a code: the plugin's own email-code routes stay closed.
    for (const path of ["/email-otp/check-verification-otp", "/email-otp/send-verification-otp"]) {
      const response = await post(h, `/api/auth${path}`, {
        email: MARIE,
        type: "sign-in",
        otp: "123456",
      });
      expect(response.status, path).toBe(404);
    }
  });

  it("keeps the team's sign-in code as it was: 3 tries and its own life", async () => {
    const { h } = await atelier();
    await post(h, "/api/auth/sign-in/magic-link", { email: "lea@example.com", callbackURL: "/" });
    const code = lastCodeTo(h, "lea@example.com");
    const [row] = await db
      .select()
      .from(verifications)
      .where(eq(verifications.identifier, "sign-in-otp-lea@example.com"));
    const lifetime = (row?.expiresAt.getTime() ?? 0) - Date.now();
    expect(lifetime).toBeGreaterThan(890_000);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect((await signInWithCode(h, "lea@example.com", wrong)).status).toBe(400);
    }
    expect((await signInWithCode(h, "lea@example.com", code)).status).not.toBe(200);
  });
});
