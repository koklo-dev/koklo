import { accounts, type Database, invitations, users, verifications } from "@koklo/db";
import type { MailJobData } from "@koklo/mail";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAGIC_LINK_EXPIRES_IN } from "../src/auth.ts";
import { readConfig } from "../src/config.ts";
import { readLimits } from "../src/limits/config.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Sign in with an email link or with GitHub (KO-101): one email holding a link and a 6-digit code, valid 15 minutes and
 * once, the code typed on another device, an instance open to invited people only, and one account per address.
 */

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await pool?.end();
});

type SignInContent = { template: "signIn"; url: string; code?: string; expiresInMinutes: number };

/** What the sign-in email carries, as queued for the worker. */
function lastEmail(h: Harness): { to: string; content: SignInContent } {
  const job = h.queuedMail.at(-1) as MailJobData | undefined;
  if (!job || !("email" in job.to) || job.content.template !== "signIn")
    throw new Error("No sign-in email was queued");
  return { to: job.to.email, content: job.content as SignInContent };
}

async function post(h: Harness, path: string, body: unknown, headers: Record<string, string> = {}) {
  return h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL, ...headers },
      body: JSON.stringify(body),
    }),
  );
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

/** Asks for a link; returns what the email holds. */
async function askForLink(h: Harness, email: string, headers: Record<string, string> = {}) {
  const response = await post(h, "/sign-in/magic-link", { email, callbackURL: "/" }, headers);
  expect(response.status).toBe(200);
  return lastEmail(h).content;
}

/** Opens a link the way a browser does: no cookie yet, redirects not followed. */
const open = (h: Harness, url: string) => h.app.fetch(new Request(url, { redirect: "manual" }));

