import { describe, expect, it } from "vitest";
import { initialsOf } from "./initials.ts";

describe("initialsOf", () => {
  it("takes the first letter of the first and last words", () => {
    expect(initialsOf("josias-koffi")).toBe("JK");
    expect(initialsOf("Anne Marie Dubois")).toBe("AD");
  });

  it("takes one letter for a single word and keeps accented letters", () => {
    expect(initialsOf("élodie")).toBe("É");
  });

  it("returns nothing for a name without letters", () => {
    expect(initialsOf(" - ")).toBe("");
  });
});
