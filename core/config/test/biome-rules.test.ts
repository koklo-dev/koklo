import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const configDir = fileURLToPath(new URL("..", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));

function biomeCi(file: string) {
  return spawnSync(
    "pnpm",
    ["exec", "biome", "ci", `--config-path=${configDir}`, `${fixtures}${file}`],
    { cwd: configDir, encoding: "utf8" },
  );
}

describe("règles Biome partagées", () => {
  it("rejette une fonction de 51 lignes (noExcessiveLinesPerFunction)", () => {
    const result = biomeCi("function-51-lines.ts");
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain("noExcessiveLinesPerFunction");
  });

  it("accepte une fonction de 50 lignes", () => {
    const result = biomeCi("function-50-lines.ts");
    expect(result.stdout + result.stderr).not.toContain("noExcessiveLinesPerFunction");
    expect(result.status).toBe(0);
  });

  // KO-018: file names are kebab-case, components included (docs/guides/naming.md).
  it("rejects a PascalCase component file (useFilenamingConvention)", () => {
    const result = biomeCi("naming/TicketCard.tsx");
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain("useFilenamingConvention");
  });

  it("accepts the kebab-case component file", () => {
    const result = biomeCi("naming/ticket-card.tsx");
    expect(result.stdout + result.stderr).not.toContain("useFilenamingConvention");
    expect(result.status).toBe(0);
  });
});

// KO-009, ADR 0007: CSS and style objects use logical properties only. The plugins are wired in the root
// biome.json (plugin paths in an extended config resolve against the working directory, not the config).
describe("logical CSS properties (Biome plugins)", () => {
  const plugins = ["logical-css.grit", "logical-style-object.grit"].map((name) =>
    fileURLToPath(new URL(`../biome-plugins/${name}`, import.meta.url)),
  );

  function lintWithPlugins(fixture: string) {
    const dir = mkdtempSync(join(tmpdir(), "koklo-logical-"));
    writeFileSync(join(dir, "biome.json"), JSON.stringify({ plugins }));
    copyFileSync(`${fixtures}logical-css/${fixture}`, join(dir, fixture));
    const result = spawnSync(
      "pnpm",
      ["exec", "biome", "lint", `--config-path=${dir}`, join(dir, fixture)],
      {
        cwd: configDir,
        encoding: "utf8",
      },
    );
    return { status: result.status, output: result.stdout + result.stderr };
  }

  it("is enabled in the root configuration", () => {
    const root = JSON.parse(readFileSync(new URL("../../../biome.json", import.meta.url), "utf8"));
    expect(root.plugins).toEqual([
      "./core/config/biome-plugins/logical-css.grit",
      "./core/config/biome-plugins/logical-style-object.grit",
      "./core/config/biome-plugins/no-local-time.grit",
    ]);
  });

  it("rejects physical properties and values in CSS", () => {
    const { status, output } = lintWithPlugins("physical.css");
    expect(status).not.toBe(0);
    expect(output.match(/Physical CSS property:/g)).toHaveLength(4);
    expect(output).toContain("Physical CSS value");
  });

  it("accepts logical properties in CSS", () => {
    const { status, output } = lintWithPlugins("logical.css");
    expect(output).not.toContain("Physical CSS");
    expect(status).toBe(0);
  });

  it("rejects physical properties in React style objects", () => {
    const { status, output } = lintWithPlugins("physical-style.tsx");
    expect(status).not.toBe(0);
    expect(output).toContain("Physical CSS property in a style object");
  });

  it("accepts logical properties in React style objects", () => {
    const { status, output } = lintWithPlugins("logical-style.tsx");
    expect(output).not.toContain("Physical CSS");
    expect(status).toBe(0);
  });
});

// KO-023, ADR 0007: dates, numbers and amounts go through @koklo/kit/format, in the reader's locale and time zone.
describe("no runtime locale or local time (Biome plugin)", () => {
  const plugin = fileURLToPath(new URL("../biome-plugins/no-local-time.grit", import.meta.url));

  function lint(fixture: string) {
    const dir = mkdtempSync(join(tmpdir(), "koklo-local-time-"));
    writeFileSync(join(dir, "biome.json"), JSON.stringify({ plugins: [plugin] }));
    copyFileSync(`${fixtures}local-time/${fixture}`, join(dir, fixture));
    const result = spawnSync(
      "pnpm",
      ["exec", "biome", "lint", `--config-path=${dir}`, join(dir, fixture)],
      { cwd: configDir, encoding: "utf8" },
    );
    return { status: result.status, output: result.stdout + result.stderr };
  }

  it("fails CI for new Date().toLocaleString() in a module", () => {
    const { status, output } = lint("module-operation.ts");
    expect(status).not.toBe(0);
    expect(output).toContain("Locale-dependent formatting: use ctx.format or useFormat()");
  });

  it("rejects toLocale*String, local getters and setters, and Date calendar arithmetic", () => {
    const { status, output } = lint("forbidden.ts");
    expect(status).not.toBe(0);
    expect(output.match(/Locale-dependent formatting/g)).toHaveLength(3);
    expect(output.match(/Local Date getter or setter/g)).toHaveLength(3);
    expect(output.match(/Date calendar arithmetic/g)).toHaveLength(2);
    expect(output.match(/Date built in the runtime's local time zone/g)).toHaveLength(2);
  });

  it("accepts instants, UTC getters, string case mapping and Intl with a time zone", () => {
    const { status, output } = lint("allowed.ts");
    expect(output).not.toContain("ADR 0007");
    expect(status).toBe(0);
  });
});
