export type ApiConfig = {
  readonly databaseUrl: string;
  readonly port: number;
  readonly appEnv: "development" | "test" | "staging" | "production";
  readonly webhookSecret: string | undefined;
};

export function readConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL manquante");
  const appEnv = (env.APP_ENV ?? "development") as ApiConfig["appEnv"];
  return {
    databaseUrl,
    port: Number(env.PORT ?? 4000),
    appEnv,
    webhookSecret: env.GITHUB_WEBHOOK_SECRET,
  };
}