/** The session a response set, if any: a cookie that Better Auth reads back. */
async function sessionOf(h: Harness, cookie: string): Promise<{ user: { email: string } } | null> {
  if (!cookie) return null;
  const response = await h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth/get-session`, { headers: { cookie } }),
  );
  return (await response.json()) as { user: { email: string } } | null;
}

const countUsers = async () => (await db.select({ id: users.id }).from(users)).length;

describe("one email holds the link and the code, for 15 minutes", () => {
  it("queues a single email with the link and a 6-digit code, both valid 15 minutes", async () => {
    const h = harness(db);
    const before = Date.now();
    const content = await askForLink(h, "Awa@Example.com");

    expect(h.queuedMail).toHaveLength(1);
    expect(h.queuedMail[0]?.to).toEqual({ email: "awa@example.com" });
    expect(content.url).toContain("/api/auth/magic-link/verify?token=");
    expect(content.code).toMatch(/^\d{6}$/);
    expect(content.expiresInMinutes).toBe(15);
    expect(MAGIC_LINK_EXPIRES_IN).toBe(900);

    // The stored link and code both expire 15 minutes after the request, and neither is stored in clear.
    const stored = await db.select().from(verifications);
    expect(stored).toHaveLength(2);
    for (const row of stored) {
      const lifetime = row.expiresAt.getTime() - before;
      expect(lifetime).toBeGreaterThan(899_000);
      expect(lifetime).toBeLessThan(902_000);
      expect(row.identifier).not.toContain(content.code);
      expect(row.value).not.toContain(content.code);
    }
    // The plain-text email the worker writes holds both, the link first.
    const { deliverMail } = await import("@koklo/mail");
    const sent: { text: string }[] = [];
    await deliverMail(
      {
        db,
        transport: { enabled: true, send: async (mail) => void sent.push(mail) },
        log: { debug() {}, info() {}, warn() {}, error() {} },
      },
      h.queuedMail[0] as MailJobData,
    );
    expect(sent[0]?.text.indexOf(content.url)).toBeGreaterThanOrEqual(0);
    // Written in two groups of three, as the board shows it ("271 604").
    expect(sent[0]?.text.replace(/\s/g, "")).toContain(content.code as string);
  });

  it("signs a person without GitHub in with the link, and creates her account on the first time", async () => {
    const h = harness(db);
    const { url } = await askForLink(h, "awa@example.com");
    expect(await countUsers()).toBe(0);

    const opened = await open(h, url);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe(`${PUBLIC_URL}/`);
    const session = await sessionOf(h, cookiesOf(opened));
    expect(session?.user.email).toBe("awa@example.com");
    expect(await countUsers()).toBe(1);
  });

  it("refuses a link used twice, without a session", async () => {
    const h = harness(db);
    const { url } = await askForLink(h, "awa@example.com");
    const first = await open(h, url);
    expect(await sessionOf(h, cookiesOf(first))).not.toBeNull();

    const again = await open(h, url);
    expect(again.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(again.headers.getSetCookie()).toEqual([]);
  });

  it("refuses a link older than 15 minutes, and accepts it just before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T10:00:00Z"));
    const h = harness(db);
    const early = await askForLink(h, "early@example.com");
    const late = await askForLink(h, "late@example.com");

    vi.setSystemTime(new Date("2026-12-17T10:14:50Z"));
    expect(await sessionOf(h, cookiesOf(await open(h, early.url)))).not.toBeNull();

    vi.setSystemTime(new Date("2026-12-17T10:15:01Z"));
    const expired = await open(h, late.url);
    expect(expired.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(expired.headers.getSetCookie()).toEqual([]);
    expect(await countUsers()).toBe(1);
  });
});

describe("the code, typed on another device", () => {
  it("signs in on the computer with the code of the email asked from the phone", async () => {
    const h = harness(db);
    // The phone asks for the link and reads the email there; it never opens the link.
    const { code } = await askForLink(h, "awa@example.com", { "user-agent": "iPhone" });
    const computer = await post(
      h,
      "/sign-in/email-otp",
      { email: "awa@example.com", otp: code },
      { "user-agent": "Desktop Chrome" },
    );
    expect(computer.status).toBe(200);
    const session = await sessionOf(h, cookiesOf(computer));
    expect(session?.user.email).toBe("awa@example.com");
    expect(await countUsers()).toBe(1);
  });

  it("lands in the same account whether she uses the link or the code", async () => {
    const h = harness(db);
    const first = await askForLink(h, "awa@example.com");
    const byLink = await open(h, first.url);
    const second = await askForLink(h, "awa@example.com");
    const byCode = await post(h, "/sign-in/email-otp", {
      email: "awa@example.com",
      otp: second.code,
    });
    expect(byCode.status).toBe(200);
    expect(await countUsers()).toBe(1);
    expect((await sessionOf(h, cookiesOf(byLink)))?.user.email).toBe("awa@example.com");
    expect((await sessionOf(h, cookiesOf(byCode)))?.user.email).toBe("awa@example.com");
  });

  it("works once: the same code is refused the second time", async () => {
    const h = harness(db);
    const { code } = await askForLink(h, "awa@example.com");
    const body = { email: "awa@example.com", otp: code };
    expect((await post(h, "/sign-in/email-otp", body)).status).toBe(200);
    const again = await post(h, "/sign-in/email-otp", body);
    expect(again.status).toBe(400);
    expect(again.headers.getSetCookie()).toEqual([]);
  });

  it("is spent with the link: once one opened a session, the other is refused", async () => {
    const h = harness(db);
    const first = await askForLink(h, "awa@example.com");
    expect((await open(h, first.url)).headers.getSetCookie().length).toBeGreaterThan(0);
    const code = await post(h, "/sign-in/email-otp", { email: "awa@example.com", otp: first.code });
    expect(code.status).toBe(400);

    const second = await askForLink(h, "awa@example.com");
    expect(
      (await post(h, "/sign-in/email-otp", { email: "awa@example.com", otp: second.code })).status,
    ).toBe(200);
    const link = await open(h, second.url);
    expect(link.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(link.headers.getSetCookie()).toEqual([]);
  });

  it("refuses a wrong code, then every code after three mistakes, even the right one", async () => {
    const h = harness(db);
    const { code } = await askForLink(h, "awa@example.com");
    const wrong = code === "000000" ? "111111" : "000000";
    const attempt = (otp: string) =>
      post(h, "/sign-in/email-otp", { email: "awa@example.com", otp });

    const first = await attempt(wrong);
    expect(first.status).toBe(400);
    expect(((await first.json()) as { code: string }).code).toBe("INVALID_OTP");
    expect((await attempt(wrong)).status).toBe(400);
    expect((await attempt(wrong)).status).toBe(400);
    const locked = await attempt(code as string);
    expect(locked.status).toBe(403);
    expect(((await locked.json()) as { code: string }).code).toBe("TOO_MANY_ATTEMPTS");
    expect(locked.headers.getSetCookie()).toEqual([]);
    expect(await countUsers()).toBe(0);
  });

  it("refuses an expired code with its own error", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T10:00:00Z"));
    const h = harness(db);
    const { code } = await askForLink(h, "awa@example.com");
    vi.setSystemTime(new Date("2026-12-17T10:15:01Z"));
    const response = await post(h, "/sign-in/email-otp", { email: "awa@example.com", otp: code });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("OTP_EXPIRED");
    expect(await countUsers()).toBe(0);
  });

  it("does not let a code be asked on its own: only the link's email carries one", async () => {
    const h = harness(db);
    for (const path of [
      "/email-otp/send-verification-otp",
      "/email-otp/check-verification-otp",
      "/email-otp/verify-email",
      "/email-otp/request-password-reset",
    ]) {
      const response = await post(h, path, {
        email: "awa@example.com",
        type: "sign-in",
        otp: "123456",
      });
      expect(response.status, path).toBe(404);
    }
    expect(h.queuedMail).toHaveLength(0);
  });
});

describe("asking again (Renvoyer)", () => {
  it("replaces the code and the older link: only the newest email works", async () => {
    const h = harness(db);
    const first = await askForLink(h, "awa@example.com");
    const second = await askForLink(h, "awa@example.com");
    expect(h.queuedMail).toHaveLength(2);
    expect(second.code).not.toBe(first.code);

    const oldLink = await open(h, first.url);
    expect(oldLink.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(oldLink.headers.getSetCookie()).toEqual([]);
    const oldCode = await post(h, "/sign-in/email-otp", {
      email: "awa@example.com",
      otp: first.code,
    });
    expect(oldCode.status).toBe(400);

    expect((await open(h, second.url)).headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("does not touch another address's link", async () => {
    const h = harness(db);
    const awa = await askForLink(h, "awa@example.com");
    await askForLink(h, "lea@example.com");
    await askForLink(h, "lea@example.com");
    expect((await open(h, awa.url)).headers.getSetCookie().length).toBeGreaterThan(0);
  });
});

describe("KOKLO_SIGNUP=invite-only", () => {
  const databaseUrl = "postgres://localhost/koklo";
  const env = { DATABASE_URL: databaseUrl };

  it("reads the setting, open by default, and refuses another value at startup", () => {
    expect(readConfig(env).signup).toBe("open");
    expect(readConfig({ ...env, KOKLO_SIGNUP: "invite-only" }).signup).toBe("invite-only");
    expect(() => readConfig({ ...env, KOKLO_SIGNUP: "closed" })).toThrow("KOKLO_SIGNUP");
  });

  it("answers a disallowed address like an allowed one: same replies after four wrong codes, no email, no account", async () => {
    const h = harness(db, { signup: "invite-only" });
    await seedMember(db, { id: "awa", name: "Awa" }, { id: "atelier", role: "owner" });
    const trace = async (email: string) => {
      const asked = await post(h, "/sign-in/magic-link", { email, callbackURL: "/" });
      const replies = [{ status: asked.status, code: undefined as string | undefined }];
      for (let tries = 0; tries < 4; tries++) {
        const reply = await post(h, "/sign-in/email-otp", { email, otp: "000000" });
        const body = (await reply.json()) as { code?: string };
        replies.push({ status: reply.status, code: body.code });
        expect(reply.headers.getSetCookie()).toEqual([]);
      }
      return replies;
    };

    const known = await trace("awa@example.com");
    const mailForKnown = h.queuedMail.length;
    const stranger = await trace("stranger@example.com");

    // Nothing tells the two apart: the request, then three INVALID_OTP, then TOO_MANY_ATTEMPTS.
    expect(stranger).toEqual(known);
    expect(known.map((reply) => reply.code)).toEqual([
      undefined,
      "INVALID_OTP",
      "INVALID_OTP",
      "INVALID_OTP",
      "TOO_MANY_ATTEMPTS",
    ]);
    // The only difference is the mailbox: the stranger's email was never sent, and no account exists for it.
    expect(mailForKnown).toBe(1);
    expect(h.queuedMail).toHaveLength(1);
    const [account] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, "stranger@example.com"));
    expect(account).toBeUndefined();
  });

  it("limits the emails one address may ask for, allowed or not", async () => {
    const h = harness(db, { signup: "invite-only" });
    const ask = (email: string) => post(h, "/sign-in/magic-link", { email, callbackURL: "/" });
    for (let count = 0; count < 5; count++)
      expect((await ask("stranger@example.com")).status).toBe(200);
    const sixth = await ask("stranger@example.com");
    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(((await sixth.json()) as { key: string }).key).toBe("kit.error.rateLimited");
    expect((await ask("other@example.com")).status).toBe(200);
  });

  it("lets the limit per address be changed or turned off", async () => {
    const base = readLimits({});
    const small = harness(db, {
      limits: { ...base, authEmailAddress: { limit: 1, windowSeconds: 3600 } },
    });
    const ask = (h: typeof small, email: string) =>
      post(h, "/sign-in/magic-link", { email, callbackURL: "/" });
    expect((await ask(small, "one@example.com")).status).toBe(200);
    expect((await ask(small, "one@example.com")).status).toBe(429);
    const off = harness(db, {
      limits: { ...base, authEmailAddress: { limit: 0, windowSeconds: 3600 } },
    });
    for (let count = 0; count < 8; count++)
      expect((await ask(off, "free@example.com")).status).toBe(200);
  });

  it("refuses to create the account even when a link exists for an address with no invitation", async () => {
    // The instance was open when the link was asked, then closed: the account is still refused when it is opened.
    const open_ = harness(db);
    const { url } = await askForLink(open_, "late@example.com");
    const closed = harness(db, { signup: "invite-only" });
    const opened = await open(closed, url);
    expect(opened.headers.get("location")).toContain("error=SIGNUP_CLOSED");
    expect(opened.headers.getSetCookie()).toEqual([]);
    expect(await countUsers()).toBe(0);
  });

  it("lets an invited address in, and a known person; not an expired or cancelled invitation", async () => {
    const h = harness(db, { signup: "invite-only" });
    await seedMember(db, { id: "awa", name: "Awa" }, { id: "atelier", role: "owner" });
    const base = {
      organizationId: "atelier",
      inviterId: "awa",
      role: "dev",
      status: "pending",
    };
    const day = 86_400_000;
    await db.insert(invitations).values([
      { ...base, id: "i1", email: "Lea@Example.com", expiresAt: new Date(Date.now() + day) },
      { ...base, id: "i2", email: "old@example.com", expiresAt: new Date(Date.now() - day) },
      {
        ...base,
        id: "i3",
        email: "gone@example.com",
        status: "canceled",
        expiresAt: new Date(Date.now() + day),
      },
    ]);

    // Invited: the email goes out, and the link creates the account.
    const lea = await askForLink(h, "lea@example.com");
    expect((await sessionOf(h, cookiesOf(await open(h, lea.url))))?.user.email).toBe(
      "lea@example.com",
    );
    // A person who already has an account keeps signing in.
    const known = await askForLink(h, "awa@example.com");
    expect((await sessionOf(h, cookiesOf(await open(h, known.url))))?.user.email).toBe(
      "awa@example.com",
    );
    // Expired and cancelled invitations are not an entry.
    const before = h.queuedMail.length;
    await post(h, "/sign-in/magic-link", { email: "old@example.com", callbackURL: "/" });
    await post(h, "/sign-in/magic-link", { email: "gone@example.com", callbackURL: "/" });
    expect(h.queuedMail).toHaveLength(before);
    expect(
      (
        await db
          .select({ email: users.email })
          .from(users)
          .where(eq(users.email, "old@example.com"))
      ).length,
    ).toBe(0);
  });
});

/** A GitHub that answers the OAuth exchange of a test: the token, the profile and the addresses. */
function fakeGithub(person: {
  id: number;
  login: string;
  name: string;
  emails: { email: string; primary: boolean; verified: boolean }[];
}) {
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.href === "https://github.com/login/oauth/access_token")
      return Response.json({ access_token: "gho_test", token_type: "bearer", scope: "read:user" });
    if (url.href === "https://api.github.com/user")
      return Response.json({
        id: person.id,
        login: person.login,
        name: person.name,
        email: null,
        avatar_url: "https://avatars.example/a.png",
      });
    if (url.href === "https://api.github.com/user/emails") return Response.json(person.emails);
    return real(input, init);
  });
}

const AWA_ON_GITHUB = {
  id: 11,
  login: "awa",
  name: "Awa",
  emails: [{ email: "awa@example.com", primary: true, verified: true }],
};

const GITHUB = { clientId: "id", clientSecret: "secret" };

/** Starts the sign-in with GitHub, then comes back from it the way GitHub redirects the browser. */
async function viaGithub(
  h: Harness,
  back: { code?: string; error?: string } = { code: "the-code" },
  cookie = "",
) {
  const started = await post(
    h,
    "/sign-in/social",
    { provider: "github", callbackURL: "/", errorCallbackURL: "/" },
    cookie ? { cookie } : {},
  );
  expect(started.status).toBe(200);
  const { url } = (await started.json()) as { url: string };
  expect(url).toContain("https://github.com/login/oauth/authorize");
  const state = new URL(url).searchParams.get("state") as string;
  const params = new URLSearchParams({ state, ...back });
  const returned = await h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth/callback/github?${params}`, {
      redirect: "manual",
      headers: { cookie: [cookiesOf(started), cookie].filter(Boolean).join("; ") },
    }),
  );
  return { authorizeUrl: url, returned, cookies: cookiesOf(returned) };
}

