import { type CreationFailure, SPEC_MANIFEST } from "@koklo/sync";

/** The project a creation job works on: what the host needs to reach or make its repository. */
export interface CreationProject {
  readonly id: string;
  readonly name: string;
  readonly organizationId: string;
  readonly repoOwner: string;
  readonly repoOwnerKind: "organization" | "user";
  readonly repoName: string;
  readonly branch: string;
  readonly specPath: string | null;
  readonly installationId: number | null;
}

export interface SpecFile {
  readonly path: string;
  readonly content: string;
}

/**
 * Where a project's repository lives, seen from the creation job (KO-106): the disk in development
 * (`GIT_MODE=local`), the organization's GitHub installation otherwise. Every method either works or throws a
 * `CreationFailureError` that says why, so the job can flag the step; none of them returns a provider's message.
 */
export interface RepositoryHost {
  /**
   * Makes the repository of a `create` project and tells the branch it follows and the name it ended up with (a name
   * GitHub already holds gets a number). `alreadyMade`: an earlier run of this job made it, so it is only reached.
   * `retried`: an earlier run started and may have crashed right after GitHub made the repository, so an untouched
   * repository (GitHub's first commit only) under the recorded name is that run's and is adopted. `record` writes the name about to be tried into
   * the project before the repository is made, so a crash never leaves a repository nobody knows; it answers `false`
   * when another project already holds that name (then the next one is tried).
   */
  create(
    project: CreationProject,
    context: {
      readonly alreadyMade: boolean;
      readonly retried: boolean;
      readonly record: (name: string) => Promise<boolean>;
    },
  ): Promise<{ readonly name: string; readonly branch: string }>;
  /** Reaches the repository of a `link` project: it is there and the access works. */
  check(project: CreationProject): Promise<void>;
  /** Writes the files in one commit, unless the repository already holds a Koklo spec (then `present`). */
  layDownSpec(project: CreationProject, files: readonly SpecFile[]): Promise<"written" | "present">;
}

/** A step of the creation failed: `code` is what the screen says, `cause` stays in the logs. */
export class CreationFailureError extends Error {
  readonly code: CreationFailure;
  constructor(code: CreationFailure, options?: { cause?: unknown }) {
    super(`Project creation failed: ${code}`, options);
    this.name = "CreationFailureError";
    this.code = code;
  }
}

/** The spec's files under the project's folder in the repository (`null`: its root). */
export const underSpecPath = (project: CreationProject, files: readonly SpecFile[]): SpecFile[] =>
  files.map((file) => ({
    path: project.specPath ? `${project.specPath}/${file.path}` : file.path,
    content: file.content,
  }));

/** Where the manifest of the project's spec is in the repository: its presence says the spec is already laid down. */
export const manifestPath = (project: CreationProject) =>
  project.specPath ? `${project.specPath}/${SPEC_MANIFEST}` : SPEC_MANIFEST;

export const INITIAL_COMMIT_MESSAGE = "chore: set up the Koklo spec";
