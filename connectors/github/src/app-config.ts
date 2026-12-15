/**
 * The epic's GitHub App (git provider), read from the environment by the API and the worker with
 * the same rules. Distinct from Better Auth's OAuth App (other credentials, never read here).
 * `clientId` and `clientSecret` go together and are optional: they only serve user tokens,
 * a flow not implemented today.
 */
export interface GithubAppSettings {
  appId: string;
  privateKey: string;
  clientId?: string;
  clientSecret?: string;
}

type Env = Readonly<Record<string, string | undefined>>;

/** GitHub App pairs, each all-or-nothing (empty value = not provided). */
const APP_IDENTITY = ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY"] as const;
const APP_CLIENT = ["GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET"] as const;
const PAIR_RULE = "fournir les deux variables ou aucune";

/**
 * PEM key as the infrastructure provides it: one base64 line (`GH_APP_PRIVATE_KEY`, see
 * docs/quality-and-operations.md), or a PEM whose line breaks are literal `\n`.
 */
function pemOf(value: string): string {
  if (value.includes("-----BEGIN")) {
    return value.replaceAll("\\n", "\n");
  }
  const decoded = Buffer.from(value, "base64").toString("utf8");
  return decoded.includes("-----BEGIN") ? decoded : value;
}

/**
 * Reads an all-or-nothing pair: `undefined` if no variable is set, both values
 * if they are; only one set = an error that names the other (never a received value).
 */
function pairOf(
  env: Env,
  names: readonly [string, string],
  role: string,
): [string, string] | undefined {
  const given = names.filter((name) => (env[name] ?? "") !== "");
  if (given.length === 0) {
    return undefined;
  }
  const missing = names.filter((name) => !given.includes(name));
  if (missing.length > 0) {
    throw new Error(
      `Configuration invalide (GitHub App : ${missing.join(", ")} manquante(s) ; ${role})`,
    );
  }
  return [env[names[0]] as string, env[names[1]] as string];
}

/**
 * ID + private key form the App's required pair (neither = no App); the client
 * credentials form a second, optional pair. A client given without an App fails by naming the ID.
 */
export function githubAppFromEnv(env: Env): GithubAppSettings | undefined {
  const identity = pairOf(env, APP_IDENTITY, PAIR_RULE);
  if (!identity) {
    if (APP_CLIENT.some((name) => (env[name] ?? "") !== "")) {
      throw new Error(
        "Configuration invalide (GitHub App : GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY manquante(s) ; les identifiants client exigent l'App)",
      );
    }
    return undefined;
  }
  const client = pairOf(env, APP_CLIENT, PAIR_RULE);
  return {
    appId: identity[0],
    privateKey: pemOf(identity[1]),
    ...(client ? { clientId: client[0], clientSecret: client[1] } : {}),
  };
}
