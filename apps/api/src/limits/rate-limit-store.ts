import { coreRateLimits, type Database } from "@koklo/db";
import { eq, lt, sql } from "drizzle-orm";
import type { RateLimitRule } from "./config.ts";

export interface RateLimitHit {
  readonly allowed: boolean;
  /** Whole seconds until the window ends; 0 when the call is allowed. */
  readonly retryAfterSeconds: number;
}

/**
 * Where rate limit counters live (KO-026): PostgreSQL today, shared by every API process; a Redis or in-memory store
 * can take its place without touching the doors.
 */
export interface RateLimitStore {
  /** Counts one call for the key and says whether it stays within the rule. */
  hit(key: string, rule: RateLimitRule): Promise<RateLimitHit>;
  /** Gives back one call counted for the key, when the work it was counted for was never done. */
  refund(key: string): Promise<void>;
}

/** Counters older than this are deleted now and then, so keys of passing addresses do not pile up. */
const PURGE_AFTER = "1 day";
const PURGE_EVERY_HITS = 1000;

/**
 * Fixed windows in `core_rate_limits`, one atomic upsert per call: the first call of a window resets it, the
 * database clock decides, so API processes with drifting clocks agree.
 */
export function pgRateLimitStore(db: Database): RateLimitStore {
  let hits = 0;
  const purge = () =>
    db
      .delete(coreRateLimits)
      .where(lt(coreRateLimits.windowStartedAt, sql`now() - ${PURGE_AFTER}::interval`))
      .catch(() => undefined);
  return {
    async hit(key, { limit, windowSeconds }) {
      if (limit === 0) return { allowed: true, retryAfterSeconds: 0 };
      hits += 1;
      if (hits % PURGE_EVERY_HITS === 0) void purge();
      const window = sql`make_interval(secs => ${windowSeconds})`;
      const expired = sql`${coreRateLimits.windowStartedAt} <= now() - ${window}`;
      const result = await db.execute<{ hits: number; retry_after: string }>(sql`
        insert into ${coreRateLimits} (key, window_started_at, hits) values (${key}, now(), 1)
        on conflict (key) do update set
          hits = case when ${expired} then 1 else ${coreRateLimits.hits} + 1 end,
          window_started_at = case when ${expired} then now() else ${coreRateLimits.windowStartedAt} end
        returning hits,
          ceil(extract(epoch from (window_started_at + ${window} - now()))) as retry_after
      `);
      const row = result.rows[0];
      if (!row || row.hits <= limit) return { allowed: true, retryAfterSeconds: 0 };
      return { allowed: false, retryAfterSeconds: Math.max(1, Number(row.retry_after)) };
    },
    async refund(key) {
      await db
        .update(coreRateLimits)
        .set({ hits: sql`greatest(${coreRateLimits.hits} - 1, 0)` })
        .where(eq(coreRateLimits.key, key));
    },
  };
}
