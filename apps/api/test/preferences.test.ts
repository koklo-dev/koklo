import { TIME_ZONE_HEADER } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptedLanguages, negotiateLocale, requestPreferencesOf } from "../src/preferences.ts";

describe("Accept-Language", () => {
  it("ranks the languages by quality, dropping *, q=0 and invalid tags", () => {
    expect(acceptedLanguages("de-DE,en-US;q=0.8,fr;q=0.9,*;q=0.1,xx-$$,es;q=0")).toEqual([
      "de-DE",
      "fr",
      "en-US",
    ]);
    expect(acceptedLanguages(null)).toEqual([]);
    expect(acceptedLanguages("")).toEqual([]);
  });

  it("negotiates a shipped language and keeps the region asked for", () => {
    expect(negotiateLocale("en-US,en;q=0.9")).toBe("en-US");
    expect(negotiateLocale("de-DE,fr-TG;q=0.5")).toBe("fr-TG");
    expect(negotiateLocale("fr")).toBe("fr");
    expect(negotiateLocale("de-DE,ja")).toBeUndefined();
    expect(negotiateLocale(undefined)).toBeUndefined();
  });
});

describe("a request's preferences", () => {
  it("negotiates the language and takes the screen's time zone, as sent", () => {
    const request = new Request("http://koklo.test/rpc", {
      headers: { "accept-language": "en-US,en;q=0.9", [TIME_ZONE_HEADER]: "America/Toronto" },
    });
    expect(requestPreferencesOf(request)).toEqual({ locale: "en-US", timeZone: "America/Toronto" });
    expect(requestPreferencesOf(new Request("http://koklo.test/rpc"))).toEqual({
      locale: null,
      timeZone: null,
    });
  });
});
