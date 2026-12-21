import { type Executor, invitations } from "@koklo/db";
import {
  type KitLogger,
  type KitMail,
  type MailMessage,
  type MessageCatalog,
  type RequestPreferences,
  z,
} from "@koklo/kit";
import { eq } from "drizzle-orm";
import type { PgBoss, QueueOptions } from "pg-boss";
import { organizationBrand, recipientOf, recipientPreferences } from "./recipient.ts";
import { renderMail } from "./render.tsx";
import type { MailTransport } from "./transport.ts";

/** The pg-boss queue of emails: one job per email, sent by the worker, never inside a request. */
export const MAIL_QUEUE = "core.mail";

/**
 * Eight tries over about two hours (30 s, 1 min, 2 min, … up to 1 h) cover a mail server that is down for a while.
 * A finished job is deleted after an hour: it holds a sign-in link or code, which must not linger in the database.
 */
export const MAIL_QUEUE_OPTIONS = {
  retryLimit: 8,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 3600,
  expireInSeconds: 120,
  deleteAfterSeconds: 3600,
} as const;

const messageRef = z.object({
  key: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const content = z.discriminatedUnion("template", [
  z.object({
    template: z.literal("signIn"),
    url: z.string(),
    code: z.string().optional(),
    expiresInMinutes: z.number(),
  }),
  z.object({
    template: z.literal("invitation"),
    inviter: z.string(),
    organization: z.string(),
    url: z.string(),
    expiresAt: z.string(),
    /** The invited role, written in the invitee's language (`designer`, `dev`…). */
    role: z.string().optional(),
    /** Checked again when the job runs: a cancelled, accepted or erased invitation is not announced. */
    invitationId: z.string().optional(),
    /** The project a client is invited to follow (the client's email, written for the agency, names it). */
    project: z.string().optional(),
  }),
  z.object({
    template: z.literal("clientCode"),
    organization: z.string(),
    code: z.string(),
    expiresInMinutes: z.number(),
  }),
  z.object({
    template: z.literal("notice"),
    subject: messageRef,
    body: messageRef,
    action: z
      .object({
        label: messageRef,
        // A button leads to a page: never `javascript:` or `data:`, whatever a module passes.
        url: z
          .string()
          .url()
          .refine((url) => /^https?:\/\//i.test(url), "The button's address must be http or https"),
      })
      .optional(),
  }),
]);

/** The data of a mail job: what to say and to whom. Words are written when the job runs, not before. */
export const mailJobSchema = z.object({
  to: z.union([z.object({ userId: z.string() }), z.object({ email: z.string() })]),
  organizationId: z.string().optional(),
  /** What the request behind the email said about its reader, the last resort of the language resolution. */
  request: z.object({ locale: z.string().nullable(), timeZone: z.string().nullable() }).optional(),
  content,
  /** The instant after which the email is useless (its link or code has expired): it is dropped, not sent. */
  validUntil: z.string().optional(),
});

export type MailJobData = z.output<typeof mailJobSchema>;

// The Kit's public types and the job's schema describe the same message: this fails to compile if they drift.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _kitAndJobAgree: Same<MailMessage["content"], MailJobData["content"]> = true;
void _kitAndJobAgree;

/** When the email stops being useful: the end of its code's or link's life. */
function validUntilOf(message: MailMessage, now: Date): string | undefined {
  const { content } = message;
  if (content.template === "invitation") return content.expiresAt;
  if (content.template === "signIn" || content.template === "clientCode") {
    return new Date(now.getTime() + content.expiresInMinutes * 60_000).toISOString();
  }
  return undefined;
}

/** How operations and Better Auth hand an email over: pg-boss in the API, a list in tests. */
export interface MailQueue {
  enqueue(job: MailJobData): Promise<void>;
}

export function mailJobOf(
  message: MailMessage,
  request?: RequestPreferences | null,
  now: Date = new Date(),
): MailJobData {
  const validUntil = validUntilOf(message, now);
  return mailJobSchema.parse({
    to: message.to,
    ...(message.organizationId ? { organizationId: message.organizationId } : {}),
    ...(request ? { request } : {}),
    content: message.content,
    ...(validUntil ? { validUntil } : {}),
  });
}

/** `ctx.mail`: queues the email for the worker and returns, whether or not the mail server is up. */
export function kitMailOf(queue: MailQueue, request?: RequestPreferences | null): KitMail {
  return { send: (message) => queue.enqueue(mailJobOf(message, request)) };
}

/** The queue in pg-boss; the API only ever calls this, the worker sends. */
export function pgBossMailQueue(boss: Pick<PgBoss, "send">): MailQueue {
  return {
    enqueue: async (job) => {
      await boss.send(MAIL_QUEUE, job);
    },
  };
}

/** Creates the queue with its retry policy; the API and the worker both call it, whichever starts first wins. */
export async function createMailQueue(
  boss: Pick<PgBoss, "createQueue" | "updateQueue">,
  /** Tests shorten the delays. */
  overrides: Partial<QueueOptions> = {},
): Promise<void> {
  const options = { ...MAIL_QUEUE_OPTIONS, ...overrides };
  await boss.createQueue(MAIL_QUEUE, options);
  // `createQueue` leaves an existing queue as it is: this applies a changed policy on the next start.
  await boss.updateQueue(MAIL_QUEUE, options);
}

export interface MailDeps {
  readonly db: Executor;
  readonly transport: MailTransport;
  readonly log: KitLogger;
  /** Catalogs of the installed modules, for their `notice` emails. */
  readonly catalogs?: readonly MessageCatalog[];
  readonly now?: () => Date;
}

/**
 * Writes and sends one email. It throws when the mail server does not take it: pg-boss then runs the job again, later.
 * Nothing is retried when there is nothing to send: a person erased since, or a link that has expired.
 */
export async function deliverMail(deps: MailDeps, data: MailJobData): Promise<"sent" | "dropped"> {
  const { db, transport, log } = deps;
  const job = mailJobSchema.parse(data);
  const now = deps.now?.() ?? new Date();
  if (job.validUntil && new Date(job.validUntil).getTime() <= now.getTime()) {
    log.info("Email dropped: it expired before it could be sent", {
      template: job.content.template,
    });
    return "dropped";
  }
  if (job.content.template === "invitation" && job.content.invitationId) {
    const [invitation] = await db
      .select({ status: invitations.status })
      .from(invitations)
      .where(eq(invitations.id, job.content.invitationId));
    if (invitation?.status !== "pending") {
      log.info("Email dropped: the invitation is no longer pending", { template: "invitation" });
      return "dropped";
    }
  }
  const recipient = await recipientOf(db, job.to);
  if (!recipient) {
    log.info("Email dropped: the recipient no longer exists", { template: job.content.template });
    return "dropped";
  }
  const [preferences, brand] = await Promise.all([
    recipientPreferences(db, recipient, job.organizationId, job.request),
    organizationBrand(db, job.organizationId),
  ]);
  const rendered = await renderMail(job.content, {
    email: recipient.email,
    preferences,
    brand,
    ...(deps.catalogs ? { catalogs: deps.catalogs } : {}),
  });
  await transport.send({ to: recipient.email, ...rendered });
  log.info("Email sent", { template: job.content.template, locale: preferences.locale });
  return "sent";
}

/** What may be logged of a failure: never its message, which can hold an address or a fragment of the email. */
function safeErrorFields(error: unknown): Record<string, string | number> {
  if (typeof error !== "object" || error === null) return { errorName: typeof error };
  const { name, code, responseCode } = error as {
    name?: unknown;
    code?: unknown;
    responseCode?: unknown;
  };
  return {
    errorName: typeof name === "string" ? name : "Error",
    ...(typeof code === "string" || typeof code === "number" ? { errorCode: code } : {}),
    ...(typeof responseCode === "number" ? { errorResponseCode: responseCode } : {}),
  };
}

export interface MailWorkerOptions extends MailDeps {
  /** The queue's retry policy; tests shorten the delays. */
  readonly queue?: Partial<QueueOptions>;
  /** Wraps each run, for traces (KO-017). */
  readonly around?: <T>(
    job: { id: string; retryCount: number },
    run: () => Promise<T>,
  ) => Promise<T>;
}

/** Starts the worker that sends the queued emails. A failed send fails the job, and pg-boss retries it. */
export async function startMailWorker(
  boss: Pick<PgBoss, "createQueue" | "updateQueue" | "work">,
  options: MailWorkerOptions,
): Promise<string> {
  await createMailQueue(boss, options.queue);
  return boss.work<MailJobData>(MAIL_QUEUE, { pollingIntervalSeconds: 1 }, async ([job]) => {
    if (!job) return;
    const run = () => deliverMail(options, job.data);
    try {
      await (options.around ? options.around(job, run) : run());
    } catch (error) {
      options.log.warn("Email not sent, it will be tried again", {
        retryCount: job.retryCount,
        ...safeErrorFields(error),
      });
      throw error;
    }
  });
}
