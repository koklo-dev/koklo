import { describe, expect, it } from "vitest";
import {
  canonicalTimeZone,
  formatRegionSchema,
  isSupportedTimeZone,
  localeSchema,
  resolvePreferences,
  timeZoneSchema,
} from "../src/index.ts";

const unset = { locale: null, formatRegion: null, timeZone: null };
const noDefaults = { defaultLocale: null, defaultTimeZone: null };

describe("validation", () => {
  it("accepts IANA time zones the runtime knows, and UTC", () => {
    expect(isSupportedTimeZone("Africa/Lome")).toBe(true);
    expect(isSupportedTimeZone("UTC")).toBe(true);
    expect(isSupportedTimeZone("Mars/Olympus")).toBe(false);
    expect(isSupportedTimeZone(null)).toBe(false);
    expect(timeZoneSchema.safeParse("Mars/Olympus").success).toBe(false);
    expect(timeZoneSchema.parse("America/Toronto")).toBe("America/Toronto");
  });

  it("accepts the other names of a zone, and stores its canonical one", () => {
    expect(isSupportedTimeZone("Asia/Kolkata")).toBe(true);
    expect(isSupportedTimeZone("Asia/Calcutta")).toBe(true);
    expect(isSupportedTimeZone("+01:00")).toBe(false);
    const canonical = canonicalTimeZone("Asia/Calcutta");
    expect(canonical).toBe(
      new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata" }).resolvedOptions().timeZone,
    );
    expect(timeZoneSchema.parse("asia/kolkata")).toBe(canonical);
  });

  it("accepts locales of the interface languages only, canonicalized", () => {
    expect(localeSchema.parse("FR-tg")).toBe("fr-TG");
    expect(localeSchema.parse("en")).toBe("en");
    expect(localeSchema.safeParse("de-DE").success).toBe(false);
    expect(localeSchema.safeParse("not a tag").success).toBe(false);
  });

  it("accepts a country or an area as format region", () => {
    expect(formatRegionSchema.parse("fr")).toBe("FR");
    expect(formatRegionSchema.parse("419")).toBe("419");
    expect(formatRegionSchema.safeParse("France").success).toBe(false);
  });
});

describe("resolution order (ADR 0007)", () => {
  const browser = { locale: "en-US", timeZone: "America/Toronto" };

  it("uses the request until the person confirms, then `en` and `UTC`", () => {
    expect(
      resolvePreferences({ person: unset, organization: noDefaults, request: browser }),
    ).toEqual({ locale: "en-US", timeZone: "America/Toronto" });
    expect(resolvePreferences({})).toEqual({ locale: "en", timeZone: "UTC" });
  });

  it("prefers the organization's defaults to the request", () => {
    const lumiere = { defaultLocale: "fr-FR", defaultTimeZone: "Africa/Lome" };
    expect(resolvePreferences({ person: unset, organization: lumiere, request: browser })).toEqual({
      locale: "fr-FR",
      timeZone: "Africa/Lome",
    });
  });

  it("prefers the person's own values, with her format region", () => {
    const moussa = { locale: "en-CA", formatRegion: null, timeZone: "America/Toronto" };
    const lumiere = { defaultLocale: "fr-FR", defaultTimeZone: "Africa/Lome" };
    expect(resolvePreferences({ person: moussa, organization: lumiere })).toEqual({
      locale: "en-CA",
      timeZone: "America/Toronto",
    });
    const formatsFrance = { ...moussa, formatRegion: "FR" };
    expect(resolvePreferences({ person: formatsFrance }).locale).toBe("en-FR");
  });

  it("follows the browser's zone while automatic is on, and keeps the chosen one when it is off", () => {
    const awa = { locale: "fr-FR", formatRegion: null, timeZone: "Africa/Lome" };
    const tokyo = { locale: "fr-FR", timeZone: "Asia/Tokyo" };
    const zoneOf = (person: typeof awa & { timeZoneAutomatic?: boolean }) =>
      resolvePreferences({ person, request: tokyo }).timeZone;
    // Absent counts as on.
    expect(zoneOf(awa)).toBe("Asia/Tokyo");
    expect(zoneOf({ ...awa, timeZoneAutomatic: true })).toBe("Asia/Tokyo");
    expect(zoneOf({ ...awa, timeZoneAutomatic: false })).toBe("Africa/Lome");
    // Where no browser tells (an email, a job), the saved zone serves.
    expect(resolvePreferences({ person: { ...awa, timeZoneAutomatic: true } }).timeZone).toBe(
      "Africa/Lome",
    );
  });

  it("skips values that are not valid any more", () => {
    const stale = { locale: "de-DE", formatRegion: null, timeZone: "Mars/Olympus" };
    expect(
      resolvePreferences({
        person: stale,
        request: { locale: "de-DE", timeZone: "Bad/Zone" },
      }),
    ).toEqual({ locale: "en", timeZone: "UTC" });
  });
});
