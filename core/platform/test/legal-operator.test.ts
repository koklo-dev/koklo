import { describe, expect, it } from "vitest";
import { EMPTY_OPERATOR, OPERATOR_FIELDS, parseOperator } from "../src/legal-operator.ts";

describe("parseOperator", () => {
  it("claims nothing when the server sets nothing", () => {
    expect(parseOperator(undefined)).toEqual(EMPTY_OPERATOR);
    expect(parseOperator("  ")).toEqual(EMPTY_OPERATOR);
    expect(OPERATOR_FIELDS.every((field) => EMPTY_OPERATOR[field] === null)).toBe(true);
  });

  it("keeps the given fields, trimmed, and leaves the others empty", () => {
    const operator = parseOperator(
      JSON.stringify({ name: " Jane Doe ", legalForm: "individual", address: "" }),
    );
    expect(operator.name).toBe("Jane Doe");
    expect(operator.legalForm).toBe("individual");
    expect(operator.address).toBeNull();
    expect(operator.hostName).toBeNull();
  });

  it("refuses a field it does not know, so a typo shows", () => {
    expect(() => parseOperator(JSON.stringify({ nmae: "Jane" }))).toThrow(/KOKLO_OPERATOR.*nmae/);
  });

  it("refuses JSON that does not parse", () => {
    expect(() => parseOperator("{name:")).toThrow(/not valid JSON/);
  });
});
