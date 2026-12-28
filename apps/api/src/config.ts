import {
  type Operator,
  type PreviewModuleId,
  parseOperator,
  previewModulesOf,
} from "@koklo/contract";
import {
  type GithubAppSettings,
  githubAppFromEnv,
  type KeyRingSettings,
  keyRingFromEnv,
  parseEncryptionKey,
} from "@koklo/github";
import { type LlmMode, llmModeOf } from "@koklo/llm";
import { devSignInEnabled } from "./dev-sign-in.ts";

export type AppEnv = "development" | "test" | "staging" | "production";

export type ApiConfig = {
  readonly databaseUrl: string;
  readonly port: number;
  readonly appEnv: AppEnv;
  /** Public address of the screen (same origin as the API behind the proxy): base of cookies and OAuth returns. */
  readonly publicUrl: string;
  readonly authSecret: string;
  /** Sign-in with GitHub (Better Auth OAuth App); absent: only the email link remains. */
  readonly githubLogin: { clientId: string; clientSecret: string } | undefined;
  /** GitHub App that writes to the spec repositories; absent: `GIT_MODE=local` only. */
  readonly githubApp: (GithubAppSettings & { slug: string | undefined }) | undefined;
  readonly webhookSecret: string | undefined;
  readonly gitMode: "github" | "local";
  /** Encryption key ring for secrets (`KOKLO_ENCRYPTION_KEY`); absent: no AI key can be saved. */
  readonly keyRing: KeyRingSettings | undefined;
  /** `/api/dev/sign-in/<person>`: sign in as a demo person without email (development only, KO-016). */
  readonly devSignIn: boolean;
  /** `open`: anyone can create an account by signing in; `invite-only` (`KOKLO_SIGNUP`): only invited addresses (KO-101). */
  readonly signup: "open" | "invite-only";
  /** `fake` (`KOKLO_LLM=fake`): the simulated AI answers with recorded replies, no key needed (KO-016). */
  readonly llm: LlmMode;
  /** Who runs this Koklo, printed by the legal pages (`KOKLO_OPERATOR`, JSON; docs/legal.md). Unset: placeholders. */
  readonly operator: Operator;
  /** `KOKLO_PREVIEW_MODULES`: the modules of the version being built that this instance turns on (KO-401). */
  readonly previewModules: readonly PreviewModuleId[];
};

const DEV_SECRET = "koklo-dev-secret-ne-pas-utiliser-en-production";

const blank = (value: string | undefined) =>
  value === undefined || value.trim() === "" ? undefined : value;

export function readConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL manquante");
  const appEnv = (env.APP_ENV ?? "development") as AppEnv;
  const deployed = appEnv === "staging" || appEnv === "production";

  const authSecret = blank(env.BETTER_AUTH_SECRET) ?? (deployed ? undefined : DEV_SECRET);
  if (!authSecret || authSecret.length < 32) {
    throw new Error("Invalid configuration (BETTER_AUTH_SECRET: at least 32 characters)");
  }
  const publicUrl = (blank(env.PUBLIC_URL) ?? "http://localhost:5173").replace(/\/+$/, "");

  const loginId = blank(env.GITHUB_CLIENT_ID);
  const loginSecret = blank(env.GITHUB_CLIENT_SECRET);
  if ((loginId === undefined) !== (loginSecret === undefined)) {
    throw new Error(
      "Configuration invalide (GITHUB_CLIENT_ID et GITHUB_CLIENT_SECRET vont ensemble)",
    );
  }

  const signup = blank(env.KOKLO_SIGNUP) ?? "open";
  if (signup !== "open" && signup !== "invite-only") {
    throw new Error(
      `Invalid configuration (KOKLO_SIGNUP: "open" or "invite-only", got "${signup}")`,
    );
  }

  const app = githubAppFromEnv(env);
  const key = blank(env.KOKLO_ENCRYPTION_KEY);
  const keyRing = keyRingFromEnv(
    key === undefined ? undefined : parseEncryptionKey(key),
    blank(env.KOKLO_ENCRYPTION_KEY_VERSION),
    blank(env.KOKLO_ENCRYPTION_KEYS_PREVIOUS),
  );

  return {
    databaseUrl,
    port: Number(env.PORT ?? 4000),
    appEnv,
    publicUrl,
    authSecret,
    githubLogin:
      loginId && loginSecret ? { clientId: loginId, clientSecret: loginSecret } : undefined,
    githubApp: app ? { ...app, slug: blank(env.GITHUB_APP_SLUG) } : undefined,
    webhookSecret: blank(env.GITHUB_WEBHOOK_SECRET),
    gitMode: env.GIT_MODE === "local" ? "local" : "github",
    keyRing,
    signup,
    devSignIn: devSignInEnabled(env),
    llm: llmModeOf(env),
    operator: parseOperator(env.KOKLO_OPERATOR),
    previewModules: previewModulesOf(env.KOKLO_PREVIEW_MODULES),
  };
}
