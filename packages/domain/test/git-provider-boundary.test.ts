import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";

const root = resolve(import.meta.dirname, "..");
const srcDir = resolve(root, "src");
const OCTOKIT = /octokit/i;

describe("CA1 no dependency on Octokit in domain", () => {
  it("no file of src mentions octokit or @octokit/*", () => {
    const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(resolve(srcDir, file), "utf8"), file).not.toMatch(OCTOKIT);
    }
  });

  it("package.json does not reference octokit", () => {
    expect(readFileSync(resolve(root, "package.json"), "utf8")).not.toMatch(OCTOKIT);
  });

  it("the port ships in src (git-provider.ts)", () => {
    expect(readdirSync(srcDir)).toContain("git-provider.ts");
  });
});

describe("CA8 public exports of the port", () => {
  it("exports the values: WEBHOOK_EVENTS and the 8 errors", () => {
    for (const name of [
      "WEBHOOK_EVENTS",
      "GitProviderError",
      "RepoCreationForbiddenError",
      "UserTokenRequiredError",
      "GitAuthExpiredError",
      "GitNotFoundError",
      "GitConflictError",
      "GitRateLimitedError",
      "GitProviderUnavailableError",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });
});
