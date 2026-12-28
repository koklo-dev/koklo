import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The worker of the development stack (`pnpm dev`, KO-016): loads the repository's `.env` if there is one, then the
 * committed `dev.env` defaults (a variable already set wins), then starts the worker with the simulated AI
 * when `KOKLO_LLM=fake`. The image starts `src/main.ts` directly.
 */
for (const name of [".env", "dev.env"]) {
  const path = fileURLToPath(new URL(`../../../${name}`, import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}
await import("./testing/dev-worker.ts");
