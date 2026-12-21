import { type Database, invitations } from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deliverMail,
  kitMailOf,
  MAIL_QUEUE,
  type MailJobData,
  type MailQueue,
  mailJobSchema,
  pgBossMailQueue,
  startMailWorker,
} from "../src/index.ts";
import {
  eventually,
  fakeMailServer,
  freshDatabase,
  seedPeople,
  silent,
  TEST_URL,
} from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let boss: PgBoss;

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  await seedPeople(db);
  boss = new PgBoss(TEST_URL);
  boss.on("error", () => undefined);
  await boss.start();
});

afterAll(async () => {
  await boss.stop({ graceful: false });
  await pool.end();
});

describe("delivering an email", () => {
  it("writes it in the language and time zone saved by the person, in the organization's colours", async () => {
    const server = fakeMailServer();
    const deps = { db, transport: server.transport, log: silent };
    const invitation = {
      template: "invitation",
      inviter: "Awa",
      organization: "Atelier Lumière",
      url: "https://koklo.test/?invitation=i1",
      expiresAt: "2026-12-24T23:30:00Z",
    } as const;
    await deliverMail(deps, {
      to: { userId: "moussa" },
      organizationId: "org",
      content: invitation,
    });
    // An address nobody owns yet: the organization's defaults.
    await deliverMail(deps, {
      to: { email: "Lea@Example.com" },
      organizationId: "org",
      content: invitation,
    });
    const [toMoussa, toLea] = server.sent;
    expect(toMoussa).toMatchObject({
      to: "moussa@example.com",
      subject: "Awa invites you to Atelier Lumière on Koklo",
    });
    expect(toMoussa?.text).toContain("24 December 2026 at 23:30");
    expect(toMoussa?.html).toContain("#0b7a53");
    expect(toLea).toMatchObject({
      to: "lea@example.com",
      subject: "Awa vous invite dans Atelier Lumière sur Koklo",
    });
    expect(toLea?.text).toContain("24 décembre 2026 à 23:30");
  });

  it("uses what the request said only when nothing else is known", async () => {
    const server = fakeMailServer();
    const content = {
      template: "signIn",
      url: "https://koklo.test/x",
      expiresInMinutes: 10,
    } as const;
    const deps = { db, transport: server.transport, log: silent };
    await deliverMail(deps, {
      to: { email: "new@example.com" },
      request: { locale: "en-US", timeZone: null },
      content,
    });
    await deliverMail(deps, {
      to: { email: "moussa@example.com" },
      request: { locale: "fr-FR", timeZone: null },
      content,
    });
    expect(server.sent.map((mail) => mail.subject)).toEqual([
      "Your Koklo sign-in link",
      "Your Koklo sign-in link",
    ]);
  });

  it("drops an email whose link has expired or whose person is gone, without retrying", async () => {
    const server = fakeMailServer();
    const deps = {
      db,
      transport: server.transport,
      log: silent,
      now: () => new Date("2026-12-18T00:00:00Z"),
    };
    const content = {
      template: "signIn",
      url: "https://koklo.test/x",
      expiresInMinutes: 10,
    } as const;
    expect(
      await deliverMail(deps, {
        to: { userId: "awa" },
        content,
        validUntil: "2026-12-17T00:00:00Z",
      }),
    ).toBe("dropped");
    expect(await deliverMail(deps, { to: { userId: "erased" }, content })).toBe("dropped");
    expect(server.attempts).toBe(0);
  });
});

