import { canonicalTimeZone, isSupportedTimeZone } from "@koklo/kit";

/**
 * The time zones a person can pick at onboarding (ADR 0007, KO-110): every IANA zone the browser knows, found by city,
 * country or offset, each with its offset and local time. Built on `Intl` alone: no list to maintain.
 */

export interface ZoneEntry {
  /** IANA identifier, what is stored: `Africa/Lome`. */
  readonly id: string;
  /** The place the zone is named after, with its accents: `Lomé`. */
  readonly city: string;
  /** ISO 3166-1 code of the country the zone belongs to; null when the browser cannot tell. */
  readonly country: string | null;
  /** Minutes east of UTC now (daylight saving included). */
  readonly offset: number;
}

/** Names the IANA identifiers spell without their accents. */
const CITY_NAMES: Readonly<Record<string, string>> = {
  Lome: "Lomé",
  Bogota: "Bogotá",
  Asuncion: "Asunción",
  Curacao: "Curaçao",
  Sao_Paulo: "São Paulo",
  Noumea: "Nouméa",
  Ndjamena: "N’Djamena",
  Reunion: "La Réunion",
  Port_au_Prince: "Port-au-Prince",
  Montreal: "Montréal",
  Ho_Chi_Minh: "Hô Chi Minh-Ville",
  Istanbul: "İstanbul",
  Merida: "Mérida",
  Cancun: "Cancún",
  Belem: "Belém",
  Cuiaba: "Cuiabá",
  Maceio: "Maceió",
  Goiania: "Goiânia",
  Chisinau: "Chișinău",
  // The former spellings some runtimes still list.
  Calcutta: "Kolkata",
  Saigon: "Hô Chi Minh-Ville",
  Kiev: "Kyiv",
  Katmandu: "Kathmandu",
  Rangoon: "Yangon",
};

/**
 * Other names a person types for a zone, by the zone's last identifier part (or the whole identifier): the former or
 * the local spelling of the city, and the French name of cities English names differently. Compared like the city.
 */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  Kolkata: ["Calcutta"],
  Calcutta: ["Calcutta"],
  Kyiv: ["Kiev"],
  Kiev: ["Kiev"],
  Ho_Chi_Minh: ["Saigon"],
  Saigon: ["Saigon", "Ho Chi Minh"],
  Kathmandu: ["Katmandu"],
  Katmandu: ["Katmandu"],
  Yangon: ["Rangoon"],
  Rangoon: ["Rangoon"],
  "America/Toronto": ["Montréal", "Montreal"],
  Brussels: ["Bruxelles"],
  London: ["Londres"],
  Algiers: ["Alger"],
};

/** Lower case, without accents; apostrophes and hyphens are word breaks (`Côte d’Ivoire` is found by `ivoire`). */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’'_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The names a zone is searched under: its city, then its aliases. */
function namesOf(zone: ZoneEntry): string[] {
  const last = zone.id.split("/").pop() ?? zone.id;
  const aliases = [...(ALIASES[zone.id] ?? []), ...(ALIASES[last] ?? [])];
  return [zone.city, ...aliases].map(plain);
}

/** The place a zone is named after: the last part of the identifier, with its accents. */
export function cityOf(zone: string): string {
  const last = zone.split("/").pop() ?? zone;
  return CITY_NAMES[last] ?? last.replace(/_/g, " ");
}

