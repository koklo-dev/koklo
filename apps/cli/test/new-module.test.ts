import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  createModule,
  installModule,
  MODULE_ID_RULE,
  moduleIdIssue,
  NewModuleError,
  namesOf,
  REPO_ROOT,
} from "../src/new-module.ts";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const TEMPLATE = join(REPO_ROOT, "templates", "module");
const scratch = mkdtempSync(join(tmpdir(), "koklo-new-module-"));

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** Runs a tool of the template's own toolchain in the generated module, as `pnpm test` would. */
function run(dir: string, tool: string, args: string[]) {
  const result = spawnSync(join(dir, "node_modules", ".bin", tool), args, {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/** Every file of a generated module, its paths and contents, to look for what the template left behind. */
function everything(dir: string, files: readonly string[]): string {
  return files.map((file) => `${file}\n${readFileSync(join(dir, file), "utf8")}`).join("\n");
}

describe("koklo new module: the id (KO-015)", () => {
  it("refuses Notes and states the naming rule", () => {
    expect(moduleIdIssue("Notes")).toBe(`Invalid module id "Notes". ${MODULE_ID_RULE}`);
    expect(MODULE_ID_RULE).toContain("kebab-case");
    for (const id of ["notes_app", "2notes", "notes-", "-notes", "no tes", ""]) {
      expect(moduleIdIssue(id)).toContain(MODULE_ID_RULE);
    }
    expect(() => createModule({ id: "Notes", target: join(scratch, "Notes") })).toThrow(
      NewModuleError,
    );
    expect(existsSync(join(scratch, "Notes"))).toBe(false);
  });

  it("refuses from the command line, with the rule, and writes nothing", () => {
    const result = spawnSync(process.execPath, [MAIN, "new", "module", "Notes"], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Invalid module id "Notes". ${MODULE_ID_RULE}`);
    expect(existsSync(join(REPO_ROOT, "modules", "Notes"))).toBe(false);
  });

  it("refuses an existing module, the template's id and a workspace package's name", () => {
    expect(moduleIdIssue("example")).toBe("modules/example already exists.");
    expect(moduleIdIssue("module-template")).toContain("template's own id");
    expect(moduleIdIssue("kit")).toContain("@koklo/kit");
    expect(moduleIdIssue("notes")).toBeUndefined();
  });

  it("spells the id for files, identifiers and texts", () => {
    expect(namesOf("google-analytics")).toEqual({
      kebab: "google-analytics",
      camel: "googleAnalytics",
      pascal: "GoogleAnalytics",
      display: "Google analytics",
    });
  });
});

describe("koklo new module notes (KO-015)", () => {
  const dir = join(scratch, "modules", "notes");
  let files: string[] = [];

  it("writes a complete module named notes", () => {
    files = createModule({ id: "notes", target: dir }).files;
    expect(files).toEqual(
      expect.arrayContaining([
        "koklo.module.ts",
        "README.md",
        "package.json",
        "turbo.json",
        "project.inlang/settings.json",
        "src/domain/title.ts",
        "src/operations/check-title.ts",
        "src/privacy.ts",
        "src/ui/app/notes-screen.tsx",
        "src/ui/widgets/notes-widget.tsx",
        "src/messages/fr.json",
        "src/messages/en.json",
        "test/domain.test.ts",
        "test/operation.test.ts",
        "test/catalogs.test.ts",
      ]),
    );
    expect(everything(dir, files)).not.toMatch(/module-template|moduleTemplate|ModuleTemplate/i);
    expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name).toBe("@koklo/notes");
    expect(readFileSync(join(dir, "turbo.json"), "utf8")).toContain('"module"');
  });

  it("whose tests, types and lint pass", () => {
    // The same dependencies as the template: its installed toolchain stands in for `pnpm install`.
    symlinkSync(join(TEMPLATE, "node_modules"), join(dir, "node_modules"), "dir");
    const outdir = "./src/generated/paraglide";
    const messages = run(dir, "paraglide-js", ["compile", "--outdir", outdir, "--silent"]);
    expect(messages).toEqual({ status: 0, output: "" });
    const tests = run(dir, "vitest", ["run", "--coverage"]);
    expect(tests.output).toMatch(/Tests\s+10 passed/);
    expect(tests.status).toBe(0);
    expect(run(dir, "tsc", ["--noEmit"])).toEqual({ status: 0, output: "" });
    const lint = run(dir, "biome", ["ci", `--config-path=${REPO_ROOT}`, "."]);
    expect(lint.output).not.toContain("error");
    expect(lint.status).toBe(0);
  }, 180_000);
});

describe("koklo new module: longer ids, existing folders, linking (KO-015)", () => {
  it("names everything after a two-word id and keeps the lines Biome's width", () => {
    const dir = join(scratch, "modules", "google-analytics-reports");
    const { files } = createModule({ id: "google-analytics-reports", target: dir });
    const manifest = readFileSync(join(dir, "koklo.module.ts"), "utf8");
    expect(manifest).toContain('id: "google-analytics-reports"');
    expect(manifest).toContain("export const googleAnalyticsReports = defineModule(");
    expect(manifest).toContain('"googleAnalyticsReports.app.title"');
    expect(files).toContain("src/ui/app/google-analytics-reports-screen.tsx");
    const screen = readFileSync(
      join(dir, "src/ui/app/google-analytics-reports-screen.tsx"),
      "utf8",
    );
    expect(screen).toContain("export default function GoogleAnalyticsReportsScreen(");
    expect(readFileSync(join(dir, "README.md"), "utf8")).toMatch(/^# Google analytics reports/);
    symlinkSync(join(TEMPLATE, "node_modules"), join(dir, "node_modules"), "dir");
    expect(run(dir, "biome", ["ci", `--config-path=${REPO_ROOT}`, "."]).status).toBe(0);
  });

  it("refuses to write over an existing folder", () => {
    expect(() => createModule({ id: "notes", target: join(scratch, "modules", "notes") })).toThrow(
      /exists/,
    );
  });

  it("links the module into the workspace, then compiles its messages", () => {
    const calls: string[] = [];
    installModule("notes", "/repo", (args, cwd) => {
      calls.push(`${cwd}: pnpm ${args.join(" ")}`);
    });
    expect(calls).toEqual(["/repo: pnpm install", "/repo: pnpm --filter @koklo/notes messages"]);
  });
});
