import { join } from "node:path";
import type { projects } from "@koklo/db";
import { createOctokitGitProvider, githubAppFromEnv } from "@koklo/github";
import { PermanentGitError, type SpecGit } from "@koklo/sync";
import { githubSpecGit } from "./github-git.ts";
import { LocalGit } from "./local-git.ts";

type Project = typeof projects.$inferSelect;
export type GitFactory = (project: Project) => Promise<SpecGit>;

/**
 * `GIT_MODE=local` : un dépôt nu par projet sous `LOCAL_GIT_ROOT` (développement, contributeurs sans GitHub App).
 * Sinon l'application GitHub (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`), avec l'installation du projet.
 */
export function gitFactoryFromEnv(env: NodeJS.ProcessEnv = process.env): GitFactory {
  if (env.GIT_MODE === "local") {
    const root = env.LOCAL_GIT_ROOT ?? join(process.cwd(), ".koklo", "git");
    return (project) =>
      LocalGit.init(join(root, project.repoOwner, `${project.repoName}.git`), project.branch);
  }
  const app = githubAppFromEnv(env);
  if (!app)
    throw new Error(
      "GitHub App non configurée : GITHUB_APP_ID et GITHUB_APP_PRIVATE_KEY, ou GIT_MODE=local",
    );
  const provider = createOctokitGitProvider({ ...app, now: () => new Date() });
  return async (project) => {
    if (project.installationId === null) {
      throw new PermanentGitError(
        "Le projet n'est relié à aucune installation de l'application GitHub.",
      );
    }
    const owner = { kind: project.repoOwnerKind, login: project.repoOwner };
    return githubSpecGit({
      provider,
      installation: { id: String(project.installationId), owner },
      repo: { owner, name: project.repoName },
      branch: project.branch,
    });
  };
}
