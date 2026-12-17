import {
  type GitAuth,
  GitAuthExpiredError,
  GitConflictError,
  GitNotFoundError,
  type GitProvider,
  GitProviderUnavailableError,
  GitRateLimitedError,
  RepoCreationForbiddenError,
  type RepoRef,
  UserTokenRequiredError,
} from "@koklo/domain";
import {
  CreationFailureError,
  type CreationProject,
  INITIAL_COMMIT_MESSAGE,
  manifestPath,
  type RepositoryHost,
  underSpecPath,
} from "./repository-host.ts";

const BOT = { name: "Koklo", email: "bot@koklo.dev" };

/** How many numbered names (`portail-2`, `portail-3`...) are tried when GitHub says a name is taken. */
const NAME_ATTEMPTS = 20;

/** What a person is told about a provider error, by kind: the provider's message never leaves this file. */
function failureOf(error: unknown): CreationFailureError {
  if (error instanceof CreationFailureError) return error;
  if (
    error instanceof GitAuthExpiredError ||
    error instanceof RepoCreationForbiddenError ||
    error instanceof UserTokenRequiredError
  ) {
    return new CreationFailureError("refused", { cause: error });
  }
  if (error instanceof GitNotFoundError)
    return new CreationFailureError("missing", { cause: error });
  if (error instanceof GitProviderUnavailableError || error instanceof GitRateLimitedError) {
    return new CreationFailureError("unavailable", { cause: error });
  }
  // Anything else is not something a person can mend, but trying again costs nothing: a network failure looks like this.
  return new CreationFailureError("unexpected", { cause: error });
}

/**
 * The organization's GitHub installation as a place for the project's repository (KO-106). The installation token is
 * asked for on each step, so a step that comes back minutes later after a failure never uses a stale one.
 */
export function githubRepositoryHost(options: {
  provider: GitProvider;
  /** GitHub refused the installation a token: the organization is told (KO-105). */
  onTokenExpired?: (installation: {
    organizationId: string;
    installationId: number;
  }) => Promise<void>;
}): RepositoryHost {
  const { provider } = options;
  const ownerOf = (project: CreationProject) =>
    ({ kind: project.repoOwnerKind, login: project.repoOwner }) as const;
  const authenticate = async (project: CreationProject): Promise<GitAuth> => {
    if (project.installationId === null) throw new CreationFailureError("refused");
    try {
      return await provider.authenticate({
        installation: { id: String(project.installationId), owner: ownerOf(project) },
      });
    } catch (error) {
      if (error instanceof GitAuthExpiredError) {
        await options
          .onTokenExpired?.({
            organizationId: project.organizationId,
            installationId: project.installationId,
          })
          .catch(() => undefined);
      }
      throw error;
    }
  };
  const refOf = (project: CreationProject, name = project.repoName): RepoRef => ({
    owner: ownerOf(project),
    name,
  });
  return {
    async create(project, alreadyMade) {
      try {
        const auth = await authenticate(project);
        if (alreadyMade) {
          const repo = await provider.getRepo({ auth, repo: refOf(project) });
          return { name: repo.ref.name, branch: repo.defaultBranch };
        }
        for (let attempt = 1; attempt <= NAME_ATTEMPTS; attempt += 1) {
          const name =
            attempt === 1 ? project.repoName : `${project.repoName.slice(0, 90)}-${attempt}`;
          try {
            const repo = await provider.createRepo({
              auth,
              owner: ownerOf(project),
              name,
              visibility: "private",
            });
            return { name: repo.ref.name, branch: repo.defaultBranch };
          } catch (error) {
            // The name is taken, by a repository that is not Koklo's: another name, never someone else's repository.
            if (!(error instanceof GitConflictError && error.reason === "exists")) throw error;
          }
        }
        throw new CreationFailureError("unexpected");
      } catch (error) {
        throw failureOf(error);
      }
    },
    async check(project) {
      try {
        await provider.getRepo({ auth: await authenticate(project), repo: refOf(project) });
      } catch (error) {
        throw failureOf(error);
      }
    },
    async layDownSpec(project, files) {
      try {
        const auth = await authenticate(project);
        const repo = refOf(project);
        try {
          await provider.readFile({ auth, repo, ref: project.branch, path: manifestPath(project) });
          return "present";
        } catch (error) {
          if (!(error instanceof GitNotFoundError)) throw error;
        }
        await provider.writeCommit({
          auth,
          repo,
          branch: project.branch,
          files: underSpecPath(project, files),
          author: BOT,
          message: INITIAL_COMMIT_MESSAGE,
        });
        return "written";
      } catch (error) {
        throw failureOf(error);
      }
    },
  };
}