/** Minutes east of UTC at an instant, read from `GMT+05:30`. */
export function offsetMinutes(zone: string, at: Date): number {
  const part = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((piece) => piece.type === "timeZoneName")?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(part ?? "");
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** `UTC+0`, `UTC+1`, `UTC+5:30`, `UTC-3`: the board's way of writing an offset. */
export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const total = Math.abs(minutes);
  const rest = total % 60;
  return `UTC${sign}${Math.floor(total / 60)}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/** The local time in a zone, in the reader's formats: `9:41 AM`, `09:41`. */
export function localTime(zone: string, at: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    timeStyle: "short",
  }).format(at);
}

type LocaleWithZones = Intl.Locale & {
  timeZones?: string[];
  getTimeZones?: () => string[];
};

/** Every region code the browser names, from `AA` to `ZZ`. */
function regionCodes(): string[] {
  const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  const codes: string[] = [];
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second);
      if (names.of(code) !== undefined) codes.push(code);
    }
  }
  return codes;
}

let countryOfZone: ReadonlyMap<string, string> | undefined;

/** The country of each zone, from `Intl.Locale`'s time zones of a region; empty in a browser that has none. */
function countries(): ReadonlyMap<string, string> {
  if (countryOfZone) return countryOfZone;
  const map = new Map<string, string>();
  for (const code of regionCodes()) {
    const locale = new Intl.Locale(`und-${code}`) as LocaleWithZones;
    const zones = locale.getTimeZones?.() ?? locale.timeZones ?? [];
    for (const zone of zones) if (!map.has(zone)) map.set(zone, code);
  }
  countryOfZone = map;
  return map;
}

/** The country's name in a language (`Togo`), or undefined. */
export function countryName(code: string | null, locale: string): string | undefined {
  if (!code) return undefined;
  return new Intl.DisplayNames(locale, { type: "region", fallback: "none" }).of(code);
}

let zoneIds: readonly string[] | undefined;

/** Every zone with its offset at an instant. `UTC` is added: the fallback of ADR 0007 is a zone too. */
export function allZones(at: Date): ZoneEntry[] {
  zoneIds ??= [
    ...new Set(
      [...Intl.supportedValuesOf("timeZone"), "UTC"]
        .map((id) => canonicalTimeZone(id))
        .filter((id): id is string => id !== undefined),
    ),
  ];
  const countryOf = countries();
  return zoneIds.map((id) => ({
    id,
    city: cityOf(id),
    country: countryOf.get(id) ?? null,
    offset: offsetMinutes(id, at),
  }));
}

/** Without spaces: `ndjamena` finds `N’Djamena`. */
const squash = (text: string) => text.replace(/ /g, "");

/** An offset typed by the person: `UTC+2`, `+2`, `gmt-3:30`, `+0530`; undefined when the text is not one. */
export function parseOffset(query: string): number | undefined {
  const match = /^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(query.trim());
  if (!match) return undefined;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
}

/**
 * The zones that answer a search, best first: a city that starts with the text, then one that contains it, then the
 * zones of a country whose name has a word that starts with it. An offset (`UTC+2`) lists the zones that are at that
 * offset now. `lom` finds Lomé and Colombo, not every zone of Colombia.
 */
export function searchZones(
  zones: readonly ZoneEntry[],
  query: string,
  locale: string,
  limit = 50,
): ZoneEntry[] {
  const offset = parseOffset(query);
  if (offset !== undefined) {
    return zones
      .filter((zone) => zone.offset === offset)
      .sort((a, b) => a.city.localeCompare(b.city, locale))
      .slice(0, limit);
  }
  const needle = plain(query);
  if (needle === "") return [];
  const ranked: { zone: ZoneEntry; rank: number }[] = [];
  for (const zone of zones) {
    const names = namesOf(zone);
    const country = plain(countryName(zone.country, locale) ?? "");
    let rank = -1;
    if (names.some((name) => name.startsWith(needle))) rank = 0;
    else if (names.some((name) => name.includes(needle) || squash(name).includes(squash(needle))))
      rank = 1;
    else if (
      country.startsWith(needle) ||
      country.split(" ").some((word) => word.startsWith(needle))
    )
      rank = 2;
    if (rank >= 0) ranked.push({ zone, rank });
  }
  return ranked
    .sort((a, b) => a.rank - b.rank || a.zone.city.localeCompare(b.zone.city, locale))
    .slice(0, limit)
    .map(({ zone }) => zone);
}
