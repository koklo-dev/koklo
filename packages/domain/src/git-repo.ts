import type { GitOwner } from "./git-owner.ts";

export type Sha = string;
export type GitRef = string;
export type Visibility = "public" | "private";

export type RepoRef = { readonly owner: GitOwner; readonly name: string };

export type Repo = {
  /** Identifier of the provider, returned as a string: stable on rename, links the webhooks. */
  readonly id: string;
  readonly ref: RepoRef;
  readonly visibility: Visibility;
  readonly defaultBranch: string;
  readonly htmlUrl: string;
};

/** Write of a UTF-8 text file. */
export type FileWrite = {
  readonly path: string;
  readonly content: string;
  readonly mode?: "100644" | "100755";
  readonly delete?: undefined;
};

/** Deletion of a file: a tree entry without content. */
export type FileDeletion = {
  readonly path: string;
  readonly delete: true;
};

/** Change of a commit: write or deletion (discriminate on `delete`). */
export type FileChange = FileWrite | FileDeletion;

/** File of a ref: `sha` is the blob's (identical to `FileContent.sha`). */
export type FileEntry = { readonly path: string; readonly sha: Sha };

/** Recursive list of a ref's files; `ref` is the SHA of the resolved commit. */
export type FileListing = {
  readonly ref: Sha;
  readonly files: readonly FileEntry[];
};

export type FileContent = {
  readonly path: string;
  readonly ref: Sha;
  readonly content: string;
  readonly sha: Sha;
};

export type CommitAuthor = { readonly name: string; readonly email: string };

export type Commit = {
  readonly sha: Sha;
  readonly message: string;
  readonly author: CommitAuthor;
  readonly parents: readonly Sha[];
};

export type Branch = { readonly name: string; readonly sha: Sha };
export type Tag = { readonly name: string; readonly sha: Sha };

/** A release published on a tag (KO-606: the signed version's, `spec-vX.Y.Z`). */
export type Release = { readonly id: string; readonly tag: string; readonly htmlUrl: string };

/** Role of a repository in a project (CDC §4): decides what is read and written there. */
export const REPO_ROLES = Object.freeze(["spec", "front", "back", "monorepo", "mobile"] as const);
export type RepoRole = (typeof REPO_ROLES)[number];

/** Origin of a repository: created by koklo (`new`) or attached to an existing repository (`adopted`). */
export const REPO_MODES = Object.freeze(["new", "adopted"] as const);
export type RepoMode = (typeof REPO_MODES)[number];
