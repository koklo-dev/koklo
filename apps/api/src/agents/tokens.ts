import { createHash, randomBytes } from "node:crypto";
import { coreAgentTokens, type Database, members, users } from "@koklo/db";
import { and, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { OperationSession } from "../operations/invoke.ts";
import { preferencesResolverOf, requestPreferencesOf } from "../preferences.ts";

/** Every token starts with this, so secret scanners and people recognize a Koklo agent token. */
export const TOKEN_PREFIX = "koklo_pat_";
/** How much of the token a list shows: the prefix and four characters. */
const SHOWN_LENGTH = TOKEN_PREFIX.length + 4;
/** `last_used_at` is written at most this often per token, not on every call. */
const TOUCH_EVERY_MS = 60_000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new token: shown once to its person; only its hash and its first characters are kept. */
export function newToken(): {
  readonly token: string;
  readonly hash: string;
  readonly prefix: string;
} {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashToken(token), prefix: token.slice(0, SHOWN_LENGTH) };
}

/** `Authorization: Bearer koklo_pat_…`, or undefined. */
export function bearerOf(request: Request): string | undefined {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1];
}

/** The MCP door's session: a paused agent's (KO-909) says since when and by whom, so its calls are refused. */
export interface AgentSession extends OperationSession {
  readonly paused?: { readonly at: Date; readonly by: string | null };
}

const pauser = alias(users, "pauser");

/**
 * The MCP door's session (KO-004): the agent acts for the token's person, in the token's organization, with that
 * person's permissions and never more, in the token's space only when it has one. A revoked or unknown token, or a
 * person who left the organization, gives no session.
 */
export function agentSessionOf(db: Database) {
  const preferences = preferencesResolverOf(db);
  return async (request: Request): Promise<AgentSession | undefined> => {
    const token = bearerOf(request);
    if (!token?.startsWith(TOKEN_PREFIX)) return undefined;
    const [row] = await db
      .select({
        id: coreAgentTokens.id,
        userId: coreAgentTokens.userId,
        organizationId: coreAgentTokens.organizationId,
        spaceId: coreAgentTokens.spaceId,
        lastUsedAt: coreAgentTokens.lastUsedAt,
        pausedAt: coreAgentTokens.pausedAt,
        pausedBy: pauser.name,
      })
      .from(coreAgentTokens)
      .innerJoin(
        members,
        and(
          eq(members.userId, coreAgentTokens.userId),
          eq(members.organizationId, coreAgentTokens.organizationId),
        ),
      )
      .leftJoin(pauser, eq(pauser.id, coreAgentTokens.pausedBy))
      .where(
        and(eq(coreAgentTokens.tokenHash, hashToken(token)), isNull(coreAgentTokens.revokedAt)),
      );
    if (!row) return undefined;
    const now = new Date();
    // A paused agent's refused calls are no action of its: its last one stays the one before the pause.
    if (
      !row.pausedAt &&
      (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS)
    ) {
      await db
        .update(coreAgentTokens)
        .set({ lastUsedAt: now })
        .where(eq(coreAgentTokens.id, row.id));
    }
    // The token's person's language and time zone (KO-022); the agent's headers come after her organization's.
    const { userId, organizationId } = row;
    const resolved = await preferences({ userId, organizationId }, requestPreferencesOf(request));
    return {
      actor: { kind: "agent", userId, agentId: row.id },
      organizationId,
      ...resolved,
      onlySpaceId: row.spaceId,
      ...(row.pausedAt ? { paused: { at: row.pausedAt, by: row.pausedBy } } : {}),
    };
  };
}
