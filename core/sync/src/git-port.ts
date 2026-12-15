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
