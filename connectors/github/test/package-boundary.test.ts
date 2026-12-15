import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pkgDir = resolve(import.meta.dirname, "..");
const repoRoot = resolve(pkgDir, "../..");
type Manifest = {
  name: string;
  private: boolean;
  type: string;
  exports: Record<string, unknown>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
  tags?: string[];
  boundaries: { tags: Record<string, { dependencies: { allow: string[] } }> };
};
const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Manifest;
const OCTOKIT_PACKAGES = [
  "@octokit/auth-app",
  "@octokit/core",
  "@octokit/plugin-paginate-rest",
  "@octokit/plugin-rest-endpoint-methods",
  "@octokit/plugin-retry",
  "@octokit/plugin-throttling",
  "@octokit/request-error",
];

const workspacePackages = (): string[] =>
  ["apps", "core", "modules", "connectors", "packages"].flatMap((group) =>
    readdirSync(resolve(repoRoot, group))
      .map((name) => resolve(repoRoot, group, name))
      .filter((dir) => existsSync(resolve(dir, "package.json"))),
  );
const sources = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        if (["node_modules", "dist", ".next", "coverage", ".turbo"].includes(name)) return [];
        const path = resolve(dir, name);
        return statSync(path).isDirectory()
          ? sources(path)
          : /\.(ts|tsx|mjs|js)$/.test(name)
            ? [path]
            : [];
      })
    : [];

describe("CA1 identity and dependencies of @koklo/github", () => {
  const pkg = json(resolve(pkgDir, "package.json"));

  it("is private, ESM, and exposes . and ./testing", () => {
    expect(pkg).toMatchObject({ name: "@koklo/github", private: true, type: "module" });
    expect(Object.keys(pkg.exports).sort()).toEqual([".", "./testing"]);
  });

  it("depends only on the domain in production and on the 7 Octokit packages pinned exactly", () => {
    const deps = pkg.dependencies;
    expect(Object.keys(deps).sort()).toEqual(["@koklo/domain", ...OCTOKIT_PACKAGES].sort());
    expect(deps["@koklo/domain"]).toBe("workspace:*");
    expect(deps).toMatchObject({
      "@octokit/core": "7.0.8",
      "@octokit/auth-app": "8.3.1",
      "@octokit/plugin-rest-endpoint-methods": "18.0.0",
      "@octokit/plugin-paginate-rest": "16.0.0",
      "@octokit/plugin-throttling": "11.0.5",
      "@octokit/plugin-retry": "8.1.1",
      "@octokit/request-error": "7.1.2",
    });
    for (const [name, version] of Object.entries(deps)) {
      if (name.startsWith("@octokit/")) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it("the only workspace dependencies are domain and config", () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies } as Record<
      string,
      string
    >;
    const internal = Object.keys(all).filter((name) => name.startsWith("@koklo/"));
    expect(internal.sort()).toEqual(["@koklo/config", "@koklo/domain"]);
  });

  it("carries the github turbo tag", () => {
    expect(json(resolve(pkgDir, "turbo.json")).tags).toEqual(["github"]);
  });

  it("the root's github tag allows neither delivery, nor api, nor worker, nor db", () => {
    const rules =
      json(resolve(repoRoot, "turbo.json")).boundaries.tags.github?.dependencies.allow ?? [];
    expect(rules).toEqual(expect.arrayContaining(["domain", "config"]));
    for (const forbidden of ["db", "delivery", "api", "worker", "web", "ui", "cli", "rules"]) {
      expect(rules).not.toContain(forbidden);
    }
  });

  it("the production sources only import domain and Octokit", () => {
    const files = sources(resolve(pkgDir, "src"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from "([^".][^"]*)"/g)) {
        expect(specifier, file).toMatch(/^(@koklo\/domain|@octokit\/[a-z-]+|node:[a-z/]+)$/);
      }
    }
  });
});

describe("boundary: domain does not know github, Octokit stays in connectors/github", () => {
  it("no other package depends on Octokit or declares it", () => {
    for (const dir of workspacePackages().filter((d) => d !== pkgDir)) {
      const manifest = readFileSync(resolve(dir, "package.json"), "utf8");
      expect(manifest, dir).not.toMatch(/octokit/i);
    }
    expect(readFileSync(resolve(repoRoot, "package.json"), "utf8")).not.toMatch(/octokit/i);
  });

  it("no source file outside connectors/github imports Octokit", () => {
    for (const dir of workspacePackages().filter((d) => d !== pkgDir)) {
      for (const file of sources(dir)) {
        if (file.endsWith("git-provider-boundary.test.ts")) continue;
        expect(readFileSync(file, "utf8"), file).not.toMatch(/from\s+["'](@octokit\/|octokit["'])/);
      }
    }
  });

  it("domain does not depend on @koklo/github", () => {
    const manifest = json(resolve(repoRoot, "packages/domain/package.json"));
    const all = { ...manifest.dependencies, ...manifest.devDependencies };
    expect(Object.keys(all)).not.toContain("@koklo/github");
    const allowed = json(resolve(repoRoot, "turbo.json")).boundaries.tags.domain?.dependencies
      .allow;
    expect(allowed).toBeDefined();
    expect(allowed).not.toContain("github");
  });

  it("the port stays in domain (git-provider.ts) without depending on github", () => {
    for (const file of sources(resolve(repoRoot, "packages/domain/src"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@koklo\/github/);
    }
  });
});
