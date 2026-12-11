import type { Actor } from "./deps.ts";

/**
 * Identité de DÉVELOPPEMENT, en attendant les sessions Better Auth (étape 2 du plan) : l'en-tête `x-koklo-dev-user`
 * (ou le paramètre `devUser`, pour EventSource) nomme l'utilisateur. Refusé hors développement et tests.
 */
export function devActorOf(appEnv: string): (request: Request) => Actor | undefined {
  if (appEnv !== "development" && appEnv !== "test") return () => undefined;
  return (request) => {
    const url = new URL(request.url);
    const name = request.headers.get("x-koklo-dev-user") ?? url.searchParams.get("devUser");
    if (!name) return undefined;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return { id: `dev-${slug}`, name, email: `${slug}@koklo.local` };
  };
}
