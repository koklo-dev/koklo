import { match } from "@formatjs/intl-localematcher";
import { type Database, type Executor, organizations, users } from "@koklo/db";
import {
  interfaceLanguage,
  LOCALES,
  type RequestPreferences,
  type ResolvedPreferences,
  resolvePreferences,
  TIME_ZONE_HEADER,
} from "@koklo/kit";
import { and, eq, isNotNull } from "drizzle-orm";

/**
 * A person's language and time zone on the three doors (ADR 0007, KO-022): each door builds its session with the same
 * resolver, so the screen, an agent over MCP and the Koklo agent see the same `ctx.locale` and `ctx.timeZone` for the
 * same person: her saved values, then her organization's defaults, then what the request says, then `en` and `UTC`.
 */

/** A BCP 47 tag in its canonical form, or undefined when it is not one. */
function canonicalTag(tag: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

/** The languages of an `Accept-Language` header, most wanted first; `*`, invalid tags and `q=0` are dropped. */
export function acceptedLanguages(header: string | null | undefined): string[] {
  if (!header) return [];
  const ranked = header.split(",").flatMap((part, index) => {
    const [range = "", ...parameters] = part.split(";").map((piece) => piece.trim());
    const quality = parameters.find((parameter) => parameter.startsWith("q="));
    const q = quality === undefined ? 1 : Number(quality.slice(2));
    const tag = range === "*" ? undefined : canonicalTag(range);
    return tag && Number.isFinite(q) && q > 0 ? [{ tag, q, index }] : [];
  });
  ranked.sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked.map(({ tag }) => tag);
}

/**
 * The request's locale, negotiated with `@formatjs/intl-localematcher` against the interface languages; the region the
 * browser asked for is kept for formats (`en-US`). Undefined when no wanted language is shipped.
 */
export function negotiateLocale(header: string | null | undefined): string | undefined {
  const requested = acceptedLanguages(header);
  if (requested.length === 0) return undefined;
  const language = match(requested, LOCALES, "", { algorithm: "best fit" });
  if (!language) return undefined;
  return requested.find((tag) => interfaceLanguage(tag) === language) ?? language;
}

/** What a request says about its reader: `Accept-Language` and the time zone the screen sends. Never saved. */
export function requestPreferencesOf(request: Request): RequestPreferences {
  return {
    locale: negotiateLocale(request.headers.get("accept-language")) ?? null,
    timeZone: request.headers.get(TIME_ZONE_HEADER),
  };
}

/** Whose preferences: a person, in her active organization (none yet for a first account). */
export interface PreferencesOwner {
  readonly userId: string;
  readonly organizationId: string | null;
}

export type PreferencesResolver = (
  owner: PreferencesOwner,
  request: RequestPreferences | null,
) => Promise<ResolvedPreferences>;

/** Reads the person's saved values and her organization's defaults on every call: a change applies at once. */
export function preferencesResolverOf(db: Database): PreferencesResolver {
  return async ({ userId, organizationId }, request) => {
    const [[person], [organization]] = await Promise.all([
      db
        .select({
          locale: users.locale,
          formatRegion: users.formatRegion,
          timeZone: users.timeZone,
        })
        .from(users)
        .where(eq(users.id, userId)),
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
  };
}

/**
 * A new organization's defaults are its creator's confirmed language and time zone (KO-022). A creator who has not
 * confirmed yet leaves them empty: detected values are never saved silently.
 */
export async function copyCreatorPreferences(
  db: Executor,
  organization: { readonly id: string; readonly creatorId: string },
): Promise<void> {
  const [creator] = await db
    .select({ locale: users.locale, timeZone: users.timeZone })
    .from(users)
    .where(
      and(eq(users.id, organization.creatorId), isNotNull(users.locale), isNotNull(users.timeZone)),
    );
  if (!creator) return;
  await db
    .update(organizations)
    .set({ defaultLocale: creator.locale, defaultTimeZone: creator.timeZone })
    .where(eq(organizations.id, organization.id));
}
