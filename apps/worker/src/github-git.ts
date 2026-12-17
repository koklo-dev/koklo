import {
  type GitAuth,
  GitAuthExpiredError,
  GitConflictError,
  type GitInstallation,
  GitNotFoundError,
  type GitProvider,
  GitProviderUnavailableError,
  GitRateLimitedError,
  type RepoRef,
} from "@koklo/domain";
import { HeadMovedError, PermanentGitError, type SpecGit, TransientGitError } from "@koklo/sync";

const BOT = { name: "Koklo", email: "bot@koklo.dev" };

/** Classifies a provider error: transient (retry) or lasting (synchronization blocked). */
function classify(error: unknown): never {
  if (error instanceof GitConflictError && error.reason === "stale-sha") throw new HeadMovedError();
  if (error instanceof GitRateLimitedError || error instanceof GitProviderUnavailableError) {
    throw new TransientGitError(error.message, { cause: error });
  }
  if (error instanceof GitAuthExpiredError) {
    throw new PermanentGitError("The GitHub App access expired or was revoked.", {
      cause: error,
    });
  }
  if (error instanceof GitNotFoundError) {
    throw new PermanentGitError("Repository or branch not found on GitHub.", { cause: error });
  }
  if (error instanceof GitConflictError) {
    throw new PermanentGitError(`GitHub refuses the write: ${error.message}`, { cause: error });
  }
  throw new TransientGitError(error instanceof Error ? error.message : String(error), {
    cause: error,
  });
}

/** The synchronization port wired to the GitHub App (installation token, kept until it expires). */
export function githubSpecGit(options: {
  provider: GitProvider;
  installation: GitInstallation;
  repo: RepoRef;
  branch: string;
  now?: () => Date;
  /** GitHub refused the installation's access (expired or revoked): the organization is told (KO-105). */
  onAuthExpired?: () => Promise<void>;
}): SpecGit {
  const { provider, installation, repo, branch } = options;
  const now = options.now ?? (() => new Date());
  let auth: GitAuth | undefined;
  const authOf = async (): Promise<GitAuth> => {
    if (auth?.kind === "installation" && Date.parse(auth.expiresAt) - now().getTime() > 60_000)
      return auth;
    auth = await provider.authenticate({ installation });
    return auth;
  };
  const call = async <T>(run: (auth: GitAuth) => Promise<T>): Promise<T> => {
    try {
      return await run(await authOf());
    } catch (error) {
      if (error instanceof GitAuthExpiredError)
        await options.onAuthExpired?.().catch(() => undefined);
      return classify(error);
    }
  };
  return {
    head: () =>
      call(async (a) => {
        const [last] = await provider.listCommits({ auth: a, repo, ref: branch, limit: 1 });
        if (!last)
          throw new GitNotFoundError({
            operation: "listCommits",
            resource: "branch",
            identifier: branch,
          });
        return { sha: last.sha, message: last.message };
      }),
    listFiles: (ref) => call(async (a) => (await provider.listFiles({ auth: a, repo, ref })).files),
    readFile: (ref, path) =>
      call(async (a) => (await provider.readFile({ auth: a, repo, ref, path })).content),
    commit: (request) =>
      call(async (a) => {
        const commit = await provider.writeCommit({
          auth: a,
          repo,
          branch,
          author: BOT,
          message: request.message,
          expectedHeadSha: request.expectedHeadSha,
          files: request.files.map((file) =>
            file.content === null
              ? { path: file.path, delete: true as const }
              : { path: file.path, content: file.content },
          ),
        });
        return commit.sha;
      }),
  };
}
