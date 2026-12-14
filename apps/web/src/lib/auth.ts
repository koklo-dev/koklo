import { magicLinkClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Client de Better Auth : connexion, déconnexion, organisations. Même origine que l'API (cookie de session). */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  plugins: [organizationClient(), magicLinkClient()],
});

export type ServerConfig = {
  login: { github: boolean; magicLink: boolean };
  gitMode: "github" | "local";
};

export async function fetchServerConfig(): Promise<ServerConfig> {
  const response = await fetch("/api/config");
  if (!response.ok) throw new Error(`Unreadable server configuration (HTTP ${response.status})`);
  return (await response.json()) as ServerConfig;
}

/** Identifiant d'URL d'une organisation, tiré de son nom. */
export function slugOf(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "organisation"}-${Math.random().toString(36).slice(2, 6)}`;
}
