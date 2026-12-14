import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Development settings for `pnpm dev` and `pnpm seed` (KO-016): the repository's `.env` if there is one, then the
 * committed `dev.env` defaults. A variable already set wins over `.env`, which wins over `dev.env`. The shipped API
 * (`src/main.ts`) never calls it.
 */
export function loadDevEnv(root: URL = new URL("../../../", import.meta.url)): void {
  for (const name of [".env", "dev.env"]) {
    const path = fileURLToPath(new URL(name, root));
    if (existsSync(path)) process.loadEnvFile(path);
  }
}
