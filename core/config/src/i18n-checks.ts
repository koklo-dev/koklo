/**
 * Checks behind the message catalogs (KO-013, ADR 0007):
 * - every `src/messages/{locale}.json` has exactly the keys of the reference `fr.json`;
 * - no text is written in JSX in a screen: every text goes through a catalog.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "@babel/parser";

export const REFERENCE_LOCALE = "fr";
const KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){2,}$/;
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  "generated",
  "coverage",
  "fixtures",
  ".turbo",
]);

/** Directories of the repository that hold packages (see pnpm-workspace.yaml). */
export const PACKAGE_ROOTS = ["apps", "core", "modules", "connectors", "packages", "templates"];

function walk(dir: string, visit: (path: string) => void): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(entry) || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, visit);
    else visit(path);
  }
}

/** Every `src/messages` directory with a reference catalog, under the given roots. */
export function findCatalogDirs(root: string, roots: readonly string[] = PACKAGE_ROOTS): string[] {
  const dirs: string[] = [];
  for (const top of roots) {
    walk(join(root, top), (path) => {
      if (path.endsWith(join("src", "messages", `${REFERENCE_LOCALE}.json`))) {
        dirs.push(join(path, ".."));
      }
    });
  }
  return dirs.sort();
}

function readCatalog(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

/** Keys of one translation compared with the reference: what is missing and what is left over. */
function keyDifferences(file: string, reference: Record<string, unknown>, keys: Set<string>) {
  return [
    ...Object.keys(reference)
      .filter((key) => !keys.has(key))
      .map((key) => `${file}: missing key "${key}" (present in fr.json)`),
    ...[...keys]
      .filter((key) => !(key in reference))
      .map((key) => `${file}: extra key "${key}" (absent from fr.json)`),
  ];
}

/**
 * Compares each catalog of a `src/messages` directory with `fr.json`. Each issue names the file and the key, so a
 * contributor adding a language sees the whole list of what is left to translate.
 */
export function catalogIssues(dir: string, root = dir): string[] {
  const name = (file: string) => relative(root, join(dir, file)) || file;
  const reference = readCatalog(join(dir, `${REFERENCE_LOCALE}.json`));
  const issues = Object.keys(reference)
    .filter((key) => !KEY_PATTERN.test(key))
    .map((key) => `${name(`${REFERENCE_LOCALE}.json`)}: key "${key}" is not module.area.meaning`);
  const others = readdirSync(dir)
    .filter((file) => file.endsWith(".json") && file !== `${REFERENCE_LOCALE}.json`)
    .sort();
  if (others.length === 0)
    issues.push(`${relative(root, dir) || dir}: only ${REFERENCE_LOCALE}.json`);
  for (const file of others) {
    const keys = new Set(Object.keys(readCatalog(join(dir, file))));
    issues.push(...keyDifferences(name(file), reference, keys));
  }
  return issues;
}

export interface JsxLiteral {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly text: string;
}

/** Attributes whose value is read by people or by assistive technologies. */
const TEXT_ATTRIBUTES = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "label",
  "placeholder",
  "title",
]);
/** A text is something with a letter in it: punctuation, digits and symbols (`·`, `—`, `+`, `/`) may stay. */
const HAS_LETTER = /\p{L}/u;

interface Node {
  readonly type: string;
  readonly loc?: { readonly start: { readonly line: number; readonly column: number } };
  readonly [key: string]: unknown;
}

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

function children(node: Node): Node[] {
  const found: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "loc" || key === "extra" || key.endsWith("Comments")) continue;
    if (Array.isArray(value)) found.push(...value.filter(isNode));
    else if (isNode(value)) found.push(value);
  }
  return found;
}

/** String literals an expression can evaluate to directly (`"a"`, `x ? "a" : "b"`, `x && "a"`, `` `a ${x}` ``). */
function textLiterals(node: Node): { node: Node; text: string }[] {
  switch (node.type) {
    case "StringLiteral":
      return [{ node, text: node.value as string }];
    case "TemplateLiteral":
      return (node.quasis as Node[]).map((quasi) => ({
        node: quasi,
        text: (quasi.value as { cooked: string | null }).cooked ?? "",
      }));
    case "ConditionalExpression":
      return [...textLiterals(node.consequent as Node), ...textLiterals(node.alternate as Node)];
    case "LogicalExpression":
      return [...textLiterals(node.left as Node), ...textLiterals(node.right as Node)];
    case "JSXExpressionContainer":
      return isNode(node.expression) ? textLiterals(node.expression) : [];
    default:
      return [];
  }
}

function attributeName(node: Node): string | undefined {
  const name = node.name as Node;
  return name.type === "JSXIdentifier" ? (name.name as string) : undefined;
}

/** The texts a single JSX node writes itself (its descendants are visited separately). */
function ownTexts(node: Node): { node: Node; text: string }[] {
  if (node.type === "JSXText") return [{ node, text: node.value as string }];
  if (node.type === "JSXElement" || node.type === "JSXFragment") {
    return (node.children as Node[])
      .filter((child) => child.type === "JSXExpressionContainer")
      .flatMap(textLiterals);
  }
  if (node.type === "JSXAttribute" && isNode(node.value)) {
    const name = attributeName(node);
    return name && TEXT_ATTRIBUTES.has(name) ? textLiterals(node.value) : [];
  }
  return [];
}

/** Text written in JSX: text between tags, text attributes, and string literals rendered as children. */
export function findJsxLiterals(file: string, code: string): JsxLiteral[] {
  const ast = parse(code, { sourceType: "module", plugins: ["jsx", "typescript"] });
  const found: JsxLiteral[] = [];
  const pending: Node[] = [ast.program as unknown as Node];
  while (pending.length > 0) {
    const node = pending.pop() as Node;
    for (const literal of ownTexts(node)) {
      const text = literal.text.replace(/\s+/g, " ").trim();
      const start = literal.node.loc?.start;
      if (HAS_LETTER.test(text) && start) {
        found.push({ file, line: start.line, column: start.column + 1, text });
      }
    }
    pending.push(...children(node));
  }
  return found.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** The screens to check: every `ui/` folder of a module or a template (copied into new modules), and the shell. */
export function findScreenFiles(root: string): string[] {
  const files: string[] = [];
  for (const dir of [join(root, "modules"), join(root, "templates")]) {
    walk(dir, (path) => {
      if (path.endsWith(".tsx") && /[\\/]src[\\/]ui[\\/]/.test(path)) files.push(path);
    });
  }
  for (const dir of [join(root, "apps", "web", "src"), join(root, "core", "shell", "src")]) {
    walk(dir, (path) => {
      if (path.endsWith(".tsx")) files.push(path);
    });
  }
  return files.sort();
}

/** Every hard-coded text in the screens, as `file:line:column "text"`, relative to `root`. */
export function hardCodedTexts(root: string, files = findScreenFiles(root)): string[] {
  return files.flatMap((path) =>
    findJsxLiterals(relative(root, path), readFileSync(path, "utf8")).map(
      ({ file, line, column, text }) => `${file}:${line}:${column} "${text}"`,
    ),
  );
}
