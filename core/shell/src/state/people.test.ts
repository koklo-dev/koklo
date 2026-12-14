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

describe("formatWhen (KO-011)", () => {
  const now = new Date(2026, 1, 12, 15, 0);
  it("writes the time today, yesterday in words, then the date", () => {
    expect(formatWhen(new Date(2026, 1, 12, 10, 42).toISOString(), "fr-FR", now)).toBe("10:42");
    expect(formatWhen(new Date(2026, 1, 11, 9, 0).toISOString(), "fr-FR", now)).toBe("hier");
    expect(formatWhen(new Date(2026, 1, 11, 9, 0).toISOString(), "en-US", now)).toBe("yesterday");
    expect(formatWhen(new Date(2026, 1, 9, 9, 0).toISOString(), "fr-FR", now)).toBe("9 févr.");
    expect(formatWhen(new Date(2025, 11, 30, 9, 0).toISOString(), "en-US", now)).toBe(
      "Dec 30, 2025",
    );
  });
});

describe("foldText", () => {
  it("ignores case and accents", () => {
    expect(foldText("Créneau ÉTÉ")).toBe("creneau ete");
  });
});
