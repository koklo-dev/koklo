import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import type { GithubRepo } from "@koklo/contract";
import type { GithubAppSettings } from "@koklo/github";
import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/core";

/** Chemin du retour de GitHub après l'installation (« Setup URL » de l'application). */
export const INSTALL_CALLBACK_PATH = "/api/github/callback";

/** Un état d'installation vaut 15 minutes. */
const STATE_TTL_MS = 15 * 60_000;
const MAX_STATE_LENGTH = 1024;
const MAX_REPO_PAGES = 10;

export type InstallState = { nonce: string; userId: string; organizationId: string; exp: number };

export type VerifiedInstallation = {
  installationId: number;
  accountLogin: string;
  accountType: "Organization" | "User";
};

/** Ce que l'API demande à GitHub ; un faux le remplace dans les tests. */
export type GithubAccess = {
  installUrl(state: string): string;
  /**
   * Prouve que la personne revenue de GitHub voit bien cette installation avec son propre jeton : sans cette preuve,
   * n'importe qui pourrait rattacher l'installation d'un autre à son organisation et écrire dans ses dépôts.
   */
  verifyInstallation(code: string, installationId: number): Promise<VerifiedInstallation | null>;
  listRepos(installationId: number): Promise<GithubRepo[]>;
};

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/** État signé (HMAC-SHA256, clé dérivée du secret des sessions) ; l'usage unique est vérifié en base. */
export function createStateSigner(secret: string, now: () => number = Date.now) {
  const key = Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), "github-install-state", 32));
  const sign = (payload: string) => b64(createHmac("sha256", key).update(payload).digest());
  return {
    issue(scope: { userId: string; organizationId: string }): InstallState & { state: string } {
      const claim = { nonce: b64(randomBytes(18)), ...scope, exp: now() + STATE_TTL_MS };
      const payload = b64(JSON.stringify(claim));
      return { ...claim, state: `${payload}.${sign(payload)}` };
    },
    verify(state: string): InstallState | null {
      if (state.length > MAX_STATE_LENGTH) return null;
      const [payload, signature, extra] = state.split(".");
      if (!payload || !signature || extra !== undefined) return null;
      const expected = Buffer.from(sign(payload));
      const received = Buffer.from(signature);
      if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
      try {
        const claim = JSON.parse(
          Buffer.from(payload, "base64url").toString("utf8"),
        ) as InstallState;
        const valid =
          typeof claim.nonce === "string" &&
          typeof claim.userId === "string" &&
          typeof claim.organizationId === "string" &&
          typeof claim.exp === "number";
        return valid && claim.exp > now() ? claim : null;
      } catch {
        return null;
      }
    },
  };
}

type Fetch = typeof fetch;

export function githubAccess(
  app: GithubAppSettings & { slug: string | undefined },
  fetchImpl: Fetch = fetch,
): GithubAccess | undefined {
  const { slug, clientId, clientSecret } = app;
  if (!slug || !clientId || !clientSecret) return undefined;
  const octokitFor = (installationId: number) =>
    new Octokit({
      authStrategy: createAppAuth,
      auth: { appId: app.appId, privateKey: app.privateKey, installationId },
    });

  return {
    installUrl: (state) =>
      `https://github.com/apps/${encodeURIComponent(slug)}/installations/new?state=${encodeURIComponent(state)}`,

    async verifyInstallation(code, installationId) {
      const tokenResponse = await fetchImpl("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
      });
      const token = (await tokenResponse.json()) as { access_token?: string };
      if (!tokenResponse.ok || !token.access_token) return null;
      for (let page = 1; page <= MAX_REPO_PAGES; page++) {
        const response = await fetchImpl(
          `https://api.github.com/user/installations?per_page=100&page=${page}`,
          {
            headers: {
              accept: "application/vnd.github+json",
              authorization: `Bearer ${token.access_token}`,
              "x-github-api-version": "2022-11-28",
            },
          },
        );
        if (!response.ok) return null;
        const body = (await response.json()) as {
          installations: { id: number; account: { login: string; type: string } | null }[];
        };
        const found = body.installations.find((installation) => installation.id === installationId);
        if (found?.account) {
          return {
            installationId,
            accountLogin: found.account.login,
            accountType: found.account.type === "User" ? "User" : "Organization",
          };
        }
        if (body.installations.length < 100) return null;
      }
      return null;
    },

    async listRepos(installationId) {
      const octokit = octokitFor(installationId);
      const repos: GithubRepo[] = [];
      for (let page = 1; page <= MAX_REPO_PAGES; page++) {
        const { data } = await octokit.request("GET /installation/repositories", {
          per_page: 100,
          page,
        });
        for (const repo of data.repositories) {
          repos.push({
            owner: repo.owner.login,
            ownerKind: repo.owner.type === "User" ? "user" : "organization",
            name: repo.name,
            defaultBranch: repo.default_branch,
            private: repo.private,
          });
        }
        if (data.repositories.length < 100) break;
      }
      return repos;
    },
  };
}
