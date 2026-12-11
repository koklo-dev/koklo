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

/** Classe une erreur du fournisseur : passagère (nouvel essai) ou durable (synchronisation bloquée). */
function classify(error: unknown): never {
  if (error instanceof GitConflictError && error.reason === "stale-sha") throw new HeadMovedError();
  if (error instanceof GitRateLimitedError || error instanceof GitProviderUnavailableError) {
    throw new TransientGitError(error.message, { cause: error });
  }
  if (error instanceof GitAuthExpiredError) {
    throw new PermanentGitError("L'accès de l'application GitHub a expiré ou a été retiré.", {
      cause: error,
    });
  }
  if (error instanceof GitNotFoundError) {
    throw new PermanentGitError("Dépôt ou branche introuvable sur GitHub.", { cause: error });
  }
  if (error instanceof GitConflictError) {
    throw new PermanentGitError(`GitHub refuse l'écriture : ${error.message}`, { cause: error });
  }
  throw new TransientGitError(error instanceof Error ? error.message : String(error), {
    cause: error,
  });
}

/** Le port de synchronisation branché sur l'application GitHub (jeton d'installation, gardé jusqu'à son expiration). */
export function githubSpecGit(options: {
  provider: GitProvider;
  installation: GitInstallation;
  repo: RepoRef;
  branch: string;
  now?: () => Date;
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
