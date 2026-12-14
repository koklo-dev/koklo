import type { ActivityEntry } from "@koklo/contract";
import { coreActivity, type Database, users } from "@koklo/db";
import { type Actor, authorMessage, type Formatter, type Translate } from "@koklo/kit";
import { and, desc, eq, getTableColumns, lt } from "drizzle-orm";

/** Whose eyes: the reader's translation (`ctx.t`) and formats in her locale and time zone (`ctx.format`, ADR 0007). */
export interface Reader {
  readonly t: Translate;
  readonly format: Formatter;
}

type Row = typeof coreActivity.$inferSelect & { readonly personName: string | null };

/** Who acted, as the log stored it; `authorMessage` only needs the kind and the door. */
function actorOf(row: Row): Actor {
  if (row.actorKind === "system" || row.userId === null) return { kind: "system" };
  if (row.actorKind === "agent") {
    return { kind: "agent", userId: row.userId, agentId: row.actorId ?? "" };
  }
  if (row.actorKind === "app") return { kind: "app", userId: row.userId, appId: row.actorId ?? "" };
  return { kind: "person", userId: row.userId };
}

/** The author's name is read now, not stored: a person erased since reads "Former member", never an error. */
function authorOf(row: Row, t: Translate): string {
  if (row.actorKind === "system") return t(authorMessage({ kind: "system" }, row.door, ""));
  if (row.userId === null || row.personName === null) return t("kit.actor.formerMember");
  return t(authorMessage(actorOf(row), row.door, row.personName));
}

/**
 * A log entry in the reader's language and time zone (KO-024). The row holds a message key and its parameters only, so
 * Awa's action reads in English for Moussa and in French for her; a key whose module was removed since reads
 * "Action in {module}".
 */
export function activityEntryOf(row: Row, reader: Reader): ActivityEntry {
  const message = { key: row.messageKey, params: row.messageParams };
  return {
    id: row.id,
    operationId: row.operationId,
    door: row.door,
    version: row.version,
    message,
    author: authorOf(row, reader.t),
    text: reader.t(message),
    occurredAt: row.occurredAt.toISOString(),
    when: reader.format.dateTime(row.occurredAt),
  };
}

/**
 * A project's activity log, newest first, `limit` at a time; `before` is the `occurredAt` of the last entry shown. The
 * caller has checked `project.read` on the project (the operation's pre-call checks).
 */
export async function listActivity(
  db: Database,
  scope: { readonly organizationId: string; readonly projectId: string },
  page: { readonly before?: string | undefined; readonly limit: number },
  reader: Reader,
): Promise<{ items: ActivityEntry[]; hasMore: boolean }> {
  const rows = await db
    .select({ ...getTableColumns(coreActivity), personName: users.name })
    .from(coreActivity)
    .leftJoin(users, eq(users.id, coreActivity.userId))
    .where(
      and(
        eq(coreActivity.organizationId, scope.organizationId),
        eq(coreActivity.projectId, scope.projectId),
        page.before ? lt(coreActivity.occurredAt, new Date(page.before)) : undefined,
      ),
    )
    .orderBy(desc(coreActivity.occurredAt), desc(coreActivity.id))
    .limit(page.limit + 1);
  return {
    items: rows.slice(0, page.limit).map((row) => activityEntryOf(row, reader)),
    hasMore: rows.length > page.limit,
  };
}
