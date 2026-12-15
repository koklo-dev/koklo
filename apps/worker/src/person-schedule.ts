import type { PreferencesOwner } from "@koklo/db";
import type { ResolvedPreferences } from "@koklo/kit";
import { calendarDateIn, nextWallClockTime, type WallClockTime } from "@koklo/kit/time";
import type { SendOptions } from "pg-boss";

/**
 * Jobs that target a person at a time of her day (the morning summary at 8:00, KO-023): planned in her time zone, run
 * by pg-boss at the matching instant. Each run plans the next one with `schedulePersonJob` again, so the next run
 * reads the person's time zone anew (she moved, she changed it in Settings) and follows daylight saving time: 8:00 in
 * Paris is 7:00 UTC in winter and 6:00 UTC in summer. pg-boss's cron is not used: it runs one schedule for everyone.
 */
export interface PersonJob<T extends object> {
  readonly queue: string;
  readonly person: { readonly userId: string; readonly organizationId: string | null };
  /** The local time of day, in the person's time zone. */
  readonly at: WallClockTime;
  readonly data: T;
}

export interface PersonScheduleDeps {
  readonly boss: { send(name: string, data: object, options: SendOptions): Promise<string | null> };
  /** The person's resolved language and time zone (`loadPreferences` from `@koklo/db` in the worker). */
  readonly preferences: (owner: PreferencesOwner) => Promise<ResolvedPreferences>;
  readonly now?: () => Date;
}

export interface PlannedRun {
  /** The pg-boss job id, or null when this run was already planned. */
  readonly jobId: string | null;
  readonly startAfter: Date;
  readonly timeZone: string;
}

/** The next run of a job at `at` in `timeZone`, strictly after `now`. */
export function nextRunAt(timeZone: string, at: WallClockTime, now: Date): Date {
  return nextWallClockTime(now, timeZone, at);
}

/**
 * Queues the next run of a person's job at her local time. At most one waiting run per queue, person and local day
 * (`singletonKey`): planning twice does not send the summary twice.
 */
export async function schedulePersonJob<T extends object>(
  deps: PersonScheduleDeps,
  job: PersonJob<T>,
): Promise<PlannedRun> {
  const { timeZone } = await deps.preferences(job.person);
  const startAfter = nextRunAt(timeZone, job.at, deps.now?.() ?? new Date());
  const day = calendarDateIn(startAfter, timeZone);
  const jobId = await deps.boss.send(job.queue, job.data, {
    startAfter,
    singletonKey: `${job.person.userId}:${day}`,
  });
  return { jobId, startAfter, timeZone };
}
