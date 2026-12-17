import { join } from "node:path";
import { HeadMovedError, PermanentGitError, SPEC_MANIFEST } from "@koklo/sync";
import { LocalGit } from "./local-git.ts";
import {
  CreationFailureError,
  type CreationProject,
  INITIAL_COMMIT_MESSAGE,
  manifestPath,
  type RepositoryHost,
  underSpecPath,
} from "./repository-host.ts";

/** Where a project's bare repository is: `<root>/<owner>/<name>.git`, under `.koklo/git/` unless told otherwise. */
export const localRepositoryPath = (root: string, owner: string, name: string) =>
  join(root, owner, `${name}.git`);

/**
 * `GIT_MODE=local` (development, contributors without a GitHub App): one bare repository per project. Nothing can be
 * refused or unreachable, but the disk can fail: that is `unavailable`, and a retry tries again.
 */
export function localRepositoryHost(root: string): RepositoryHost {
  const pathOf = (project: CreationProject) =>
    localRepositoryPath(root, project.repoOwner, project.repoName);
  const reached = async (project: CreationProject) => {
    try {
      return await LocalGit.init(pathOf(project), project.branch);
    } catch (error) {
      throw new CreationFailureError("unavailable", { cause: error });
    }
  };
  return {
    async create(project) {
      await reached(project);
      return { name: project.repoName, branch: project.branch };
    },
    async check(project) {
      await reached(project);
    },
    async layDownSpec(project, files) {
      const git = await reached(project);
      try {
        const head = await git.head();
        const manifest = manifestPath(project);
        if ((await git.listFiles(head.sha)).some((file) => file.path === manifest)) {
          return "present";
        }
        await git.commit({
          expectedHeadSha: head.sha,
          message: INITIAL_COMMIT_MESSAGE,
          files: underSpecPath(project, files),
        });
        return "written";
      } catch (error) {
        if (error instanceof HeadMovedError || error instanceof PermanentGitError) {
          throw new CreationFailureError("unavailable", { cause: error });
        }
        throw new CreationFailureError("unexpected", { cause: error });
      }
    },
  };
}
