import { describe, expect, it } from "vitest";
import {
  allZones,
  cityOf,
  localTime,
  offsetLabel,
  offsetMinutes,
  parseOffset,
  plain,
  searchZones,
} from "./time-zones.ts";

/** Time zones found by city, country or offset (KO-110). */

const MARCH = new Date("2026-03-03T08:41:00Z");
const zones = allZones(MARCH);
const found = (query: string, locale = "fr") =>
  searchZones(zones, query, locale).map((zone) => zone.id);

describe("search", () => {
  it("finds Lomé and Colombo for `lom`, and nothing else", () => {
    expect(found("lom")).toEqual(["Africa/Lome", "Asia/Colombo"]);
    expect(zones.find((zone) => zone.id === "Africa/Lome")).toMatchObject({
      city: "Lomé",
      country: "TG",
      offset: 0,
    });
  });

  it("ignores accents, case and apostrophes", () => {
    expect(found("LOMÉ")).toEqual(["Africa/Lome"]);
    expect(found("ndjamena")).toEqual(["Africa/Ndjamena"]);
    expect(found("Sao paulo")).toEqual(["America/Sao_Paulo"]);
  });

  it("finds the zones of a country by the start of one of its names, in the reader's language", () => {
    expect(found("togo")).toEqual(["Africa/Lome"]);
    expect(found("sri l")).toEqual(["Asia/Colombo"]);
    expect(found("allemagne")).toContain("Europe/Berlin");
    expect(found("germany", "en")).toContain("Europe/Berlin");
  });

  it("puts a city that starts with the text before one that contains it", () => {
    // "lo" starts Lomé and London, and is only inside Colombo.
    const ids = found("lo");
    expect(ids.indexOf("Africa/Lome")).toBeLessThan(ids.indexOf("Asia/Colombo"));
    expect(ids.indexOf("Europe/London")).toBeLessThan(ids.indexOf("Asia/Colombo"));
    expect(found("paris")[0]).toBe("Europe/Paris");
  });

  it("finds the zones at an offset, now", () => {
    const plusTwo = found("UTC+2");
    expect(plusTwo).toContain("Africa/Johannesburg");
    expect(plusTwo).not.toContain("Europe/Paris");
    expect(found("+1")).toContain("Europe/Paris");
    expect(found("utc+5:30")).toContain("Asia/Colombo");
    expect(found("gmt-3")).toContain("America/Sao_Paulo");
  });

  it("finds a zone by its former, local or French name", () => {
    expect(found("calcutta")[0]).toMatch(/^Asia\/(Kolkata|Calcutta)$/);
    expect(found("kolkata")[0]).toMatch(/^Asia\/(Kolkata|Calcutta)$/);
    expect(found("kiev")[0]).toMatch(/^Europe\/(Kyiv|Kiev)$/);
    expect(found("kyiv")[0]).toMatch(/^Europe\/(Kyiv|Kiev)$/);
    expect(found("saigon")[0]).toMatch(/^Asia\/(Saigon|Ho_Chi_Minh)$/);
    expect(found("ho chi minh")[0]).toMatch(/^Asia\/(Saigon|Ho_Chi_Minh)$/);
    expect(found("katmandu")[0]).toMatch(/^Asia\/(Kathmandu|Katmandu)$/);
    expect(found("montréal")).toContain("America/Toronto");
    expect(found("bruxelles")).toContain("Europe/Brussels");
    expect(found("londres")).toContain("Europe/London");
    expect(found("alger")).toContain("Africa/Algiers");
    expect(found("ivoire")).toContain("Africa/Abidjan");
    expect(found("côte d'ivoire")).toContain("Africa/Abidjan");
  });

  it("answers nothing to an empty search or to text that matches nothing", () => {
    expect(found("")).toEqual([]);
    expect(found("zzzzqq")).toEqual([]);
  });

  it("follows daylight saving time: Paris is UTC+2 in July", () => {
    const july = allZones(new Date("2026-07-03T08:41:00Z"));
    expect(searchZones(july, "UTC+2", "fr").map((zone) => zone.id)).toContain("Europe/Paris");
  });
});

describe("offsets, names and local time", () => {
  it("writes offsets as the boards do", () => {
    expect(offsetLabel(0)).toBe("UTC+0");
    expect(offsetLabel(60)).toBe("UTC+1");
    expect(offsetLabel(330)).toBe("UTC+5:30");
    expect(offsetLabel(-180)).toBe("UTC-3");
    expect(offsetMinutes("Asia/Colombo", MARCH)).toBe(330);
  });

  it("reads what a person types", () => {
    expect(parseOffset("UTC+2")).toBe(120);
    expect(parseOffset(" +0530 ")).toBe(330);
    expect(parseOffset("lom")).toBeUndefined();
  });

  it("gives the accents the identifiers lack", () => {
    expect(cityOf("Africa/Lome")).toBe("Lomé");
    expect(cityOf("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(plain("Chișinău")).toBe("chisinau");
  });

  it("shows the local time in the reader's formats", () => {
    expect(localTime("Europe/Paris", MARCH, "fr-FR")).toBe("09:41");
    expect(localTime("Africa/Lome", MARCH, "fr-FR")).toBe("08:41");
    // The locale's own short time: no leading zero in English.
    expect(localTime("Europe/Paris", MARCH, "en-US")).toMatch(/^9:41\sAM$/);
    expect(localTime("Asia/Colombo", MARCH, "fr-FR")).toBe("14:11");
  });
});
