import { join } from "node:path";
import type { projects } from "@koklo/db";
import { createOctokitGitProvider, githubAppFromEnv } from "@koklo/github";
import { PermanentGitError, type SpecGit } from "@koklo/sync";
import { githubSpecGit } from "./github-git.ts";
import { githubRepositoryHost } from "./github-host.ts";
import { LocalGit } from "./local-git.ts";
import { localRepositoryHost } from "./local-host.ts";
import type { RepositoryHost } from "./repository-host.ts";

type Project = typeof projects.$inferSelect;
export type GitFactory = (project: Project) => Promise<SpecGit>;

/** What the factory tells its host: the installation of an organization lost its access to GitHub. */
export interface GitFactoryHooks {
  onTokenExpired(installation: { organizationId: string; installationId: number }): Promise<void>;
  /** GitHub gave the installation a token and answered with it: any mark of an expired access is taken off. */
  onTokenWorking(installation: { organizationId: string; installationId: number }): Promise<void>;
}

/**
 * `GIT_MODE=local`: one bare repository per project under `LOCAL_GIT_ROOT` (development, contributors without a GitHub
 * App). Otherwise the GitHub App (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`), with the project's installation.
 */
export function gitFactoryFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  hooks?: GitFactoryHooks,
): GitFactory {
  if (env.GIT_MODE === "local") {
    const root = env.LOCAL_GIT_ROOT ?? join(process.cwd(), ".koklo", "git");
    return (project) =>
      LocalGit.init(join(root, project.repoOwner, `${project.repoName}.git`), project.branch);
  }
  const app = githubAppFromEnv(env);
  if (!app)
    throw new Error(
      "GitHub App not configured: GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY, or GIT_MODE=local",
    );
  const provider = createOctokitGitProvider({ ...app, now: () => new Date() });
  return async (project) => {
    if (project.installationId === null) {
      throw new PermanentGitError(
        "The project is not linked to any installation of the GitHub App.",
      );
    }
    const owner = { kind: project.repoOwnerKind, login: project.repoOwner };
    return githubSpecGit({
      provider,
      installation: { id: String(project.installationId), owner },
      repo: { owner, name: project.repoName },
      branch: project.branch,
      ...(hooks
        ? {
            onAuthExpired: () =>
              hooks.onTokenExpired({
                organizationId: project.organizationId,
                installationId: Number(project.installationId),
              }),
            onAuthWorking: () =>
              hooks.onTokenWorking({
                organizationId: project.organizationId,
                installationId: Number(project.installationId),
              }),
          }
        : {}),
    });
  };
}

/**
 * Where project repositories are made (KO-106): the disk under `LOCAL_GIT_ROOT` with `GIT_MODE=local`, otherwise the
 * organization's GitHub installation.
 */
export function repositoryHostFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  hooks?: Pick<GitFactoryHooks, "onTokenExpired">,
): RepositoryHost {
  if (env.GIT_MODE === "local") {
    return localRepositoryHost(env.LOCAL_GIT_ROOT ?? join(process.cwd(), ".koklo", "git"));
  }
  const app = githubAppFromEnv(env);
  if (!app) {
    throw new Error(
      "GitHub App not configured: GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY, or GIT_MODE=local",
    );
  }
  return githubRepositoryHost({
    provider: createOctokitGitProvider({ ...app, now: () => new Date() }),
    ...(hooks ? { onTokenExpired: hooks.onTokenExpired } : {}),
  });
}
