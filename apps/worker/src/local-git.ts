import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { HeadMovedError, PermanentGitError, type SpecGit, TagExistsError } from "@koklo/sync";

const exec = promisify(execFile);
const ZERO = "0".repeat(40);

/**
 * Local (bare) git repository, wired to the same port as GitHub: development and end-to-end tests without a GitHub
 * account. Commits go through git plumbing and the reference is moved by compare-and-swap
 * (`update-ref <ref> <new> <old>`): a branch that has moved is never overwritten.
 */
export class LocalGit implements SpecGit {
  readonly gitDir: string;
  readonly branch: string;

  constructor(gitDir: string, branch: string) {
    this.gitDir = gitDir;
    this.branch = branch;
  }

  static async init(gitDir: string, branch: string): Promise<LocalGit> {
    const git = new LocalGit(gitDir, branch);
    try {
      await git.#git(["rev-parse", "--verify", `refs/heads/${branch}`]);
    } catch {
      await exec("git", ["init", "--bare", "--quiet", "--initial-branch", branch, gitDir]);
      const tree = (await git.#git(["mktree"], "")).trim();
      const commit = (await git.#git(["commit-tree", tree, "-m", "Dépôt de spec Koklo"])).trim();
      await git.#git(["update-ref", `refs/heads/${branch}`, commit]);
    }
    return git;
  }

  async #git(args: string[], input?: string, env: Record<string, string> = {}): Promise<string> {
    const pending = exec("git", args, {
      env: {
        ...process.env,
        GIT_DIR: this.gitDir,
        GIT_AUTHOR_NAME: "Koklo",
        GIT_AUTHOR_EMAIL: "bot@koklo.local",
        GIT_COMMITTER_NAME: "Koklo",
        GIT_COMMITTER_EMAIL: "bot@koklo.local",
        ...env,
      },
      maxBuffer: 64 * 1024 * 1024,
    });
    if (input !== undefined) pending.child.stdin?.end(input);
    return (await pending).stdout;
  }

  async head() {
    try {
      const sha = (await this.#git(["rev-parse", `refs/heads/${this.branch}`])).trim();
      const message = await this.#git(["log", "-1", "--format=%B", sha]);
      return { sha, message };
    } catch (error) {
      throw new PermanentGitError(`Branch ${this.branch} not found`, { cause: error });
    }
  }

  async listFiles(ref: string) {
    const out = await this.#git(["ls-tree", "-r", "-z", ref]);
    const files: { path: string; sha: string }[] = [];
    for (const line of out.split("\0")) {
      if (!line) continue;
      const tab = line.indexOf("\t");
      const [, type, sha = ""] = line.slice(0, tab).split(" ");
      if (type === "blob") files.push({ path: line.slice(tab + 1), sha });
    }
    return files;
  }

  async readFile(ref: string, path: string) {
    return this.#git(["show", `${ref}:${path}`]);
  }

  async commit(request: {
    expectedHeadSha: string;
    message: string;
    files: readonly { path: string; content: string | null }[];
  }) {
    const dir = await mkdtemp(join(tmpdir(), "koklo-index-"));
    const env = { GIT_INDEX_FILE: join(dir, "index") };
    try {
      await this.#git(["read-tree", request.expectedHeadSha], undefined, env);
      const lines: string[] = [];
      for (const file of request.files) {
        if (file.content === null) {
          lines.push(`0 ${ZERO}\t${file.path}`);
        } else {
          const blob = (await this.#git(["hash-object", "-w", "--stdin"], file.content)).trim();
          lines.push(`100644 ${blob}\t${file.path}`);
        }
      }
      await this.#git(["update-index", "--index-info"], `${lines.join("\n")}\n`, env);
      const tree = (await this.#git(["write-tree"], undefined, env)).trim();
      const commit = (
        await this.#git(
          ["commit-tree", tree, "-p", request.expectedHeadSha, "-F", "-"],
          request.message,
        )
      ).trim();
      try {
        await this.#git([
          "update-ref",
          `refs/heads/${this.branch}`,
          commit,
          request.expectedHeadSha,
        ]);
      } catch {
        throw new HeadMovedError();
      }
      return commit;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async tags(prefix: string) {
    const out = await this.#git([
      "for-each-ref",
      "--format=%(refname:strip=2)%00%(*objectname)%00%(objectname)",
      "refs/tags/",
    ]);
    const tags: { name: string; sha: string }[] = [];
    for (const line of out.split("\n")) {
      if (!line) continue;
      const [name = "", peeled = "", sha = ""] = line.split("\0");
      if (name.startsWith(prefix)) tags.push({ name, sha: peeled || sha });
    }
    return tags.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  async createTag(request: { name: string; sha: string; message: string }) {
    const object = (
      await this.#git(
        ["mktag"],
        `object ${request.sha}\ntype commit\ntag ${request.name}\ntagger Koklo <bot@koklo.local> ${Math.floor(Date.now() / 1000)} +0000\n\n${request.message}`,
      )
    ).trim();
    try {
      // Created only if the name is free: an existing tag is never moved.
      await this.#git(["update-ref", `refs/tags/${request.name}`, object, ZERO]);
    } catch {
      throw new TagExistsError(request.name);
    }
  }

  /** A bare repository has no releases: the tag is all there is. */
  async createRelease() {}

  /** A bare repository has no check runs (KO-1011): nobody reads them there. */
  async publishCheck() {}
}
