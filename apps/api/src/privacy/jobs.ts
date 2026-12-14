import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { corePrivacyRequests, type Database, organizations, users } from "@koklo/db";
import type { AnyModule } from "@koklo/kit";
import { eq } from "drizzle-orm";
import type { Mailer } from "../auth.ts";
import { emailDate, recipientPreferences, renderEmail } from "../emails.ts";
import { logger } from "../logger.ts";
import { kitMessage } from "../messages.ts";
import { buildOrganizationArchive, buildPersonArchive } from "./archive.ts";
import { erasePerson } from "./erase.ts";

/** The pg-boss queue of GDPR requests (KO-027): one job per request, `{ requestId }`, never a name or an address. */
export const PRIVACY_QUEUE = "core.privacy";

/** How long an export's download link works (seconds): 7 days, then the retention job deletes the archive. */
export const EXPORT_EXPIRES_IN = 604_800;

/** How the operations hand a request to the job: `boss.send(PRIVACY_QUEUE, …)` in the API, a list in tests. */
export interface PrivacyQueue {
  send(request: { readonly requestId: string }): Promise<void>;
}

export interface PrivacyJobDeps {
  readonly db: Database;
  /** The installed modules, whose `privacy` handlers export and erase their data. */
  readonly modules: readonly AnyModule[];
  readonly mailer: Mailer;
  readonly publicUrl: string;
  readonly now?: () => Date;
}

/** The request is not visible yet: its operation's transaction has not committed. pg-boss tries again. */
export class RequestNotCommitted extends Error {
  override readonly name = "RequestNotCommitted";
}

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");

/** True when the token is the one whose hash the request keeps. */
export function tokenMatches(token: string, tokenHash: string | null): boolean {
  if (!tokenHash) return false;
  const given = Buffer.from(sha256(token), "hex");
  const kept = Buffer.from(tokenHash, "hex");
  return given.length === kept.length && timingSafeEqual(given, kept);
}

/** Where the archive is downloaded, signed in as its recipient. */
export const exportUrl = (publicUrl: string, requestId: string, token: string) =>
  `${publicUrl}/api/privacy/exports/${requestId}?token=${token}`;

/**
 * Prepares a GDPR request (KO-027). An export builds its archive, keeps it with the hash of a new token, and emails
 * the link to its recipient in her language; an erasure erases the person. Runs once per request: a request already
 * ready, or gone with its person, is done.
 */
export async function prepareRequest(deps: PrivacyJobDeps, requestId: string): Promise<void> {
  const { db } = deps;
  const [request] = await db
    .select()
    .from(corePrivacyRequests)
    .where(eq(corePrivacyRequests.id, requestId));
  if (!request) throw new RequestNotCommitted(`Privacy request ${requestId} is not visible`);
  if (request.status === "ready") return;
  if (request.kind === "erasure") {
    await erasePerson(db, deps.modules, request.userId);
    logger.info({ requestId }, "person erased");
    return;
  }
  const organizationId = request.organizationId;
  const archive =
    request.kind === "person-export"
      ? await buildPersonArchive(db, deps.modules, request.userId)
      : await buildOrganizationArchive(db, deps.modules, organizationId ?? "");
  const token = randomBytes(32).toString("base64url");
  const now = deps.now?.() ?? new Date();
  const expiresAt = new Date(now.getTime() + EXPORT_EXPIRES_IN * 1000);
  await db
    .update(corePrivacyRequests)
    .set({ status: "ready", archive, tokenHash: sha256(token), expiresAt, readyAt: now })
    .where(eq(corePrivacyRequests.id, requestId));
  const [recipient] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, request.userId));
  if (!recipient) return;
  const preferences = await recipientPreferences(db, {
    email: recipient.email,
    organizationId,
  });
  const url = exportUrl(deps.publicUrl, requestId, token);
  const until = emailDate(expiresAt, preferences);
  if (request.kind === "person-export") {
    const subject = kitMessage("kit.email.dataExport.subject");
    const body = kitMessage("kit.email.dataExport.body", { url, expiresAt: until });
    await deps.mailer.send(renderEmail({ to: recipient.email, subject, body }, preferences));
  } else {
    const [organization] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, organizationId ?? ""));
    const name = organization?.name ?? "";
    const subject = kitMessage("kit.email.organizationExport.subject", { organization: name });
    const body = kitMessage("kit.email.organizationExport.body", {
      organization: name,
      url,
      expiresAt: until,
    });
    await deps.mailer.send(renderEmail({ to: recipient.email, subject, body }, preferences));
  }
  logger.info({ requestId, kind: request.kind }, "privacy export ready");
}

/** The archive behind a download link, for its recipient only, until the link expires. */
export async function downloadableArchive(
  db: Database,
  link: { readonly requestId: string; readonly token: string; readonly userId: string },
  now: Date = new Date(),
): Promise<Record<string, unknown> | undefined> {
  const [request] = await db
    .select()
    .from(corePrivacyRequests)
    .where(eq(corePrivacyRequests.id, link.requestId));
  if (
    !request ||
    request.status !== "ready" ||
    request.userId !== link.userId ||
    !request.expiresAt ||
    request.expiresAt.getTime() <= now.getTime() ||
    !tokenMatches(link.token, request.tokenHash)
  ) {
    return undefined;
  }
  return request.archive ?? undefined;
}
