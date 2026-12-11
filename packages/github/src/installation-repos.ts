import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/core";

/** Dépôt accessible à une installation de l'application GitHub. */
export interface InstallationRepo {
  readonly owner: string;
  readonly ownerKind: "organization" | "user";
  readonly name: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

const PER_PAGE = 100;
const MAX_PAGES = 10;

/** Les dépôts qu'une installation ouvre à l'application (1 000 au plus), avec un jeton d'installation. */
export async function listInstallationRepos(
  app: { readonly appId: string; readonly privateKey: string },
  installationId: number,
): Promise<InstallationRepo[]> {
  const octokit = new Octokit({
    authStrategy: createAppAuth,
    auth: { appId: app.appId, privateKey: app.privateKey, installationId },
  });
  const repos: InstallationRepo[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await octokit.request("GET /installation/repositories", {
      per_page: PER_PAGE,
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
    if (data.repositories.length < PER_PAGE) break;
  }
  return repos;
}
