import { describe, expect, it } from "vitest";
import {
  GitAuthExpiredError,
  GitConflictError,
  GitNotFoundError,
  GitProviderError,
  GitProviderUnavailableError,
  GitRateLimitedError,
  RepoCreationForbiddenError,
  UserTokenRequiredError,
} from "../src/index.ts";

const owner = { kind: "user", login: "ada" } as const;

const CASES = [
  {
    name: "RepoCreationForbiddenError",
    error: new RepoCreationForbiddenError({
      operation: "createRepo",
      owner,
      reason: "resource-not-accessible",
    }),
    ctor: RepoCreationForbiddenError,
    fields: { operation: "createRepo", owner, reason: "resource-not-accessible" },
  },
  {
    name: "UserTokenRequiredError",
    error: new UserTokenRequiredError({ operation: "createRepo", owner }),
    ctor: UserTokenRequiredError,
    fields: { operation: "createRepo", owner },
  },
  {
    name: "GitAuthExpiredError",
    error: new GitAuthExpiredError({ operation: "readFile", kind: "user", refreshable: true }),
    ctor: GitAuthExpiredError,
    fields: { operation: "readFile", kind: "user", refreshable: true },
  },
  {
    name: "GitNotFoundError",
    error: new GitNotFoundError({
      operation: "readFile",
      resource: "file",
      identifier: "spec/vision.md",
    }),
    ctor: GitNotFoundError,
    fields: { operation: "readFile", resource: "file", identifier: "spec/vision.md" },
  },
  {
    name: "GitConflictError",
    error: new GitConflictError({
      operation: "createBranch",
      reason: "exists",
      identifier: "feat/tk-38",
    }),
    ctor: GitConflictError,
    fields: { operation: "createBranch", reason: "exists", identifier: "feat/tk-38" },
  },
  {
    name: "GitRateLimitedError",
    error: new GitRateLimitedError({ operation: "writeCommit", retryAfterMs: 1500 }),
    ctor: GitRateLimitedError,
    fields: { operation: "writeCommit", retryAfterMs: 1500 },
  },
  {
    name: "GitProviderUnavailableError",
    error: new GitProviderUnavailableError({ operation: "listDeployments" }),
    ctor: GitProviderUnavailableError,
    fields: { operation: "listDeployments" },
  },
] as const;

describe.each(CASES)("CA6 $name", ({ name, error, ctor, fields }) => {
  it("sets its name", () => {
    expect(error.name).toBe(name);
  });
  it("is an Error, a GitProviderError and its own class", () => {
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(GitProviderError);
    expect(error).toBeInstanceOf(ctor);
  });
  it("exposes its fields", () => {
    expect(error).toMatchObject(fields);
  });
  it("carries a non-empty message", () => {
    expect(error.message.trim().length).toBeGreaterThan(0);
  });
  it("carries no token or secret", () => {
    const own = Object.keys(error);
    expect(own.filter((key) => /token|secret|password|credential/i.test(key))).toEqual([]);
    expect(error.message).not.toMatch(/ghs_|ghu_|iat-|uat-/);
  });
});

describe("CA6 read-only fields and special cases", () => {
  it("the fields are readonly for the compiler", () => {
    const forbidden = new RepoCreationForbiddenError({
      operation: "createRepo",
      owner,
      reason: "missing-user-token",
    });
    const mutate = () => {
      // @ts-expect-error readonly field
      forbidden.reason = "resource-not-accessible";
      // @ts-expect-error readonly field
      forbidden.owner = owner;
      // @ts-expect-error readonly field
      forbidden.operation = "x";
    };
    expect(typeof mutate).toBe("function");
  });

  it("RepoCreationForbiddenError accepts both reasons and gives a hint for action", () => {
    for (const reason of ["missing-user-token", "resource-not-accessible"] as const) {
      const error = new RepoCreationForbiddenError({ operation: "createRepo", owner, reason });
      expect(error.reason).toBe(reason);
      expect(error.message).toMatch(/GitHub/);
    }
  });

  it("GitRateLimitedError accepts an unknown duration", () => {
    const error = new GitRateLimitedError({ operation: "writeCommit", retryAfterMs: undefined });
    expect(error.retryAfterMs).toBeUndefined();
  });

  it("GitProviderError is the common root and is not a subclass of any of them", () => {
    const root = new GitProviderError("createRepo");
    expect(root).toBeInstanceOf(Error);
    expect(root.operation).toBe("createRepo");
    expect(root).not.toBeInstanceOf(UserTokenRequiredError);
  });
});
