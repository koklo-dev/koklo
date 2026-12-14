/**
 * `pnpm e2e:screens [Board...]`: builds what the comparison needs (turbo cache makes it quick), then compares the
 * given boards (all when none) with their built screens. The report is in `e2e/screens-report/index.html`.
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadIndex } from "./screens-index.ts";

const e2e = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const boards = process.argv.slice(2).filter((arg) => arg !== "--");
const known = loadIndex().boards;
const unknown = boards.filter((board) => !known[board]);
if (unknown.length > 0) {
  console.error(`Not in docs/screens/index.json: ${unknown.join(", ")}`);
  process.exit(2);
}

const run = (args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env) => {
  const { status } = spawnSync("pnpm", args, { cwd, stdio: "inherit", env });
  return status ?? 1;
};

const built = run(
  ["build", "--filter=@koklo/web...", "--output-logs=errors-only"],
  resolve(e2e, ".."),
);
if (built !== 0) process.exit(built);
const status = run(["exec", "playwright", "test", "--project", "screens"], e2e, {
  ...process.env,
  KOKLO_BOARD: boards.join(","),
});
console.log(`\nReport: ${resolve(e2e, "screens-report/index.html")}`);
process.exit(status);
