import { describe, expect, it } from "vitest";
import { assertNoPackageLabel, InvalidTicketError } from "../src/index.ts";

describe("pkg:* label refused (the package is the pkg field)", () => {
  it("accepts ordinary labels, an empty or missing list", () => {
    expect(() => assertNoPackageLabel(["front", "urgent", "mypkg:x"])).not.toThrow();
    expect(() => assertNoPackageLabel([])).not.toThrow();
    expect(() => assertNoPackageLabel(undefined)).not.toThrow();
  });

  it("refuses any label starting with pkg: with the labels field", () => {
    for (const labels of [["pkg:web"], ["a", "pkg:"], ["pkg:inconnu", "b"]]) {
      expect(() => assertNoPackageLabel(labels)).toThrow(
        expect.objectContaining({ name: "InvalidTicketError", field: "labels" }),
      );
    }
    expect(() => assertNoPackageLabel(["pkg:web"])).toThrow(InvalidTicketError);
  });
});
