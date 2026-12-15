import {
  type FileWrite,
  type GitAuth,
  type GitProvider,
  KOKLO_BOT_AUTHOR,
  type Repo,
  type RepoRef,
  SCOPING_BRANCH,
} from "@koklo/domain";

const COMMIT_MESSAGE = "chore: initialise la spec Koklo";

/** Port operation that failed: the same conflict does not mean the same thing depending on the step. */
export type ProviderStep =
  | "authenticate"
  | "createRepo"
  | "getRepo"
  | "readFile"
  | "writeCommit"
  | "createBranch";

/** Tokens needed to create a repository: `create` (user if available) then `write`. */
export interface CreationAuth {
  create: GitAuth;
  write: GitAuth;
}

/**
 * Failure of a provisioning step. `cause` is the port error, intact: the API translates it into a
 * typed contract error, the worker into a creation code. No provider message leaves here.
 */
export class ProvisionError extends Error {
  readonly step: ProviderStep;
  override readonly cause: unknown;
  constructor(step: ProviderStep, cause: unknown) {
    super(`Provisionnement du dépôt de spec : échec à l'étape ${step}`);
    this.name = "ProvisionError";
    this.step = step;
    this.cause = cause;
  }
}

/** Called when the repository exists at the provider but the rest failed: repair log. */
export type OrphanReporter = (repo: RepoRef, failedStep: ProviderStep) => void;

async function run<T>(name: ProviderStep, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new ProvisionError(name, error);
  }
}

async function afterCreation<T>(
  repo: RepoRef,
  name: ProviderStep,
  call: () => Promise<T>,
  onOrphan: OrphanReporter | undefined,
): Promise<T> {
  try {
    return await run(name, call);
  } catch (error) {
    onOrphan?.(repo, name);
    throw error;
  }
}

/**
 * Three calls to the provider, outside any transaction: private repository, structure in a single
 * commit on the default branch, then a `cadrage` branch set on that commit. Any failure throws
 * `ProvisionError` (step + port error); after `createRepo`, `onOrphan` reports the repository to repair.
 */
export async function provisionSpecRepo(
  provider: GitProvider,
  auth: CreationAuth,
  request: { ref: RepoRef; files: readonly FileWrite[] },
  onOrphan?: OrphanReporter,
): Promise<Repo> {
  const { ref, files } = request;
  const created = await run("createRepo", () =>
    provider.createRepo({
      auth: auth.create,
      owner: ref.owner,
      name: ref.name,
      visibility: "private",
    }),
  );
  const writer: GitAuth = auth.write;
  const commit = await afterCreation(
    ref,
    "writeCommit",
    () =>
      provider.writeCommit({
        auth: writer,
        repo: ref,
        branch: created.defaultBranch,
        files,
        author: KOKLO_BOT_AUTHOR,
        message: COMMIT_MESSAGE,
      }),
    onOrphan,
  );
  await afterCreation(
    ref,
    "createBranch",
    () =>
      provider.createBranch({ auth: writer, repo: ref, base: commit.sha, name: SCOPING_BRANCH }),
    onOrphan,
  );
  return created;
}
