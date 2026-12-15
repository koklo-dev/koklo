import { describe, expect, it } from "vitest";
import {
  LlmInvalidOutputError,
  type Unvalidated,
  unvalidated,
  type Validated,
  validateLlmOutput,
} from "../src/index.ts";

/**
 * TK-50a: a model output is never usable before validation by the caller, and stays
 * a proposal afterwards (vision §6.3: no ticket without human sign-off).
 */
const parseCount = (raw: unknown): { count: number } => {
  if (
    typeof raw === "object" &&
    raw !== null &&
    typeof (raw as { count?: unknown }).count === "number"
  ) {
    return { count: (raw as { count: number }).count };
  }
  throw new Error("forme inattendue");
};

describe("validateLlmOutput", () => {
  it("returns a validated proposal when parse succeeds", () => {
    const result = validateLlmOutput(unvalidated({ count: 3 }), parseCount);
    expect(result.status).toBe("proposal");
    expect(result.value).toEqual({ count: 3 });
  });

  it("passes the raw value to parse, as is", () => {
    const seen: unknown[] = [];
    validateLlmOutput(unvalidated("texte brut"), (raw) => {
      seen.push(raw);
      return raw;
    });
    expect(seen).toEqual(["texte brut"]);
  });

  it("returns the value produced by parse, not the raw value", () => {
    const result = validateLlmOutput(unvalidated({ count: 3, extra: "x" }), parseCount);
    expect(result.value).toStrictEqual({ count: 3 });
  });

  it("throws LlmInvalidOutputError when parse throws, without repeating the output", () => {
    const secret = "SORTIE-SENSIBLE-123";
    try {
      validateLlmOutput(unvalidated({ nope: secret }), parseCount);
      expect.unreachable("la validation devait échouer");
    } catch (error) {
      expect(error).toBeInstanceOf(LlmInvalidOutputError);
      const e = error as LlmInvalidOutputError;
      expect(e.name).toBe("LlmInvalidOutputError");
      expect(e.message).not.toContain(secret);
      expect(e.reason).not.toContain(secret);
      expect(JSON.stringify(e)).not.toContain(secret);
    }
  });

  it("also transforms a thrown value that is not an Error", () => {
    const call = () =>
      validateLlmOutput(unvalidated("x"), () => {
        throw "échec brut";
      });
    expect(call).toThrow(LlmInvalidOutputError);
  });

  it("returns a frozen proposal", () => {
    expect(Object.isFrozen(validateLlmOutput(unvalidated({ count: 1 }), parseCount))).toBe(true);
  });
});

describe("Unvalidated / Validated : types", () => {
  it("an unvalidated output is not assignable to Validated", () => {
    // @ts-expect-error only validateLlmOutput produces a Validated
    const v: Validated<string> = unvalidated("x");
    expect(v).toBeDefined();
  });

  it("a raw value is not assignable to Unvalidated", () => {
    // @ts-expect-error only unvalidated() marks an output
    const u: Unvalidated<string> = "x";
    expect(u).toBeDefined();
  });

  it("no wild construction of Validated", () => {
    // @ts-expect-error the object with the same shape is not a Validated (brand)
    const v: Validated<string> = { status: "proposal", value: "x" };
    expect(v).toBeDefined();
  });

  it("an unvalidated output is not read as its value", () => {
    const u = unvalidated("texte");
    // @ts-expect-error no direct read of the unvalidated value
    const text: string = u;
    expect(text).toBeDefined();
  });

  it("the status of a validated output is a proposal, never a decision", () => {
    const result = validateLlmOutput(unvalidated(1), (raw) => Number(raw));
    const status: "proposal" = result.status;
    expect(status).toBe("proposal");
    // @ts-expect-error no other status exists
    const approved: "approved" = result.status;
    expect(approved).toBeDefined();
  });
});
