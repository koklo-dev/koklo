import { createFormatter } from "@koklo/kit/format";
import { describe, expect, it } from "vitest";
import { AVATAR_TONES, avatarToneOf, formatWhen, initialsOf } from "./people.ts";
import { foldText } from "./search-results.ts";

describe("avatar (KO-011)", () => {
  it("takes the first and last initials", () => {
    expect(initialsOf("Awa Diallo")).toBe("AD");
    expect(initialsOf("  marie  claire lefèvre ")).toBe("ML");
    expect(initialsOf("Léa")).toBe("L");
    expect(initialsOf("")).toBe("");
  });

  it("splits on any character that is not a letter or a digit", () => {
    expect(initialsOf("josias-koffi")).toBe("JK");
    expect(initialsOf("élodie")).toBe("É");
    expect(initialsOf(" - ")).toBe("");
  });

  it("gives the same tone to the same name", () => {
    expect(avatarToneOf("Awa Diallo")).toBe(avatarToneOf("Awa Diallo"));
    expect(AVATAR_TONES).toContain(avatarToneOf("Marie Lefèvre"));
  });
});

describe("formatWhen (KO-011, KO-023)", () => {
  const now = new Date("2026-02-12T14:00:00Z");
  const marie = createFormatter("fr-FR", "Europe/Paris");
  const toronto = createFormatter("en-US", "America/Toronto");

  it("writes the time today, yesterday in words, then the date", () => {
    expect(formatWhen("2026-02-12T09:42:00Z", marie, now)).toBe("10:42");
    expect(formatWhen("2026-02-11T08:00:00Z", marie, now)).toBe("hier");
    expect(formatWhen("2026-02-11T14:00:00Z", toronto, now)).toBe("yesterday");
    expect(formatWhen("2026-02-09T08:00:00Z", marie, now)).toBe("9 févr.");
    expect(formatWhen("2025-12-30T14:00:00Z", toronto, now)).toBe("Dec 30, 2025");
  });

  it("counts days in the reader's time zone, not the browser's", () => {
    // 23:30 UTC on the 11th is already the 12th in Paris, still the 11th in Toronto.
    expect(formatWhen("2026-02-11T23:30:00Z", marie, now)).toBe("00:30");
    expect(formatWhen("2026-02-11T23:30:00Z", toronto, now)).toBe("yesterday");
  });
});

describe("foldText", () => {
  it("ignores case and accents", () => {
    expect(foldText("Créneau ÉTÉ")).toBe("creneau ete");
  });
});
