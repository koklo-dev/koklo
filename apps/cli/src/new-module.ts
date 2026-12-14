import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { isKebabCase } from "@koklo/kit";

/** The repository this command belongs to: `apps/cli/src` is three folders down. */
export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** The id the module template is written with; every spelling of it is replaced by the new module's. */
const TEMPLATE_ID = "module-template";

/** The naming rule of docs/guides/naming.md, stated whole when an id breaks it. */
export const MODULE_ID_RULE =
  "A module id is kebab-case: lowercase letters and digits, words joined by dashes, starting with a letter " +
  "(e.g. notes, google-analytics). See docs/guides/naming.md.";

/** Folders of the template that are built, installed or compiled, never copied. */
const SKIPPED = new Set(["node_modules", "dist", "coverage", ".turbo", "generated"]);

/** The folders holding workspace packages (pnpm-workspace.yaml). */
const PACKAGE_ROOTS = ["apps", "core", "modules", "connectors", "packages", "templates"];

export class NewModuleError extends Error {}

/** The spellings of a module id the template uses: file names, identifiers, message keys and texts. */
export function namesOf(id: string) {
  const words = id.split("-");
  const capitalized = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return {
    /** `google-analytics`: the id, folders, files, operations and permissions. */
    kebab: id,
    /** `googleAnalytics`: variables and message keys. */
    camel: (words[0] ?? "") + capitalized.slice(1).join(""),
    /** `GoogleAnalytics`: components. */
    pascal: capitalized.join(""),
    /** `Google analytics`: the display name. */
    display: [capitalized[0], ...words.slice(1)].join(" "),
  };
}

/** Why an id cannot name a new module, or undefined when it can. */
export function moduleIdIssue(id: string, root = REPO_ROOT): string | undefined {
  if (!isKebabCase(id)) return `Invalid module id "${id}". ${MODULE_ID_RULE}`;
  if (id === TEMPLATE_ID) return `"${id}" is the template's own id: choose the module's name.`;
  if (existsSync(join(root, "modules", id))) return `modules/${id} already exists.`;
  if (workspacePackageNames(root).has(`@koklo/${id}`)) {
    return `A workspace package is already named @koklo/${id}: choose another id.`;
  }
  return undefined;
}

function workspacePackageNames(root: string): Set<string> {
  const names = new Set<string>();
  for (const group of PACKAGE_ROOTS) {
    const dir = join(root, group);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      const manifest = join(dir, entry, "package.json");
      if (!existsSync(manifest)) continue;
      const { name } = JSON.parse(readFileSync(manifest, "utf8")) as { name?: unknown };
      if (typeof name === "string") names.add(name);
    }
  }
  return names;
}

/** Replaces every spelling of the template's id, longest first so none is half replaced. */
function renamer(id: string): (text: string) => string {
  const from = namesOf(TEMPLATE_ID);
  const to = namesOf(id);
  const pairs: [string, string][] = [
    [from.pascal, to.pascal],
    [from.camel, to.camel],
    [from.kebab, to.kebab],
    [from.display, to.display],
  ];
  return (text) => pairs.reduce((result, [a, b]) => result.replaceAll(a, b), text);
}

function copyTemplate(template: string, target: string, rename: (text: string) => string) {
  const written: string[] = [];
  const visit = (from: string, to: string) => {
    for (const entry of readdirSync(from).sort()) {
      if (SKIPPED.has(entry)) continue;
      const source = join(from, entry);
      const destination = join(to, rename(entry));
      if (statSync(source).isDirectory()) {
        mkdirSync(destination, { recursive: true });
        visit(source, destination);
      } else {
        writeFileSync(destination, rename(readFileSync(source, "utf8")));
        written.push(relative(target, destination));
      }
    }
  };
  visit(template, target);
  return written;
}

export interface CreateModuleOptions {
  readonly id: string;
  /** The repository whose `templates/module` is copied, and whose Biome settings format the result. */
  readonly root?: string;
  /** Where the module goes; `<root>/modules/<id>` by default. */
  readonly target?: string;
}

/**
 * Writes a new module from `templates/module`: the template's files with its id replaced by the new one, then
 * formatted with the repository's Biome settings (a longer id makes longer lines). Nothing is left behind on failure.
 */
export function createModule(options: CreateModuleOptions): { dir: string; files: string[] } {
  const root = options.root ?? REPO_ROOT;
  const dir = options.target ?? join(root, "modules", options.id);
  const issue = moduleIdIssue(options.id, root) ?? (existsSync(dir) ? `${dir} exists.` : undefined);
  if (issue) throw new NewModuleError(issue);
  const template = join(root, "templates", "module");
  const staging = `${dir}.partial`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  try {
    const files = copyTemplate(template, staging, renamer(options.id));
    formatModule(template, staging, root);
    mkdirSync(dirname(dir), { recursive: true });
    renameSync(staging, dir);
    return { dir, files: files.sort() };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

function formatModule(template: string, dir: string, root: string) {
  const biome = join(template, "node_modules", ".bin", "biome");
  if (!existsSync(biome)) return;
  const result = spawnSync(biome, ["format", "--write", `--config-path=${root}`, "."], {
    cwd: dir,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new NewModuleError(
      `Biome could not format the module:\n${result.stdout}${result.stderr}`,
    );
  }
}

/** Links the new module into the workspace and compiles its catalogs, so `pnpm dev` and `pnpm test` find it. */
export function installModule(id: string, root = REPO_ROOT, run = runPnpm): void {
  run(["install"], root);
  run(["--filter", `@koklo/${id}`, "messages"], root);
}

function runPnpm(args: readonly string[], cwd: string): void {
  const result = spawnSync("pnpm", args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new NewModuleError(`pnpm ${args.join(" ")} failed.`);
}
