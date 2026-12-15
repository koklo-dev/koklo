import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findDeepImports } from "./deep-imports.ts";

/** Exit code: 0 if there is no deep import, 1 otherwise (messages on stderr). */
export function main(root: string): number {
  const violations = findDeepImports(root);
  for (const { file, specifier, pkg } of violations) {
    console.error(`${file}: deep import "${specifier}" — only the exports of ${pkg} are allowed`);
  }
  return violations.length === 0 ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(resolve(process.argv[2] ?? process.cwd()));
}
