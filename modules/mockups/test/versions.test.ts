import { describe, expect, it } from "vitest";
import {
  drawnForOf,
  keyParts,
  mockupKeyOf,
  mockupVersionAt,
  versionedDocumentKeyOf,
} from "../src/domain/versions.ts";

const VERSIONS = [{ number: "0.1.0" }, { number: "0.2.0" }, { number: "0.3.0" }];

describe("a mockup follows its screen's versions (KO-810)", () => {
  it("keys a mockup drawn for a later version by its version's folder", () => {
    expect(mockupKeyOf("S-14")).toBe("S-14");
    expect(mockupKeyOf("S-14", "0.2.0")).toBe("v0.2.0/S-14");
    expect(versionedDocumentKeyOf("S-14", "phone", "0.2.0")).toBe("v0.2.0/S-14/phone");
    expect(keyParts("v0.2.0/S-14")).toEqual({ screen: "S-14", evolution: "0.2.0" });
    expect(keyParts("S-14")).toEqual({ screen: "S-14", evolution: null });
    expect(drawnForOf(["S-14", "v0.2.0/S-14", "v0.3.0/S-15", "S-15"], "S-14")).toEqual(["0.2.0"]);
  });

  it("reads, at a version, the mockup drawn for the highest version not above it, else the screen's own", () => {
    expect(mockupVersionAt(VERSIONS, ["0.2.0"], "0.1.0")).toBeNull();
    expect(mockupVersionAt(VERSIONS, ["0.2.0"], "0.2.0")).toBe("0.2.0");
    expect(mockupVersionAt(VERSIONS, ["0.2.0"], "0.3.0")).toBe("0.2.0");
    expect(mockupVersionAt(VERSIONS, ["0.3.0", "0.2.0"], "0.3.0")).toBe("0.3.0");
    // Without a version, the screen's own; a version the project no longer has is not read.
    expect(mockupVersionAt(VERSIONS, ["0.2.0"], undefined)).toBeNull();
    expect(mockupVersionAt(VERSIONS, ["0.9.0"], "0.3.0")).toBeNull();
    expect(mockupVersionAt(VERSIONS, ["0.2.0"], "0.9.0")).toBeNull();
  });
});
