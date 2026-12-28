import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_PORT, MAIL_LOG, WEB_PORT } from "./constants.ts";

/**
 * The stack of the `journey` project: the real API (simulated AI, local Git, development sign-in) and the real worker
 * on a throwaway Postgres database, plus the production build of the web app in front of them. Nothing is mocked.
 *
 * Sign-in is the magic link: without an SMTP server the worker prints each email in its terminal, and the test reads
 * them from `MAIL_LOG` (a stub mailbox, no Mailpit needed). The database is emptied on every start (`pnpm seed
 * --state empty`), so the journey always begins with a person nobody knows.
 */
const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const databaseUrl =
  process.env.JOURNEY_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/koklo_journey";

{
  const gitRoot = mkdtempSync(join(tmpdir(), "koklo-journey-git-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    APP_ENV: "development",
    NODE_ENV: "development",
    PUBLIC_URL: `http://localhost:${WEB_PORT}`,
    PORT: String(API_PORT),
    GIT_MODE: "local",
    LOCAL_GIT_ROOT: gitRoot,
    KOKLO_LLM: "fake",
    KOKLO_DEV_SIGN_IN: "1",
    KOKLO_SMTP_URL: "",
    // Throwaway key (32 bytes, base64) so that an AI key can be saved.
    KOKLO_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    API_URL: `http://localhost:${API_PORT}`,
  };

  const seed = spawnSync("node", ["src/seed/cli.ts", "--state", "empty"], {
    cwd: root("apps/api"),
    env,
    stdio: "inherit",
  });
  if (seed.status !== 0) {
    console.error(
      `Could not prepare the database ${databaseUrl} (create it first, see e2e/README.md).`,
    );
    process.exit(1);
  }

  mkdirSync(fileURLToPath(new URL(".", import.meta.url)), { recursive: true });
  const mail = createWriteStream(MAIL_LOG);
  const children: ChildProcess[] = [
    spawn("node", ["src/testing/dev-stack.ts"], { cwd: root("apps/api"), env, stdio: "inherit" }),
    spawn("node", ["src/testing/dev-worker.ts"], {
      cwd: root("apps/worker"),
      env,
      stdio: ["ignore", "pipe", "inherit"],
    }),
    spawn(
      "pnpm",
      [
        "--filter",
        "@koklo/web",
        "exec",
        "vite",
        "preview",
        "--port",
        String(WEB_PORT),
        "--strictPort",
        "--bypass-lock",
      ],
      { cwd: root("."), env, stdio: "inherit" },
    ),
  ];
  children[1]?.stdout?.pipe(mail);
  children[1]?.stdout?.pipe(process.stdout);

  let stopping = false;
  const stop = () => {
    stopping = true;
    for (const child of children) child.kill("SIGTERM");
    rmSync(gitRoot, { recursive: true, force: true });
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      stop();
      process.exit(0);
    });
  for (const child of children) {
    child.on("exit", (code, signal) => {
      if (stopping) return;
      console.error(`A process of the journey stack stopped (code ${code}, signal ${signal}).`);
      stop();
      process.exit(1);
    });
  }
}
