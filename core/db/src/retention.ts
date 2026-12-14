import { and, lt, ne, sql } from "drizzle-orm";
import { invitations, sessions, verifications } from "./auth-schema.ts";
import type { Executor } from "./client.ts";
import { corePrivacyRequests } from "./privacy-schema.ts";

/** How many rows each purge deleted, for the job's log. */
export interface RetentionReport {
  readonly sessions: number;
  readonly emailCodes: number;
  readonly invitations: number;
  readonly privacyRequests: number;
}

/**
 * The daily retention purge (KO-027): what Koklo has no reason to keep once it expired. Expired sessions; expired
 * email codes and sign-in links (Better Auth's `verifications`); invitations past their expiry that were never
 * accepted (they hold the invitee's address); export archives past their link's expiry.
 */
export async function purgeExpired(db: Executor, now: Date = new Date()): Promise<RetentionReport> {
  const count = async (rows: Promise<unknown[]>) => (await rows).length;
  return {
    sessions: await count(
      db.delete(sessions).where(lt(sessions.expiresAt, now)).returning({ id: sessions.id }),
    ),
    emailCodes: await count(
      db
        .delete(verifications)
        .where(lt(verifications.expiresAt, now))
        .returning({ id: verifications.id }),
    ),
    invitations: await count(
      db
        .delete(invitations)
        .where(and(lt(invitations.expiresAt, now), ne(invitations.status, "accepted")))
        .returning({ id: invitations.id }),
    ),
    privacyRequests: await count(
      db
        .delete(corePrivacyRequests)
        .where(
          and(
            sql`${corePrivacyRequests.expiresAt} is not null`,
            lt(corePrivacyRequests.expiresAt, now),
          ),
        )
        .returning({ id: corePrivacyRequests.id }),
    ),
  };
}
