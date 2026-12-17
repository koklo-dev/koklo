import { describe, expect, it } from "vitest";
import {
  cityOfTimeZone,
  isValidSlug,
  slugFromName,
  slugFromTyping,
  slugSchema,
} from "../src/index.ts";

describe("organization addresses (KO-103)", () => {
  it("suggests the address a name makes", () => {
    expect(slugFromName("Atelier Lumière")).toBe("atelier-lumiere");
    expect(slugFromName("  Studio  Nord & Fils !")).toBe("studio-nord-fils");
    expect(slugFromName("¿?")).toBe("");
    expect(slugFromName("a".repeat(60))).toHaveLength(40);
    expect(slugFromName(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
  });

  it("tidies what is typed, keeping a trailing hyphen for the next letter", () => {
    expect(slugFromTyping("Atelier Lumière")).toBe("atelier-lumiere");
    expect(slugFromTyping("atelier--lumiere-")).toBe("atelier-lumiere-");
    expect(slugFromTyping("-x")).toBe("x");
  });

  it("accepts lowercase letters, digits and inner hyphens only", () => {
    expect(isValidSlug("atelier-lumiere")).toBe(true);
    for (const bad of ["a", "-a", "a-", "a--b", "A-b", "a_b", "a".repeat(41)])
      expect(isValidSlug(bad), bad).toBe(false);
  });

  it("refuses the words of the application's own routes", () => {
    expect(slugSchema.safeParse("api").success).toBe(false);
    expect(slugSchema.safeParse("atelier-lumiere").success).toBe(true);
  });

  it("names the place of a time zone", () => {
    expect(cityOfTimeZone("Europe/Paris")).toBe("paris");
    expect(cityOfTimeZone("America/Port-au-Prince")).toBe("port-au-prince");
    expect(cityOfTimeZone("America/Argentina/Buenos_Aires")).toBe("buenos-aires");
    expect(cityOfTimeZone("UTC")).toBe("utc");
  });
});
