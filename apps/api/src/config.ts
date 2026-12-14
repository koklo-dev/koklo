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
  /** Adresse publique de l'écran (même origine que l'API derrière le proxy) : base des cookies et des retours OAuth. */
  readonly publicUrl: string;
  readonly authSecret: string;
  /** Connexion avec GitHub (OAuth App de Better Auth) ; absente : seul le lien par e-mail reste. */
  readonly githubLogin: { clientId: string; clientSecret: string } | undefined;
  /** Application GitHub qui écrit dans les dépôts de spec ; absente : `GIT_MODE=local` uniquement. */
  readonly githubApp: (GithubAppSettings & { slug: string | undefined }) | undefined;
  readonly webhookSecret: string | undefined;
  readonly gitMode: "github" | "local";
  /** Porte-clés de chiffrement des secrets (`KOKLO_ENCRYPTION_KEY`) ; absent : aucune clé d'IA enregistrable. */
  readonly keyRing: KeyRingSettings | undefined;
  /** `/api/dev/sign-in/<person>`: sign in as a demo person without email (development only, KO-016). */
  readonly devSignIn: boolean;
  /** `fake` (`KOKLO_LLM=fake`): the simulated AI answers with recorded replies, no key needed (KO-016). */
  readonly llm: LlmMode;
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
    throw new Error("Configuration invalide (BETTER_AUTH_SECRET : 32 caractères au moins)");
  }
  const publicUrl = (blank(env.PUBLIC_URL) ?? "http://localhost:5173").replace(/\/+$/, "");

  const loginId = blank(env.GITHUB_CLIENT_ID);
  const loginSecret = blank(env.GITHUB_CLIENT_SECRET);
  if ((loginId === undefined) !== (loginSecret === undefined)) {
    throw new Error(
      "Configuration invalide (GITHUB_CLIENT_ID et GITHUB_CLIENT_SECRET vont ensemble)",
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
    devSignIn: devSignInEnabled(env),
    llm: llmModeOf(env),
  };
}
