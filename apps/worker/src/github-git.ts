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
import {
  HeadMovedError,
  PermanentGitError,
  type SpecGit,
  TagExistsError,
  TransientGitError,
} from "@koklo/sync";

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

/** `owner/name` of the same installation, else the followed repository. */
function repoOf(repository: string | undefined, followed: RepoRef): RepoRef {
  const [login, name] = repository?.split("/") ?? [];
  return login && name ? { owner: { ...followed.owner, login }, name } : followed;
}

/** The synchronization port wired to the GitHub App (installation token, kept until it expires). */
export function githubSpecGit(options: {
  provider: GitProvider;
  installation: GitInstallation;
  repo: RepoRef;
  branch: string;
  now?: () => Date;
  /** GitHub refused to give the installation a token (expired or revoked): the organization is told (KO-105). */
  onAuthExpired?: () => Promise<void>;
  /** A call went through: the installation's access works, whatever was marked before (KO-105). */
  onAuthWorking?: () => Promise<void>;
}): SpecGit {
  const { provider, installation, repo, branch } = options;
  const now = options.now ?? (() => new Date());
  let auth: GitAuth | undefined;
  let reported = false;
  const cached = (): GitAuth | undefined =>
    auth?.kind === "installation" && Date.parse(auth.expiresAt) - now().getTime() > 60_000
      ? auth
      : undefined;
  const authenticate = async (): Promise<GitAuth> => {
    try {
      auth = await provider.authenticate({ installation });
      return auth;
    } catch (error) {
      // Only GitHub refusing to give a token means the access is gone: a call refused with a token it gave earlier
      // may only mean that this token was revoked or expired meanwhile.
      if (error instanceof GitAuthExpiredError)
        await options.onAuthExpired?.().catch(() => undefined);
      throw error;
    }
  };
  const call = async <T>(run: (auth: GitAuth) => Promise<T>): Promise<T> => {
    try {
      const kept = cached();
      let result: T;
      try {
        result = await run(kept ?? (await authenticate()));
      } catch (error) {
        if (!kept || !(error instanceof GitAuthExpiredError)) throw error;
        // The token we kept was refused: ask for a new one and try once more before saying anything.
        auth = undefined;
        result = await run(await authenticate());
      }
      if (!reported) {
        reported = true;
        await options.onAuthWorking?.().catch(() => {
          reported = false;
        });
      }
      return result;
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
    tags: (prefix) => call((a) => provider.listTags({ auth: a, repo, prefix })),
    createTag: async (request) => {
      try {
        await call((a) =>
          provider.createTag({
            auth: a,
            repo,
            ref: request.sha,
            name: request.name,
            message: request.message,
            tagger: BOT,
          }),
        );
      } catch (error) {
        const cause = error instanceof Error ? error.cause : undefined;
        if (cause instanceof GitConflictError && cause.reason === "exists") {
          throw new TagExistsError(request.name);
        }
        throw error;
      }
    },
    createRelease: async (request) => {
      await call((a) => provider.createRelease({ auth: a, repo, ...request }));
    },
    publishCheck: async ({ repository, sha, ...check }) => {
      await call((a) =>
        provider.publishCheck({ auth: a, repo: repoOf(repository, repo), sha, check }),
      );
    },
  };
}
