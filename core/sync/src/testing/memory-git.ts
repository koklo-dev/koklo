import { blobSha } from "../blob.ts";
import { HeadMovedError, type SpecGit } from "../git-port.ts";

type Commit = { sha: string; message: string; files: Map<string, string>; parent: string | null };

/**
 * In-memory git repository, faithful to what the port promises: commits without forcing, real blob SHAs. Lets a test
 * simulate a foreign push, a failure, or the worker stopping right after the commit is created.
 */
export class MemoryGit implements SpecGit {
  readonly commits = new Map<string, Commit>();
  headSha: string;
  /** Errors to throw, in order, on the next call of the named operation. */
  readonly failures: { op: "head" | "commit" | "listFiles"; error: Error; afterWrite?: boolean }[] =
    [];
  calls = { head: 0, listFiles: 0, readFile: 0, commit: 0 };
  #counter = 0;

  constructor(files: Record<string, string> = {}) {
    this.headSha = this.#store("initial", new Map(Object.entries(files)), null);
  }

  #store(message: string, files: Map<string, string>, parent: string | null): string {
    this.#counter += 1;
    const sha = this.#counter.toString(16).padStart(40, "0");
    this.commits.set(sha, { sha, message, files, parent });
    return sha;
  }

  #fail(op: "head" | "commit" | "listFiles"): { error: Error; afterWrite?: boolean } | undefined {
    const index = this.failures.findIndex((failure) => failure.op === op);
    if (index === -1) return undefined;
    return this.failures.splice(index, 1)[0];
  }

  files(ref = this.headSha): Map<string, string> {
    const commit = this.commits.get(ref);
    if (!commit) throw new Error(`commit inconnu ${ref}`);
    return commit.files;
  }

  /** Push made outside Koklo. */
  push(changes: Record<string, string | null>, message = "push étranger"): string {
    const files = new Map(this.files());
    for (const [path, content] of Object.entries(changes)) {
      if (content === null) files.delete(path);
      else files.set(path, content);
    }
    this.headSha = this.#store(message, files, this.headSha);
    return this.headSha;
  }

  async head() {
    this.calls.head += 1;
    const failure = this.#fail("head");
    if (failure) throw failure.error;
    const commit = this.commits.get(this.headSha);
    return { sha: this.headSha, message: commit?.message ?? "" };
  }

  async listFiles(ref: string) {
    this.calls.listFiles += 1;
    const failure = this.#fail("listFiles");
    if (failure) throw failure.error;
    return [...this.files(ref)].map(([path, content]) => ({ path, sha: blobSha(content) }));
  }

  async readFile(ref: string, path: string) {
    this.calls.readFile += 1;
    const content = this.files(ref).get(path);
    if (content === undefined) throw new Error(`fichier absent ${path}`);
    return content;
  }

  async commit(request: {
    expectedHeadSha: string;
    message: string;
    files: readonly { path: string; content: string | null }[];
  }) {
    this.calls.commit += 1;
    const failure = this.#fail("commit");
    if (failure && !failure.afterWrite) throw failure.error;
    if (request.expectedHeadSha !== this.headSha) throw new HeadMovedError();
    const files = new Map(this.files());
    for (const file of request.files) {
      if (file.content === null) files.delete(file.path);
      else files.set(file.path, file.content);
    }
    this.headSha = this.#store(request.message, files, this.headSha);
    if (failure?.afterWrite) throw failure.error;
    return this.headSha;
  }
}
