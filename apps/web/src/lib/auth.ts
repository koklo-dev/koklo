import { emailOTPClient, magicLinkClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Better Auth client: sign-in, sign-out, organizations. Same origin as the API (session cookie). */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  plugins: [organizationClient(), magicLinkClient(), emailOTPClient()],
});

export type ServerConfig = {
  login: { github: boolean; magicLink: boolean };
  /** `invite-only` (`KOKLO_SIGNUP`): only invited addresses can create an account. */
  signup: "open" | "invite-only";
  gitMode: "github" | "local";
  /** The preview modules this instance turns on (`KOKLO_PREVIEW_MODULES`). */
  previewModules?: readonly string[];
};

let serverConfig: Promise<ServerConfig> | undefined;

/**
 * The instance's configuration, asked once per page load and shared (sign-in, Settings, the desktop's preview modules):
 * it only changes when the server restarts. A failed request is not kept.
 */
export function fetchServerConfig(): Promise<ServerConfig> {
  serverConfig ??= requestServerConfig().catch((error: unknown) => {
    serverConfig = undefined;
    throw error;
  });
  return serverConfig;
}

async function requestServerConfig(): Promise<ServerConfig> {
  const response = await fetch("/api/config");
  if (!response.ok) throw new Error(`Unreadable server configuration (HTTP ${response.status})`);
  return (await response.json()) as ServerConfig;
}

/** URL identifier of an organization, derived from its name. */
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
