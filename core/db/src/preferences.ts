import { type RequestPreferences, type ResolvedPreferences, resolvePreferences } from "@koklo/kit";
import { eq } from "drizzle-orm";
import { organizations, users } from "./auth-schema.ts";
import type { Executor } from "./client.ts";

/** Whose preferences: a person, in an organization (none yet for a first account). */
export interface PreferencesOwner {
  readonly userId: string | null;
  readonly organizationId: string | null;
}

/**
 * A person's language and time zone as saved (ADR 0007, KO-022), resolved in the order of `resolvePreferences`: her
 * values, her organization's defaults, the request (when there is one), then `en` and `UTC`. The API's three doors and
 * the worker (subscribers, jobs that target a person, emails) read them the same way, on every call: a change applies
 * at once.
 */
export async function loadPreferences(
  db: Executor,
  { userId, organizationId }: PreferencesOwner,
  request: RequestPreferences | null = null,
): Promise<ResolvedPreferences> {
  const [[person], [organization]] = await Promise.all([
    userId
      ? db
          .select({
            locale: users.locale,
            formatRegion: users.formatRegion,
            timeZone: users.timeZone,
            timeZoneAutomatic: users.timeZoneAutomatic,
          })
          .from(users)
          .where(eq(users.id, userId))
      : Promise.resolve([]),
    organizationId
      ? db
          .select({
            defaultLocale: organizations.defaultLocale,
            defaultTimeZone: organizations.defaultTimeZone,
          })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
      : Promise.resolve([]),
  ]);
  return resolvePreferences({ person, organization, request });
}
