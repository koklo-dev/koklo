import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import type {
  Commit,
  FileChange,
  FileDeletion,
  FileEntry,
  FileListing,
  FileWrite,
  GitAuth,
  GitProvider,
  GitRef,
  RepoRef,
  Sha,
} from "../src/index.ts";
import { FAKE_EXPIRES_AT, FakeGitProvider } from "./git-provider.fake.ts";

/**
 * TK-44a: the port gains what batched spec writes need (vision §5.2, §8.2).
 *  - `FileChange` can delete a file (`feature.delete`);
 *  - `writeCommit` accepts the expected head (`expectedHeadSha`) and reports a stale head with
 *    `GitConflictError` `stale-sha`;
 *  - `listFiles` lists the files of a ref (to validate the whole spec);
 *  - `listCommits` lists the recent commits of a ref (to find `Koklo-Ops` again after a crash).
 * The domain does not compile the tests with vitest: the type assertions are doubled with
 * reads of the source so that the Red step really fails.
 */
const src = (file: string) => readFileSync(resolve(import.meta.dirname, "../src", file), "utf8");

const auth: GitAuth = { kind: "installation", token: "iat", expiresAt: FAKE_EXPIRES_AT };
const repo: RepoRef = { owner: { kind: "organization", login: "acme" }, name: "spec" };
const provider: GitProvider = new FakeGitProvider();

describe("TK-44a FileChange: write or deletion", () => {
  it("FileChange is the union FileWrite | FileDeletion", () => {
    expectTypeOf<FileChange>().toEqualTypeOf<FileWrite | FileDeletion>();
    expectTypeOf<FileDeletion>().toEqualTypeOf<{
      readonly path: string;
      readonly delete: true;
    }>();
    const source = src("git-repo.ts");
    expect(source).toMatch(/export type FileDeletion = \{/);
    expect(source).toMatch(/readonly delete: true;/);
    expect(source).toMatch(/export type FileChange = FileWrite \| FileDeletion;/);
  });

  it("an existing write stays a valid FileChange (callers' compatibility)", () => {
    const write: FileChange = { path: "a.md", content: "a", mode: "100755" };
    const bare: FileChange = { path: "b.md", content: "b" };
    const deletion: FileChange = { path: "c.md", delete: true };
    expect([write.path, bare.path, deletion.path]).toEqual(["a.md", "b.md", "c.md"]);
  });

  it("a deletion carries neither content nor mode", () => {
    // @ts-expect-error a deletion has no content
    const withContent: FileDeletion = { path: "c.md", delete: true, content: "x" };
    // @ts-expect-error `delete: false` is not a deletion
    const notDeletion: FileDeletion = { path: "c.md", delete: false };
    expect([withContent, notDeletion]).toHaveLength(2);
  });
});

describe("TK-44a writeCommit: expected head", () => {
  it("accepts an optional expectedHeadSha of type Sha", () => {
    type Request = Parameters<GitProvider["writeCommit"]>[0];
    expectTypeOf<Request["expectedHeadSha"]>().toEqualTypeOf<Sha | undefined>();
    expect(src("git-provider.ts")).toMatch(
      /readonly expectedHeadSha\?: Sha;|expectedHeadSha\?: Sha;/,
    );
  });

  it("documents GitConflictError stale-sha for a stale head", () => {
    expect(src("git-provider.ts")).toMatch(
      /@throws GitConflictError `stale-sha`[\s\S]*?\*\/\s*writeCommit\(/,
    );
  });

  it("a deletion goes through writeCommit without any other signature change", async () => {
    const commit = await provider.writeCommit({
      auth,
      repo,
      branch: "cadrage",
      files: [
        { path: "features/F-001-a.md", delete: true },
        { path: "features/F-002-b.md", content: "b" },
      ],
      expectedHeadSha: "sha-head",
      author: { name: "Koklo", email: "koklo-bot@users.noreply.invalid" },
      message: "spec: modifié F-002, supprimé F-001",
    });
    expectTypeOf(commit).toEqualTypeOf<Commit>();
  });
});

describe("TK-44a listFiles", () => {
  it("listFiles({ auth, repo, ref }) -> Promise<FileListing>", () => {
    expectTypeOf<Parameters<GitProvider["listFiles"]>[0]>().toEqualTypeOf<{
      auth: GitAuth;
      repo: RepoRef;
      ref: GitRef;
    }>();
    expectTypeOf<ReturnType<GitProvider["listFiles"]>>().toEqualTypeOf<Promise<FileListing>>();
    expect(src("git-provider.ts")).toMatch(/listFiles\(request: \{/);
  });

  it("FileListing = { ref: Sha (resolved commit), files: FileEntry[] }; FileEntry = { path, sha }", () => {
    expectTypeOf<FileListing>().toEqualTypeOf<{
      readonly ref: Sha;
      readonly files: readonly FileEntry[];
    }>();
    expectTypeOf<FileEntry>().toEqualTypeOf<{ readonly path: string; readonly sha: Sha }>();
    const source = src("git-repo.ts");
    expect(source).toMatch(/export type FileEntry = \{/);
    expect(source).toMatch(/export type FileListing = \{/);
  });

  it("documents GitNotFoundError for a ref not found and the recursive list of files", () => {
    expect(src("git-provider.ts")).toMatch(/@throws GitNotFoundError\s*\*\/\s*listFiles\(/);
  });
});

describe("TK-44a listCommits", () => {
  it("listCommits({ auth, repo, ref, limit? }) -> Promise<readonly Commit[]>", () => {
    expectTypeOf<Parameters<GitProvider["listCommits"]>[0]>().toEqualTypeOf<{
      auth: GitAuth;
      repo: RepoRef;
      ref: GitRef;
      limit?: number;
    }>();
    expectTypeOf<ReturnType<GitProvider["listCommits"]>>().toEqualTypeOf<
      Promise<readonly Commit[]>
    >();
    expect(src("git-provider.ts")).toMatch(/listCommits\(request: \{/);
  });

  it("documents the cap of 50, the order from most recent to oldest and GitNotFoundError", () => {
    const source = src("git-provider.ts");
    expect(source).toMatch(/plafonn\S* à 50|50 commits|limit[^\n]*50|50[^\n]*limit/i);
    expect(source).toMatch(/@throws GitNotFoundError\s*\*\/\s*listCommits\(/);
  });
});
