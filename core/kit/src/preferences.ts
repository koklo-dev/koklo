/**
 * Where a person's language, formats and time zone come from (ADR 0007, KO-022). The same resolution serves the three
 * doors: the person's own setting, then the organization's default, then what the request says (`Accept-Language`,
 * negotiated by the API; the browser's time zone sent by the screen), then `en` and `UTC`. Detected values are used for the session only:
 * they are saved as the person's choice once she confirms them at onboarding (KO-110).
 */
import { z } from "zod";
import { interfaceLanguage, LOCALES, resolveLocale } from "./i18n.ts";

/** The last step of the time zone resolution. */
export const FALLBACK_TIME_ZONE = "UTC";

/** The header in which the screen (and any client that knows it) sends the browser's IANA time zone. */
export const TIME_ZONE_HEADER = "koklo-time-zone";

let timeZones: ReadonlySet<string> | undefined;

/** An IANA time zone the runtime knows (`Intl.supportedValuesOf("timeZone")`), or `UTC`. */
export function isSupportedTimeZone(value: string | null | undefined): value is string {
  if (!value) return false;
  timeZones ??= new Set(Intl.supportedValuesOf("timeZone"));
  return value === FALLBACK_TIME_ZONE || timeZones.has(value);
}

/** A BCP 47 tag in its canonical form, or undefined when it is not one. */
function canonicalTag(tag: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

/** A locale whose language Koklo ships as an interface language (`fr-TG`, `en-GB`), canonicalized. */
export const localeSchema = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .refine((tag) => interfaceLanguage(tag) !== undefined, {
    message: `The language must be one of: ${LOCALES.join(", ")}`,
  })
  .transform((tag) => canonicalTag(tag) ?? tag);

/** An IANA time zone, checked against `Intl.supportedValuesOf("timeZone")`: `Mars/Olympus` is refused. */
export const timeZoneSchema = z
  .string()
  .trim()
  .refine(isSupportedTimeZone, { message: "Unknown IANA time zone" });

/** A format region: an ISO 3166-1 country code (`FR`), or a UN M.49 area (`419`). */
export const formatRegionSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^(?:[A-Z]{2}|\d{3})$/, { message: "A region is two letters or three digits" });

/** A person's saved choices; null until she confirms them (KO-110). */
export interface PersonPreferences {
  readonly locale: string | null;
  /** Overrides the locale's region for formats: "English, formats: France". */
  readonly formatRegion: string | null;
  readonly timeZone: string | null;
}

/** The organization's defaults, copied from its creator's confirmed values. */
export interface OrganizationDefaults {
  readonly defaultLocale: string | null;
  readonly defaultTimeZone: string | null;
}

/** What a request says about its reader: never saved, only used for the session. */
export interface RequestPreferences {
  /** The locale negotiated from `Accept-Language` against the interface languages (the API does it). */
  readonly locale: string | null;
  /** The browser's time zone, from `koklo-time-zone`. */
  readonly timeZone: string | null;
}

export interface ResolvedPreferences {
  /** BCP 47: the interface language, and the region that drives formats. */
  readonly locale: string;
  /** IANA. */
  readonly timeZone: string;
}

/** The locale with the person's format region, when she chose one: `en-GB` with `FR` gives `en-FR`. */
function withFormatRegion(locale: string, region: string | null | undefined): string {
  if (!region) return locale;
  try {
    return new Intl.Locale(locale, { region }).toString();
  } catch {
    return locale;
  }
}

/**
 * The resolution order of ADR 0007, the same for the three doors: the person, the organization, the request, then
 * `en` and `UTC`. A value that is no longer valid (a language Koklo stopped shipping) is skipped, never an error.
 */
export function resolvePreferences(sources: {
  readonly person?: PersonPreferences | null;
  readonly organization?: OrganizationDefaults | null;
  readonly request?: RequestPreferences | null;
}): ResolvedPreferences {
  const { person, organization, request } = sources;
  const locale = resolveLocale([person?.locale, organization?.defaultLocale, request?.locale]);
  const timeZone =
    [person?.timeZone, organization?.defaultTimeZone, request?.timeZone].find(
      isSupportedTimeZone,
    ) ?? FALLBACK_TIME_ZONE;
  return { locale: withFormatRegion(locale, person?.formatRegion), timeZone };
}
