import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";
import {
  LLM_BUDGET_LIMITS,
  LLM_PROVIDER_ERROR_NAMES,
  LlmAbortedError,
  LlmAuthError,
  LlmBudgetExceededError,
  LlmContextTooLongError,
  LlmInvalidOutputError,
  LlmModelNotFoundError,
  LlmProviderError,
  type LlmProviderErrorName,
  LlmProviderUnavailableError,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmRefusedError,
  LlmTimeoutError,
} from "../src/index.ts";
import { PROMPT_TEXT, SECRET_KEY } from "./llm-helpers.ts";

/**
 * TK-50b: 11 typed errors under the root `LlmProviderError { operation, provider?, status? }`.
 * None carries a key, prompt, output or `cause`. The constructor only keeps known and valid
 * fields (operation `/^[a-z][a-z0-9-]{0,39}$/`, provider from the closed list, integer HTTP status
 * 100..599), the others are ignored (absent, not `undefined`).
 */
const D = { operation: "complete", provider: "anthropic", status: 401 } as const;
const BUILDERS: Record<LlmProviderErrorName, () => LlmProviderError> = {
  LlmAuthError: () => new LlmAuthError(D),
  LlmRateLimitedError: () => new LlmRateLimitedError({ ...D, status: 429, retryAfterMs: 1500 }),
  LlmQuotaExceededError: () => new LlmQuotaExceededError({ ...D, status: 402 }),
  LlmTimeoutError: () => new LlmTimeoutError(D),
  LlmAbortedError: () => new LlmAbortedError(D),
  LlmBudgetExceededError: () => new LlmBudgetExceededError({ ...D, limit: "cost" }),
  LlmContextTooLongError: () => new LlmContextTooLongError(D),
  LlmRefusedError: () => new LlmRefusedError(D),
  LlmModelNotFoundError: () => new LlmModelNotFoundError(D),
  LlmProviderUnavailableError: () => new LlmProviderUnavailableError({ ...D, status: 503 }),
  LlmInvalidOutputError: () => new LlmInvalidOutputError("forme inattendue"),
};

/** Exhaustiveness: adding a name to the closed list breaks compilation here. */
const describeKind = (name: LlmProviderErrorName): string => {
  switch (name) {
    case "LlmAuthError":
    case "LlmRateLimitedError":
    case "LlmQuotaExceededError":
    case "LlmTimeoutError":
    case "LlmAbortedError":
    case "LlmBudgetExceededError":
    case "LlmContextTooLongError":
    case "LlmRefusedError":
    case "LlmModelNotFoundError":
    case "LlmProviderUnavailableError":
    case "LlmInvalidOutputError":
      return name;
    default: {
      const never: never = name;
      return never;
    }
  }
};

describe("LLM port errors: shape", () => {
  it("closed list of the 11 names", () => {
    expect([...LLM_PROVIDER_ERROR_NAMES]).toEqual([
      "LlmAuthError",
      "LlmRateLimitedError",
      "LlmQuotaExceededError",
      "LlmTimeoutError",
      "LlmAbortedError",
      "LlmBudgetExceededError",
      "LlmContextTooLongError",
      "LlmRefusedError",
      "LlmModelNotFoundError",
      "LlmProviderUnavailableError",
      "LlmInvalidOutputError",
    ]);
    expect(LLM_PROVIDER_ERROR_NAMES.map(describeKind)).toHaveLength(11);
  });

  it.each(LLM_PROVIDER_ERROR_NAMES)(
    "%s: name, inheritance from the root, exported class",
    (name) => {
      const error = BUILDERS[name]();
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(LlmProviderError);
      expect(error).toBeInstanceOf((domain as unknown as Record<string, new () => Error>)[name]);
      expect(error.name).toBe(name);
      expect(error.message.length).toBeGreaterThan(10);
      expect(error.message).toContain(" ");
    },
  );

  it("the root carries operation, provider and status", () => {
    const e = new LlmAuthError(D);
    expect(e.operation).toBe("complete");
    expect(e.provider).toBe("anthropic");
    expect(e.status).toBe(401);
    expect(new LlmProviderError({ operation: "complete" }).name).toBe("LlmProviderError");
  });

  it("LlmRateLimitedError carries retryAfterMs (integer >= 0)", () => {
    expect((BUILDERS.LlmRateLimitedError() as LlmRateLimitedError).retryAfterMs).toBe(1500);
    for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY, undefined, "12"]) {
      const e = new LlmRateLimitedError({ ...D, retryAfterMs: bad as number });
      expect(e.retryAfterMs).toBe(0);
    }
    expect(new LlmRateLimitedError({ ...D, retryAfterMs: 12.9 }).retryAfterMs).toBe(12);
  });

  it("LlmBudgetExceededError carries the closed limit", () => {
    expect([...LLM_BUDGET_LIMITS]).toEqual(["output-tokens", "timeout", "cost", "prompt-chars"]);
    expect(BUDGET_ERR().limit).toBe("cost");
  });

  it("LlmInvalidOutputError is re-rooted under the root and keeps its 50a contract", () => {
    const e = new LlmInvalidOutputError("not-synchronous");
    expect(e).toBeInstanceOf(LlmProviderError);
    expect(e.reason).toBe("not-synchronous");
    expect(e.operation).toBe("validate");
    expect(e.provider).toBeUndefined();
  });
});

