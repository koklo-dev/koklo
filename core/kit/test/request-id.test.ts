import { describe, expect, it } from "vitest";
import {
  isRequestId,
  newRequestId,
  requestIdOf,
  supportCode,
  tagRequestId,
} from "../src/request-id.ts";

describe("correlation ids (KO-028)", () => {
  it("are 32 hexadecimal characters, a new one each time", () => {
    const first = newRequestId();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(newRequestId()).not.toBe(first);
    expect(isRequestId(first)).toBe(true);
  });

  it("refuses what a client could send to fill the logs", () => {
    expect(isRequestId(undefined)).toBe(false);
    expect(isRequestId("7f3a")).toBe(false);
    expect(isRequestId(`${"a".repeat(31)}\n`)).toBe(false);
    expect(isRequestId("A".repeat(32))).toBe(false);
  });

  it("show their first eight characters as the support code", () => {
    expect(supportCode("7f3a21c9e0b14d2f8a6c3b5d7e9f1a2b")).toBe("7F3A-21C9");
  });

  it("stay with the error of their request", () => {
    const error = new Error("boom");
    expect(requestIdOf(error)).toBeUndefined();
    expect(tagRequestId(error, "id-1")).toBe(error);
    tagRequestId(error, "id-2");
    expect(requestIdOf(error)).toBe("id-1");
    expect(requestIdOf("text")).toBeUndefined();
    expect(tagRequestId("text", "id-3")).toBe("text");
  });
});
