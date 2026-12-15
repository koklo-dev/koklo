import { describe, expect, it } from "vitest";
import {
  isFeatureId,
  isSafeSpecPath,
  isValidBranchName,
  KOKLO_BOT_AUTHOR,
  SPEC_BATCH_ERROR_CODES,
  SPEC_WRITE_QUEUE,
  slugOf,
  specWriteSingletonKey,
} from "../src/index.ts";

describe("spec-write", () => {
  it("names the queue and its serialization key per repository and branch", () => {
    expect(SPEC_WRITE_QUEUE).toBe("spec-write");
    expect(specWriteSingletonKey("repo", "cadrage")).toBe("repo:cadrage");
  });

  it("the bot author is frozen and the list of codes closed", () => {
    expect(Object.isFrozen(KOKLO_BOT_AUTHOR)).toBe(true);
    expect(SPEC_BATCH_ERROR_CODES).toContain("write_conflict");
    expect(SPEC_BATCH_ERROR_CODES).toHaveLength(8);
  });
});

describe("spec-write: identifiers and names", () => {
  it.each(["F-001", "F-1234"])("%s is a feature identifier", (id) => {
    expect(isFeatureId(id)).toBe(true);
  });

  it.each(["", "F-01", "F-001/x", "../x", "f-001", 7, undefined])(
    "%j is not a feature identifier",
    (id) => {
      expect(isFeatureId(id)).toBe(false);
    },
  );

  it.each(["cadrage", "feat/x-y", "release-1.2", "a@b"])("branch %j valid", (name) => {
    expect(isValidBranchName(name)).toBe(true);
  });

  it.each([
    "",
    "@",
    "../x",
    "/x",
    ".git/hooks",
    "a/../b",
    "a//b",
    "fin/",
    "avec espace",
    "x.lock",
    "a/x.lock/b",
    "..",
    "a\\b",
    "a~b",
    "a^b",
    "a:b",
    "a?b",
    "a*b",
    "a[b",
    "a@{b",
    "fin.",
    "ctl\u0007",
    "x".repeat(201),
    undefined,
  ])("branch %j refused", (name) => {
    expect(isValidBranchName(name)).toBe(false);
  });
});

describe("spec-write : specPath", () => {
  it.each(["docs", "docs/spec", "a.b/c-d"])("specPath %j valide", (path) => {
    expect(isSafeSpecPath(path)).toBe(true);
  });

  it.each([
    "",
    "/abs",
    "../x",
    "a/../b",
    "a/./b",
    ".git",
    "a/.GIT/b",
    "docs//spec",
    "a\\b",
    "a\u0000b",
    3,
  ])("specPath %j refused", (path) => {
    expect(isSafeSpecPath(path)).toBe(false);
  });
});

describe("slugOf (TK-103)", () => {
  it("lowercase, without accents, hyphens, 40 characters at most, fallback", () => {
    expect(slugOf("Annulation tardive d'une réservation", "x")).toBe(
      "annulation-tardive-d-une-reservation",
    );
    expect(slugOf("  --Été 2026!  ", "x")).toBe("ete-2026");
    expect(slugOf("a".repeat(60), "x")).toHaveLength(40);
    expect(slugOf("a".repeat(39) + " b", "x")).toBe("a".repeat(39));
    expect(slugOf("!!!", "regle")).toBe("regle");
    expect(slugOf(undefined, "role")).toBe("role");
  });
});
