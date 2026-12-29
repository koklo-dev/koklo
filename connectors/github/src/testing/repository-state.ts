import { createHash } from "node:crypto";
import type {
  CheckRun,
  Commit,
  CommitAuthor,
  Deployment,
  FileChange,
  FileEntry as ListedFile,
  PullRequestStatus,
  Repo,
} from "@koklo/domain";
import { byPath } from "../commit-rules.ts";

export const BOT = { name: "GitHub", email: "noreply@github.com" } as const;

export type FileEntry = { readonly content: string; readonly mode: string; readonly blob: string };
/** Full content of a commit: path -> file. */
export type Snapshot = ReadonlyMap<string, FileEntry>;

export type StoredCommit = {
  readonly sha: string;
  readonly message: string;
  readonly author: CommitAuthor;
  readonly parents: readonly string[];
  readonly files: Snapshot;
};

export type StoredPull = {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly base: string;
  readonly head: string;
  status: PullRequestStatus;
  mergedSha?: string;
};

const sha1 = (text: string): string => createHash("sha1").update(text).digest("hex");

/** Git-style blob fingerprint: identical for identical content. */
const blobSha = (content: string): string => sha1(`blob ${Buffer.byteLength(content)}\0${content}`);

export function withFiles(base: Snapshot, files: readonly FileChange[]): Snapshot {
  const next = new Map(base);
  for (const file of files) {
    if (file.delete === true) {
      next.delete(file.path);
      continue;
    }
    next.set(file.path, {
      content: file.content,
      mode: file.mode ?? "100644",
      blob: blobSha(file.content),
    });
  }
  return next;
}

/** Files of a snapshot in the port's format (`path`, blob SHA), sorted by path. */
export const fileEntries = (snapshot: Snapshot): ListedFile[] =>
  [...snapshot].map(([path, file]) => ({ path, sha: file.blob })).sort(byPath);

/** Paths added, changed or deleted in `after` compared with `before`. */
const changedPaths = (before: Snapshot, after: Snapshot): string[] =>
  [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => before.get(path)?.blob !== after.get(path)?.blob,
  );

/** In-memory repository: commit graph (each with its full content), refs, PRs, checks. */
export class RepositoryState {
  readonly commits = new Map<string, StoredCommit>();
  readonly branches = new Map<string, string>();
  readonly tags = new Map<string, string>();
  /** The message of each annotated tag (KO-606); a lightweight tag has none. */
  readonly tagMessages = new Map<string, string>();
  /** Releases by tag name. */
  readonly releases = new Map<string, { id: string; name: string; body: string }>();
  readonly pulls: StoredPull[] = [];
  readonly checks: CheckRun[] = [];
  readonly deployments: Deployment[] = [];
  readonly subscriptions = new Set<string>();
  readonly repo: Repo;

  constructor(repo: Repo) {
    this.repo = repo;
  }

  /** Repository with its initial commit on `main` (README by default, or the template's content). */
  static initialized(repo: Repo, files: Snapshot | undefined, id: string): RepositoryState {
    const state = new RepositoryState(repo);
    const initial = state.addCommit(
      {
        message: "Initial commit",
        author: BOT,
        parents: [],
        files:
          files ?? withFiles(new Map(), [{ path: "README.md", content: `# ${repo.ref.name}\n` }]),
      },
      id,
    );
    state.branches.set("main", initial.sha);
    return state;
  }

  /** The SHA mixes in the injected identifier: two identical commits stay distinct, and deterministic. */
  addCommit(input: Omit<StoredCommit, "sha">, id: string): StoredCommit {
    const tree = [...input.files].map(([path, file]) => `${file.mode} ${file.blob} ${path}`).sort();
    const sha = sha1(JSON.stringify([input.parents, tree, input.message, input.author, id]));
    const commit = { ...input, sha };
    this.commits.set(sha, commit);
    return commit;
  }

  /** `success` deployment on the branch that carries `sha` (otherwise on the SHA itself). */
  addSuccessDeployment(
    deployment: { environment: string; sha: string },
    id: string,
    now: Date,
  ): void {
    this.deployments.push({
      id,
      environment: deployment.environment,
      sha: deployment.sha,
      ref: this.branchAt(deployment.sha) ?? deployment.sha,
      state: "success",
      createdAt: now.toISOString(),
    });
  }

  /** SHA of the head of a branch that exists (branches are never deleted). */
  sha(branch: string): string {
    const sha = this.branches.get(branch);
    if (sha === undefined) throw new Error(`branche inconnue : ${branch}`);
    return sha;
  }

  /** First branch whose head is this SHA. */
  branchAt(sha: string): string | undefined {
    return [...this.branches].find(([, head]) => head === sha)?.[0];
  }

  /** Branch, tag or full SHA -> commit SHA. */
  resolve(ref: string): string | undefined {
    return (
      this.branches.get(ref) ?? this.tags.get(ref) ?? (this.commits.has(ref) ? ref : undefined)
    );
  }

  commit(sha: string): StoredCommit {
    const commit = this.commits.get(sha);
    if (commit === undefined) throw new Error(`commit inconnu : ${sha}`);
    return commit;
  }

  private ancestors(sha: string): Set<string> {
    const seen = new Set<string>();
    const stack = [sha];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
      if (seen.has(current)) continue;
      seen.add(current);
      stack.push(...this.commit(current).parents);
    }
    return seen;
  }

  /** First ancestor of `head` (breadth-first walk) that is also an ancestor of `base`. */
  private mergeBase(base: string, head: string): string | undefined {
    const known = this.ancestors(base);
    const queue = [head];
    const seen = new Set<string>();
    for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
      if (known.has(current)) return current;
      if (seen.has(current)) continue;
      seen.add(current);
      queue.push(...this.commit(current).parents);
    }
    return undefined;
  }

  /** Commits from the most recent to the oldest (first parent), at most `limit`. */
  history(headSha: string, limit: number): Commit[] {
    const commits: Commit[] = [];
    for (let sha: string | undefined = headSha; sha !== undefined && commits.length < limit; ) {
      const { message, author, parents } = this.commit(sha);
      commits.push({ sha, message, author, parents });
      sha = parents[0];
    }
    return commits;
  }

  /**
   * Three-way merge per file: a path changed on both sides with different
   * contents is a conflict. Returns the merged content, or the list of conflicting paths.
   */
  mergeTrees(baseSha: string, headSha: string): { files: Snapshot } | { conflicts: string[] } {
    const base = this.commit(baseSha).files;
    const head = this.commit(headSha).files;
    const origin = this.commit(this.mergeBase(baseSha, headSha) ?? baseSha).files;
    const onBase = new Set(changedPaths(origin, base));
    const conflicts: string[] = [];
    const merged = new Map(base);
    for (const path of changedPaths(origin, head)) {
      const entry = head.get(path);
      if (onBase.has(path) && base.get(path)?.blob !== entry?.blob) conflicts.push(path);
      else if (entry === undefined) merged.delete(path);
      else merged.set(path, entry);
    }
    return conflicts.length > 0 ? { conflicts } : { files: merged };
  }
}
