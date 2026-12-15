import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { main } from "../src/check-deep-imports.ts";
import { findDeepImports } from "../src/deep-imports.ts";

const configDir = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures/boundaries/", import.meta.url));
const rootTurbo = JSON.parse(readFileSync(join(repoRoot, "turbo.json"), "utf8"));

const workdirs: string[] = [];

/** Copies the fixture outside the repository and applies the root turbo.json's `boundaries` rules to it. */
function turboBoundaries(fixture: string) {
  const dir = mkdtempSync(join(tmpdir(), "koklo-boundaries-"));
  workdirs.push(dir);
  cpSync(join(fixtures, fixture), dir, { recursive: true });
  writeFileSync(
    join(dir, "turbo.json"),
    JSON.stringify({ tasks: {}, boundaries: rootTurbo.boundaries }),
  );
  const result = spawnSync(join(repoRoot, "node_modules/.bin/turbo"), ["boundaries"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1" },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

afterAll(() => {
  for (const dir of workdirs) rmSync(dir, { recursive: true, force: true });
});

describe("boundaries between packages (turbo boundaries)", () => {
  it("accepts a workspace that follows §16.4", () => {
    const result = turboBoundaries("valid");
    expect(result.output).not.toMatch(/error/i);
    expect(result.status).toBe(0);
  });

  it("refuses that `domain` depends on `db`", () => {
    const result = turboBoundaries("domain-depends-on-db");
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("@fixture/db");
  });
});

describe("core, modules and connectors layout (KO-001, ADR 0004)", () => {
  it("accepts a module on kit, ui and shell and a connector on kit", () => {
    const result = turboBoundaries("layout-valid");
    expect(result.output).toContain("no issues found");
    expect(result.status).toBe(0);
  });

  it("rejects a module that imports the database and names the import", () => {
    const result = turboBoundaries("module-depends-on-db");
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("@fixture/db");
    expect(result.output).toContain("@fixture/notes");
  });

  it("rejects a connector that imports anything but the kit", () => {
    const result = turboBoundaries("connector-depends-on-ui");
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("@fixture/ui");
  });

  it("rejects a core package that imports a module", () => {
    const result = turboBoundaries("core-depends-on-module");
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("@fixture/notes");
  });
});

describe("imports profonds (check-deep-imports)", () => {
  it("refuses a deep import (pkg/src/...) in a fixture", () => {
    const result = spawnSync(
      process.execPath,
      [join(configDir, "src/check-deep-imports.ts"), join(fixtures, "deep-import")],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('"@fixture/ui/src/button"');
  });

  it("accepts an import through the declared exports", () => {
    expect(findDeepImports(join(fixtures, "valid"))).toEqual([]);
  });

  it("refuses any subpath of a package without `exports`", () => {
    const violations = findDeepImports(join(fixtures, "deep-import"));
    expect(violations).toEqual([
      {
        file: join("packages", "web", "src", "index.ts"),
        specifier: "@fixture/ui/src/button",
        pkg: "@fixture/ui",
      },
    ]);
  });

  it("honours the `*` patterns of exports and ignores folders without a package", () => {
    const dir = mkdtempSync(join(tmpdir(), "koklo-exports-"));
    workdirs.push(dir);
    const write = (path: string, content: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    };
    write("pnpm-workspace.yaml", 'packages:\n  - "libs/*"\n  - tools\n');
    write("libs/ui/package.json", '{"name":"ui","exports":{"./parts/*.ts":"./src/*.ts"}}');
    write("libs/app/package.json", '{"name":"app"}');
    write("libs/app/src/a.ts", 'import "ui/parts/a.ts"; import("ui/src/a.ts"); require("ui");');
    write("libs/empty/readme.md", "pas un paquet");

    expect(findDeepImports(dir).map((found) => found.specifier)).toEqual(["ui/src/a.ts"]);
  });

  it("the real repository contains no deep import", () => {
    expect(main(repoRoot)).toBe(0);
  });
});