describe("what the job accepts and logs", () => {
  it("refuses a notice button that is not an http(s) address", () => {
    const notice = (url: string) => ({
      to: { email: "a@example.com" },
      content: {
        template: "notice",
        subject: { key: "s" },
        body: { key: "b" },
        action: { label: { key: "l" }, url },
      },
    });
    expect(mailJobSchema.safeParse(notice("https://koklo.test/x")).success).toBe(true);
    expect(mailJobSchema.safeParse(notice("javascript:alert(1)")).success).toBe(false);
    expect(mailJobSchema.safeParse(notice("data:text/html,x")).success).toBe(false);
  });

  it("logs a failed send by name and code only, never by its message", async () => {
    const warnings: Record<string, unknown>[] = [];
    const log = {
      ...silent,
      warn: (_: string, fields?: Record<string, unknown>) => void warnings.push(fields ?? {}),
    };
    let work: ((jobs: unknown[]) => Promise<void>) | undefined;
    const boss = {
      createQueue: async () => undefined,
      updateQueue: async () => undefined,
      work: async (_: string, __: unknown, handler: typeof work) => {
        work = handler;
        return "w";
      },
    };
    const transport = {
      enabled: true,
      send: async () => {
        throw Object.assign(new Error("550 rejected awa@example.com"), {
          code: "EENVELOPE",
          responseCode: 550,
        });
      },
    };
    await startMailWorker(boss as never, { db, transport, log });
    const data = {
      to: { userId: "awa" },
      content: { template: "clientCode", organization: "o", code: "1", expiresInMinutes: 5 },
    };
    await expect(work?.([{ id: "j", retryCount: 0, data }])).rejects.toThrow();
    expect(warnings).toEqual([
      { retryCount: 0, errorName: "Error", errorCode: "EENVELOPE", errorResponseCode: 550 },
    ]);
  });

  it("drops an invitation that is no longer pending", async () => {
    const server = fakeMailServer();
    await db.insert(invitations).values({
      id: "i1",
      organizationId: "org",
      email: "lea@example.com",
      status: "pending",
      expiresAt: new Date(Date.now() + 3_600_000),
      inviterId: "awa",
    });
    const deps = { db, transport: server.transport, log: silent };
    const data = {
      to: { email: "lea@example.com" },
      organizationId: "org",
      content: {
        template: "invitation",
        inviter: "Awa",
        organization: "Atelier",
        url: "https://koklo.test/?invitation=i1",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        invitationId: "i1",
      },
    } as const;
    expect(await deliverMail(deps, data)).toBe("sent");
    await db.update(invitations).set({ status: "canceled" }).where(eq(invitations.id, "i1"));
    expect(await deliverMail(deps, data)).toBe("dropped");
    await db.delete(invitations).where(eq(invitations.id, "i1"));
    expect(await deliverMail(deps, data)).toBe("dropped");
    expect(server.sent).toHaveLength(1);
  });
});

describe("acceptance criterion (KO-108): the SMTP server is down", () => {
  it("retries the email and the action that requested it still succeeds", async () => {
    const server = fakeMailServer();
    server.down = true;
    const worker = await startMailWorker(boss, {
      db,
      transport: server.transport,
      log: silent,
      // The shipped delays are in minutes; the test waits seconds.
      queue: { retryDelay: 1, retryBackoff: true, retryDelayMax: 2 },
    });
    try {
      // The "action": a request that asks for an email through `ctx.mail`, then returns its result.
      const mail = kitMailOf(pgBossMailQueue(boss));
      const action = async () => {
        await mail.send({
          to: { userId: "awa" },
          organizationId: "org",
          content: {
            template: "signIn",
            url: "https://koklo.test/x",
            code: "123456",
            expiresInMinutes: 15,
          },
        });
        return "done";
      };
      await expect(action()).resolves.toBe("done");

      // The server refuses, the job is tried again...
      await eventually(() => server.attempts >= 2);
      expect(server.sent).toEqual([]);
      const [job] = await boss.findJobs<MailJobData>(MAIL_QUEUE);
      expect(job?.state).not.toBe("failed");

      // ... and the email leaves once the server is back.
      server.down = false;
      await eventually(() => server.sent.length === 1);
      expect(server.sent[0]).toMatchObject({
        to: "awa@example.com",
        subject: "Votre lien de connexion à Koklo",
      });
      expect(server.sent[0]?.text).toContain("123 456");
    } finally {
      await boss.offWork(MAIL_QUEUE, { id: worker });
    }
  });

  it("queues the email without touching the mail server", async () => {
    const queued: MailJobData[] = [];
    const queue: MailQueue = { enqueue: async (job) => void queued.push(job) };
    await kitMailOf(queue, { locale: "en-GB", timeZone: "Europe/London" }).send({
      to: { email: "a@example.com" },
      content: {
        template: "clientCode",
        organization: "Atelier Lumière",
        code: "111111",
        expiresInMinutes: 10,
      },
    });
    expect(queued).toHaveLength(1);
    expect(queued[0]?.request).toEqual({ locale: "en-GB", timeZone: "Europe/London" });
    expect(queued[0]?.validUntil).toBeDefined();
  });
});
