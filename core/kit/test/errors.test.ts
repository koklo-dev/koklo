import { describe, expect, it } from "vitest";
import {
  Conflict,
  Forbidden,
  Invalid,
  isKitError,
  KitError,
  KitManifestError,
  NotFound,
  RateLimited,
} from "../src/index.ts";

describe("Kit errors", () => {
  it.each([
    [NotFound, "NOT_FOUND", "kit.error.notFound", "NotFound"],
    [Forbidden, "FORBIDDEN", "kit.error.forbidden", "Forbidden"],
    [Conflict, "CONFLICT", "kit.error.conflict", "Conflict"],
    [Invalid, "INVALID", "kit.error.invalid", "Invalid"],
  ] as const)("%o carries its code and a default message key", (ErrorClass, code, key, name) => {
    const error = new ErrorClass();
    expect(error).toBeInstanceOf(KitError);
    expect(error).toBeInstanceOf(Error);
    expect(isKitError(error)).toBe(true);
    expect(error.code).toBe(code);
    expect(error.name).toBe(name);
    expect(error.messageKey).toBe(key);
    expect(error.message).toBe(key);
    expect(error.params).toEqual({});
  });

  it("takes a module message key, its parameters, a technical message and a cause", () => {
    const cause = new Error("unique violation");
    const error = new Conflict({
      key: "versions.sign.alreadySigned",
      params: { version: "0.1.0" },
      message: "Version 0.1.0 is already signed",
      cause,
    });
    expect(error.messageKey).toBe("versions.sign.alreadySigned");
    expect(error.params).toEqual({ version: "0.1.0" });
    expect(error.message).toBe("Version 0.1.0 is already signed");
    expect(error.cause).toBe(cause);
  });

  it("says when a refused call may come back, in whole seconds, for Retry-After and the message", () => {
    const error = new RateLimited({ retryAfterSeconds: 12.2 });
    expect(isKitError(error)).toBe(true);
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.name).toBe("RateLimited");
    expect(error.messageKey).toBe("kit.error.rateLimited");
    expect(error.retryAfterSeconds).toBe(13);
    expect(error.params).toEqual({ seconds: 13 });
    const budget = new RateLimited({ key: "kit.error.aiBudgetReached", retryAfterSeconds: 0 });
    expect(budget.messageKey).toBe("kit.error.aiBudgetReached");
    expect(budget.retryAfterSeconds).toBe(1);
  });

  it("tells Kit errors from other errors", () => {
    expect(isKitError(new Error("boom"))).toBe(false);
    expect(isKitError("NOT_FOUND")).toBe(false);
  });

  it("lists every manifest issue", () => {
    const error = new KitManifestError(["First.", "Second."]);
    expect(error.name).toBe("KitManifestError");
    expect(error.issues).toEqual(["First.", "Second."]);
    expect(error.message).toBe("Invalid Koklo manifests:\n- First.\n- Second.");
  });
});
