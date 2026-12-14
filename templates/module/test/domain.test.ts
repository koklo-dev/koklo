import { describe, expect, it } from "vitest";
import { cleanTitle, TITLE_MAX_LENGTH, titleIssue } from "../src/domain/title.ts";

describe("module-template domain: titles", () => {
  it("trims a title and keeps one space between words", () => {
    expect(cleanTitle("  Rappeler   la\tcliente  ")).toBe("Rappeler la cliente");
  });

  it("finds an empty title and a title that is too long", () => {
    expect(titleIssue("")).toBe("empty");
    expect(titleIssue("é".repeat(TITLE_MAX_LENGTH))).toBeUndefined();
    expect(titleIssue("é".repeat(TITLE_MAX_LENGTH + 1))).toBe("tooLong");
  });
});
