import { Console } from "node:console";
import { Writable } from "node:stream";
import { format, inspect } from "node:util";
import { describe, expect, it } from "vitest";
import {
  INVALID_LLM_CREDENTIAL_REASONS,
  InvalidLlmCredentialError,
  isLlmCredential,
  LLM_CREDENTIAL_MAX_LENGTH,
  LlmCredential,
  llmCredential,
  revealLlmCredential,
} from "../src/index.ts";
import { SECRET_KEY } from "./llm-helpers.ts";

/**
 * TK-50b: the BYOK key is opaque. Any rendering (template, String, JSON, inspect, console) gives
 * `[redacted]`; only `revealLlmCredential` (last-minute function) returns the key.
 */
const REDACTED = "[redacted]";
const make = () => llmCredential(SECRET_KEY);

const consoleOutput = (value: unknown): string => {
  let out = "";
  const sink = new Writable({
    write(chunk, _enc, done) {
      out += String(chunk);
      done();
    },
  });
  const c = new Console({ stdout: sink, stderr: sink });
  c.log(value);
  c.error({ nested: { value } });
  c.dir(value, { depth: 5, showHidden: true });
  c.table([{ value }]);
  return out;
};

describe("LlmCredential: opacity", () => {
  it("renders [redacted] in a template, String(), toString() and a concatenation", () => {
    const c = make();
    expect(`${c}`).toBe(REDACTED);
    expect(String(c)).toBe(REDACTED);
    expect(c.toString()).toBe(REDACTED);
    expect(`${c}!`).toBe(`${REDACTED}!`);
    expect(c + "").toBe(REDACTED);
  });

  it("renders [redacted] in JSON.stringify, alone or nested", () => {
    const c = make();
    expect(JSON.stringify(c)).toBe(`"${REDACTED}"`);
    expect(JSON.stringify({ a: [c], b: { c } })).toBe(
      `{"a":["${REDACTED}"],"b":{"c":"${REDACTED}"}}`,
    );
  });

  it("renders [redacted] in util.inspect and util.format, even detailed", () => {
    const c = make();
    expect(inspect(c)).toBe(REDACTED);
    expect(inspect(c, { showHidden: true, depth: 9, showProxy: true })).not.toContain(SECRET_KEY);
    expect(inspect({ deep: { c } }, { depth: 9 })).not.toContain(SECRET_KEY);
    for (const f of ["%s", "%j", "%o", "%O", "%d", "%i"]) {
      expect(format(f, c)).not.toContain(SECRET_KEY);
    }
  });

  it("never prints the key through console (log, error, dir, table)", () => {
    const out = consoleOutput(make());
    expect(out).toContain(REDACTED);
    expect(out).not.toContain(SECRET_KEY);
  });

  it("exposes the key through no property, enumerable or not", () => {
    const c = make();
    expect(Object.keys(c)).toEqual([]);
    expect(Object.getOwnPropertyNames(c)).toEqual([]);
    expect(Object.getOwnPropertySymbols(c).map(String).join()).not.toContain(SECRET_KEY);
    expect(JSON.stringify(Object.entries(c))).not.toContain(SECRET_KEY);
    expect(Object.isFrozen(c)).toBe(true);
  });

  it("does not survive a structured clone in readable form", () => {
    const copy = (() => {
      try {
        return structuredClone(make());
      } catch {
        return undefined;
      }
    })();
    expect(JSON.stringify(copy ?? null)).not.toContain(SECRET_KEY);
    expect(isLlmCredential(copy)).toBe(false);
  });
});

describe("LlmCredential: last-minute read", () => {
  it("revealLlmCredential returns the exact key", () => {
    expect(revealLlmCredential(make())).toBe(SECRET_KEY);
  });

  it("two identical keys stay distinct objects", () => {
    expect(make()).not.toBe(make());
  });

  it("revealLlmCredential refuses an object that is not a real key", () => {
    expect(() => revealLlmCredential(Object.create(LlmCredential.prototype))).toThrow(TypeError);
    expect(() => revealLlmCredential({} as LlmCredential)).toThrow(TypeError);
  });

  it("isLlmCredential only recognizes real keys", () => {
    expect(isLlmCredential(make())).toBe(true);
    expect(isLlmCredential(Object.create(LlmCredential.prototype))).toBe(false);
    expect(isLlmCredential({ reveal: () => "x" })).toBe(false);
    expect(isLlmCredential(SECRET_KEY)).toBe(false);
    expect(isLlmCredential(null)).toBe(false);
  });

  it("cannot be built outside llmCredential", () => {
    // @ts-expect-error private constructor
    const build = () => new LlmCredential(SECRET_KEY);
    expect(build).toThrow(TypeError);
  });
});

describe("llmCredential: validation", () => {
  const reasonOf = (value: unknown): string => {
    try {
      llmCredential(value as string);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidLlmCredentialError);
      return (error as InvalidLlmCredentialError).reason;
    }
    return "accepted";
  };

  it("exposes the closed list of reasons", () => {
    expect([...INVALID_LLM_CREDENTIAL_REASONS]).toEqual([
      "not-a-string",
      "empty",
      "too-long",
      "control-characters",
    ]);
  });

  it("refuses an empty or blank key", () => {
    expect(reasonOf("")).toBe("empty");
    expect(reasonOf("   ")).toBe("empty");
    expect(reasonOf("\t")).toBe("empty");
  });

  it("refuses a value that is not a string", () => {
    for (const value of [undefined, null, 42, {}, ["k"], Symbol("k")]) {
      expect(reasonOf(value)).toBe("not-a-string");
    }
  });

  it("bounds the length: the maximum passes, +1 is refused", () => {
    expect(LLM_CREDENTIAL_MAX_LENGTH).toBe(512);
    expect(reasonOf("k".repeat(LLM_CREDENTIAL_MAX_LENGTH))).toBe("accepted");
    expect(reasonOf("k".repeat(LLM_CREDENTIAL_MAX_LENGTH + 1))).toBe("too-long");
  });

  it("refuses control characters and line breaks (header injection)", () => {
    for (const bad of ["a\nb", "a\rb", "a\u0000b", "a\u007fb", "a\u0085b"]) {
      expect(reasonOf(bad)).toBe("control-characters");
    }
  });

  it("the error never repeats the given value", () => {
    const bad = `${SECRET_KEY}\nX`;
    try {
      llmCredential(bad);
      expect.unreachable("la clé devait être refusée");
    } catch (error) {
      const e = error as InvalidLlmCredentialError;
      expect(e.message).not.toContain(SECRET_KEY);
      expect(e.stack ?? "").not.toContain(SECRET_KEY);
      expect(JSON.stringify(e)).not.toContain(SECRET_KEY);
      expect("cause" in e).toBe(false);
    }
  });
});
