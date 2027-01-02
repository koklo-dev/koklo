/**
 * What synchronization needs from GitHub, and nothing more. An adapter wires this port to the real
 * provider (`@koklo/github`), an in-memory fake serves the tests (`@koklo/sync/testing`).
 */
export interface SpecGit {
  /** Head of the followed branch: SHA and full message (to recognize a Koklo commit). */
  head(): Promise<{ readonly sha: string; readonly message: string }>;
  /** Files of a commit, paths from the repository's root, with the SHA of their blob. */
  listFiles(ref: string): Promise<readonly { readonly path: string; readonly sha: string }[]>;
  readFile(ref: string, path: string): Promise<string>;
  /**
   * A commit on top of `expectedHeadSha`, without forcing. `content: null` deletes the file.
   * @throws HeadMovedError if the branch has moved
   */
  commit(request: {
    readonly expectedHeadSha: string;
    readonly message: string;
    readonly files: readonly { readonly path: string; readonly content: string | null }[];
  }): Promise<string>;
  /**
   * The tags whose name starts with `prefix`, each with the commit it points to (an annotated tag is followed to its
   * commit). The tag job reads `spec-v` (KO-606).
   */
  tags(prefix: string): Promise<readonly { readonly name: string; readonly sha: string }[]>;
  /**
   * An annotated tag `name` on commit `sha`, Koklo as its tagger (ADR 0002). Never moves an existing tag.
   * @throws TagExistsError if a tag of that name exists
   */
  createTag(request: {
    readonly name: string;
    readonly sha: string;
    readonly message: string;
  }): Promise<void>;
  /**
   * The release of tag `tag` (GitHub), with its title and its Markdown body; a release that already exists for the tag
   * is left as it is. A host without releases (`GIT_MODE=local`) does nothing.
   */
  createRelease(request: {
    readonly tag: string;
    readonly name: string;
    readonly body: string;
  }): Promise<void>;
  /**
   * A check run on commit `sha` of `repository` (`owner/name`, the followed repository when absent), a repository of the
   * same installation (KO-1011). GitHub keeps the latest run of a name on a commit. A host without check runs
   * (`GIT_MODE=local`) does nothing.
   */
  publishCheck(request: {
    readonly repository?: string;
    readonly sha: string;
    readonly name: string;
    readonly status: "in_progress" | "completed";
    readonly conclusion?: "success" | "failure";
    readonly title: string;
    readonly summary: string;
  }): Promise<void>;
}

/** A tag of that name already exists: Koklo never moves it. */
export class TagExistsError extends Error {
  constructor(name: string) {
    super(`The tag ${name} already exists.`);
    this.name = "TagExistsError";
  }
}

/** The branch has moved (push made outside Koklo): import then start again. */
export class HeadMovedError extends Error {
  constructor() {
    super("La branche a bougé pendant l'écriture.");
    this.name = "HeadMovedError";
  }
}

/** Transient failure (5xx, quota, network): retry with increasing delay, nothing is undone. */
export class TransientGitError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TransientGitError";
  }
}

/** Lasting failure (access removed, repository not found, protected branch): synchronization is blocked. */
export class PermanentGitError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PermanentGitError";
  }
}
