import { type Database, invitations } from "@koklo/db";
import { createTranslator, kitMessages } from "@koklo/kit";
import { deliverMail, kitMailOf, type MailJobData, type MailTransport } from "@koklo/mail";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationContext } from "../src/operations/context.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL } from "./helpers.ts";

/**
 * Emails are queued, never sent inside a request (KO-108): a mail server that is down does not fail the action that
 * asked for the email, and the queued job still holds everything the worker needs to send it later.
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

/** A mail server that refuses every connection, then (once `up`) takes everything. */
function smtp() {
  const server = {
    attempts: 0,
    up: false,
    taken: [] as { to: string; subject: string; text: string }[],
    transport: {
      enabled: true,
      send: async (mail) => {
        server.attempts += 1;
        if (!server.up) throw new Error("connect ECONNREFUSED 127.0.0.1:1025");
        server.taken.push(mail);
      },
    } satisfies MailTransport,
  };
  return server;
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

describe("acceptance criterion (KO-108): the SMTP server is down", () => {
  it("still answers a sign-in request, and the queued email goes out once the server is back", async () => {
    const server = smtp();
    const h = harness(db, { mailTransport: server.transport });
    const response = await post(
      h,
      "/sign-in/magic-link",
      { email: "moussa@example.com", callbackURL: "/" },
      { "accept-language": "en-GB,en;q=0.9" },
    );
    expect(response.status).toBe(200);
    // The request tried nothing against the mail server: the job did (here, the harness plays the worker).
    expect(h.queuedMail).toHaveLength(1);
    expect(h.mail).toEqual([]);

    // The worker's retry, with the job's own data: the browser's language was kept in it.
    server.up = true;
    const [job] = h.queuedMail as [MailJobData];
    expect(job.request?.locale).toBe("en-GB");
    await deliverMail({ db, transport: server.transport, log: silent }, job);
    expect(server.taken).toHaveLength(1);
    expect(server.taken[0]).toMatchObject({
      to: "moussa@example.com",
      subject: "Your Koklo sign-in link",
    });
    expect(server.taken[0]?.text).toMatch(/https?:\/\/\S+\/magic-link\/verify\?token=/);
  });

  it("still creates an invitation when the invitation email cannot leave", async () => {
    const server = smtp();
    const h = harness(db, { mailTransport: server.transport });
    const signIn = async (email: string) => {
      await post(h, "/sign-in/magic-link", { email, name: "Awa", callbackURL: "/" });
      const [job] = h.queuedMail.slice(-1) as [MailJobData & { content: { url: string } }];
      server.up = true;
      await deliverMail({ db, transport: server.transport, log: silent }, job);
      server.up = false;
      const link = server.taken.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
      const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
      return verified.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; ");
    };
    const awa = await signIn("awa@example.com");
    const created = await post(
      h,
      "/organization/create",
      { name: "Atelier", slug: "atelier" },
      { cookie: awa },
    );
    expect(created.status).toBe(200);
    const queued = h.queuedMail.length;

    const invited = await post(
      h,
      "/organization/invite-member",
      { email: "lea@example.com", role: "dev" },
      { cookie: awa },
    );
    expect(invited.status).toBe(200);
    expect(h.queuedMail).toHaveLength(queued + 1);
    expect(h.queuedMail.at(-1)?.content).toMatchObject({ template: "invitation", inviter: "Awa" });
    const rows = await db
      .select()
      .from(invitations)
      .where(eq(invitations.email, "lea@example.com"));
    expect(rows).toHaveLength(1);
  });
});

describe("ctx.mail", () => {
  it("queues the email for the worker, in the language of the person who acted as the last resort", async () => {
    const queued: MailJobData[] = [];
    const ctx = operationContext(
      "example.invite",
      {
        actor: { kind: "person", userId: "awa" },
        organizationId: "org",
        spaceId: null,
        projectId: null,
        locale: "fr-FR",
        timeZone: "Africa/Lome",
      },
      {
        translator: createTranslator([kitMessages]),
        call: () => Promise.reject(new Error("unused")),
        spaces: async () => new Set(),
        mail: kitMailOf(
          { enqueue: async (job) => void queued.push(job) },
          {
            locale: "fr-FR",
            timeZone: "Africa/Lome",
          },
        ),
      },
      db,
    );
    await ctx.mail.send({
      to: { email: "marie@example.com" },
      organizationId: "org",
      content: {
        template: "clientCode",
        organization: "Atelier",
        code: "123456",
        expiresInMinutes: 10,
      },
    });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      to: { email: "marie@example.com" },
      organizationId: "org",
      request: { locale: "fr-FR", timeZone: "Africa/Lome" },
    });
  });
});

const silent = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