describe("one account per email address (GitHub linking)", () => {
  it("signs in to the account created by email when GitHub's verified address is the same", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    const { url } = await askForLink(h, "awa@example.com");
    const byEmail = await open(h, url);
    const created = await sessionOf(h, cookiesOf(byEmail));
    expect(created?.user.email).toBe("awa@example.com");
    const [awa] = await db.select().from(users);
    expect(await db.select().from(accounts)).toHaveLength(0);

    fakeGithub({
      id: 4242,
      login: "awa-dev",
      name: "Awa D.",
      emails: [
        { email: "AWA@example.com", primary: true, verified: true },
        { email: "other@example.com", primary: false, verified: true },
      ],
    });
    const { returned, cookies } = await viaGithub(h);
    expect(new URL(returned.headers.get("location") as string, PUBLIC_URL).href).toBe(
      `${PUBLIC_URL}/`,
    );
    expect((await sessionOf(h, cookies))?.user.email).toBe("awa@example.com");

    // The same person: no second user, GitHub is now linked to her account.
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
    const linked = await db.select().from(accounts);
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({ providerId: "github", accountId: "4242", userId: awa?.id });
  });

  it("does not link an address GitHub has not verified, and signs nobody in", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    await open(h, (await askForLink(h, "awa@example.com")).url);

    fakeGithub({
      id: 666,
      login: "intruder",
      name: "Intruder",
      emails: [{ email: "awa@example.com", primary: true, verified: false }],
    });
    const { returned, cookies } = await viaGithub(h);
    expect(
      new URL(returned.headers.get("location") as string, PUBLIC_URL).searchParams.get("error"),
    ).toBe("account_not_linked");
    expect(await sessionOf(h, cookies)).toBeNull();
    expect(await db.select().from(accounts)).toHaveLength(0);
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("creates the account of a person who comes with GitHub first, then lets her in by email", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    fakeGithub({
      id: 7,
      login: "lea",
      name: "Léa M.",
      emails: [{ email: "lea@example.com", primary: true, verified: true }],
    });
    const { cookies } = await viaGithub(h);
    expect((await sessionOf(h, cookies))?.user.email).toBe("lea@example.com");

    const { url } = await askForLink(h, "lea@example.com");
    expect((await sessionOf(h, cookiesOf(await open(h, url))))?.user.email).toBe("lea@example.com");
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("on an invite-only instance, GitHub does not create an account for an address nobody invited", async () => {
    const h = harness(db, { githubLogin: GITHUB, signup: "invite-only" });
    fakeGithub({
      id: 9,
      login: "stranger",
      name: "Stranger",
      emails: [{ email: "stranger@example.com", primary: true, verified: true }],
    });
    const { returned, cookies } = await viaGithub(h);
    expect(
      new URL(returned.headers.get("location") as string, PUBLIC_URL).searchParams.get("error"),
    ).toBe("SIGNUP_CLOSED");
    expect(await sessionOf(h, cookies)).toBeNull();
    expect(await countUsers()).toBe(0);
  });

  it("links GitHub from Settings, even under another address, and then signs her in to the same account", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    const byEmail = cookiesOf(await open(h, (await askForLink(h, "awa@example.com")).url));
    fakeGithub({
      id: 31,
      login: "awa-dev",
      name: "Awa",
      emails: [{ email: "awa.dev@elsewhere.com", primary: true, verified: true }],
    });
    // Linking needs the session of the person: someone else's browser cannot attach its GitHub to her.
    const anonymous = await post(h, "/link-social", { provider: "github", callbackURL: "/" });
    expect(anonymous.status).toBe(401);

    const started = await post(
      h,
      "/link-social",
      { provider: "github", callbackURL: "/?w=settings" },
      { cookie: byEmail },
    );
    const { url } = (await started.json()) as { url: string };
    const state = new URL(url).searchParams.get("state") as string;
    const returned = await h.app.fetch(
      new Request(`${PUBLIC_URL}/api/auth/callback/github?code=c&state=${state}`, {
        redirect: "manual",
        headers: { cookie: [cookiesOf(started), byEmail].join("; ") },
      }),
    );
    expect(new URL(returned.headers.get("location") as string, PUBLIC_URL).search).toBe(
      "?w=settings",
    );
    const [awa] = await db.select().from(users);
    expect(await db.select({ userId: accounts.userId }).from(accounts)).toEqual([
      { userId: awa?.id },
    ]);

    // From now on GitHub alone signs her in, in the account created by email: no second account appears.
    const { cookies } = await viaGithub(h);
    expect((await sessionOf(h, cookies))?.user.email).toBe("awa@example.com");
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("unlinks GitHub while email sign-in remains, and keeps her in the same account", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    fakeGithub(AWA_ON_GITHUB);
    const { cookies } = await viaGithub(h);
    const [account] = await db.select().from(accounts);
    const unlinked = await post(
      h,
      "/unlink-account",
      { accountId: account?.id },
      { cookie: cookies },
    );
    expect(unlinked.status).toBe(200);
    expect(await db.select().from(accounts)).toHaveLength(0);
    const { url } = await askForLink(h, "awa@example.com");
    expect((await sessionOf(h, cookiesOf(await open(h, url))))?.user.email).toBe("awa@example.com");
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("refuses to unlink GitHub when it is the only way in (no mail server)", async () => {
    const h = harness(db, { githubLogin: GITHUB, emailSignIn: false });
    fakeGithub(AWA_ON_GITHUB);
    const { cookies } = await viaGithub(h);
    const [account] = await db.select().from(accounts);
    const refused = await post(
      h,
      "/unlink-account",
      { accountId: account?.id },
      { cookie: cookies },
    );
    expect(refused.status).toBe(400);
    expect(await db.select().from(accounts)).toHaveLength(1);
  });
});

describe("GitHub states: cancelled and error", () => {
  it("brings a person who cancels at GitHub back with access_denied and no account", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    const { returned, cookies } = await viaGithub(h, { error: "access_denied" });
    expect(returned.status).toBe(302);
    const back = new URL(returned.headers.get("location") as string, PUBLIC_URL);
    expect(back.origin + back.pathname).toBe(`${PUBLIC_URL}/`);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(await sessionOf(h, cookies)).toBeNull();
    expect(await countUsers()).toBe(0);

    // She can try again: the next attempt starts normally.
    fakeGithub({
      id: 5,
      login: "awa",
      name: "Awa",
      emails: [{ email: "awa@example.com", primary: true, verified: true }],
    });
    expect((await sessionOf(h, (await viaGithub(h)).cookies))?.user.email).toBe("awa@example.com");
  });

  it("brings the person back with an error when GitHub does not answer the exchange", async () => {
    const h = harness(db, { githubLogin: GITHUB });
    vi.stubGlobal("fetch", async () => new Response("bad gateway", { status: 502 }));
    const { returned, cookies } = await viaGithub(h);
    const location = returned.headers.get("location") as string;
    const error = new URL(location, PUBLIC_URL).searchParams.get("error");
    // Neither "cancelled" nor "closed": the screen says GitHub is not answering.
    expect(error).toBe("invalid_code");
    expect(await sessionOf(h, cookies)).toBeNull();
  });
});