const BUDGET_ERR = () => BUILDERS.LlmBudgetExceededError() as LlmBudgetExceededError;

describe("LLM port errors: sanitized diagnosis", () => {
  it("omits (does not write undefined) absent provider and status", () => {
    const e = new LlmTimeoutError({ operation: "complete" });
    expect("provider" in e).toBe(false);
    expect("status" in e).toBe(false);
  });

  it("ignores a status outside 100..599 or non-integer", () => {
    for (const status of [0, 99, 600, 401.5, Number.NaN, -1, "401" as unknown as number]) {
      expect("status" in new LlmAuthError({ ...D, status })).toBe(false);
    }
    expect(new LlmAuthError({ ...D, status: 100 }).status).toBe(100);
    expect(new LlmAuthError({ ...D, status: 599 }).status).toBe(599);
  });

  it("ignores a provider outside the closed list and accepts fake", () => {
    expect("provider" in new LlmAuthError({ ...D, provider: "evil" as never })).toBe(false);
    expect(new LlmAuthError({ ...D, provider: "fake" }).provider).toBe("fake");
    for (const provider of ["anthropic", "openai", "google"] as const) {
      expect(new LlmAuthError({ ...D, provider }).provider).toBe(provider);
    }
  });

  it('replaces an operation that looks like content with "unknown"', () => {
    for (const operation of [PROMPT_TEXT, SECRET_KEY, "", "A".repeat(5), "x".repeat(41), "a\nb"]) {
      expect(new LlmAuthError({ ...D, operation }).operation).toBe("unknown");
    }
    expect(new LlmAuthError({ ...D, operation: "complete" }).operation).toBe("complete");
    expect(new LlmAuthError({ ...D, operation: "x".repeat(40) }).operation).toBe("x".repeat(40));
  });
});

describe("LLM port errors: no leak", () => {
  const HOSTILE = {
    apiKey: SECRET_KEY,
    prompt: PROMPT_TEXT,
    output: "SORTIE-SENTINELLE",
    cause: new Error(SECRET_KEY),
    headers: { authorization: `Bearer ${SECRET_KEY}` },
  };

  it.each(LLM_PROVIDER_ERROR_NAMES)(
    "%s: no key, no prompt, no cause, even with hostile fields",
    (name) => {
      const build: () => LlmProviderError =
        name === "LlmInvalidOutputError"
          ? () => new LlmInvalidOutputError("forme inattendue")
          : () => {
              const ctor = (
                domain as unknown as Record<string, new (i: object) => LlmProviderError>
              )[name] as new (
                i: object,
              ) => LlmProviderError;
              return new ctor({ ...D, retryAfterMs: 1, limit: "cost", ...HOSTILE });
            };
      const error = build();
      const dump = [
        error.message,
        error.stack ?? "",
        JSON.stringify(error),
        JSON.stringify(Object.getOwnPropertyNames(error)),
        String(error),
      ].join("\n");
      expect(dump).not.toContain("SENTINELLE");
      expect("cause" in error).toBe(false);
      expect(error.cause).toBeUndefined();
      const allowed = new Set([
        "stack",
        "message",
        "name",
        "operation",
        "provider",
        "status",
        "retryAfterMs",
        "limit",
        "reason",
      ]);
      for (const key of Object.getOwnPropertyNames(error)) {
        expect(allowed.has(key), `propriété inattendue « ${key} » sur ${name}`).toBe(true);
      }
    },
  );
});
