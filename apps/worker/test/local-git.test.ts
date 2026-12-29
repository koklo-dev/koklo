import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blobSha, HeadMovedError, TagExistsError } from "@koklo/sync";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalGit } from "../src/local-git.ts";

let dir: string;
let git: LocalGit;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "koklo-git-"));
  git = await LocalGit.init(join(dir, "demo.git"), "main");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("local git repository", () => {
  it("writes a commit, lists the files with the git blob SHA", async () => {
    const head = await git.head();
    const sha = await git.commit({
      expectedHeadSha: head.sha,
      message: "spec: F-001\n\nKoklo-Changes: x:1-1",
      files: [{ path: "spec/features/F-001-a.md", content: "bonjour\n" }],
    });
    expect((await git.head()).sha).toBe(sha);
    expect((await git.head()).message).toContain("Koklo-Changes");
    expect(await git.listFiles(sha)).toEqual([
      { path: "spec/features/F-001-a.md", sha: blobSha("bonjour\n") },
    ]);
    expect(await git.readFile(sha, "spec/features/F-001-a.md")).toBe("bonjour\n");
  });

  it("deletes a file", async () => {
    const first = await git.commit({
      expectedHeadSha: (await git.head()).sha,
      message: "a",
      files: [{ path: "a.md", content: "a" }],
    });
    const second = await git.commit({
      expectedHeadSha: first,
      message: "b",
      files: [{ path: "a.md", content: null }],
    });
    expect(await git.listFiles(second)).toEqual([]);
  });

  it("refuses to overwrite a branch that has moved", async () => {
    const base = (await git.head()).sha;
    await git.commit({
      expectedHeadSha: base,
      message: "autre",
      files: [{ path: "x.md", content: "x" }],
    });
    await expect(
      git.commit({
        expectedHeadSha: base,
        message: "moi",
        files: [{ path: "y.md", content: "y" }],
      }),
    ).rejects.toBeInstanceOf(HeadMovedError);
  });

  it("sets an annotated tag on a commit, lists the tags by prefix, and never moves one (KO-606)", async () => {
    const first = await git.commit({
      expectedHeadSha: (await git.head()).sha,
      message: "spec: sign v0.1.0",
      files: [{ path: "versions/v0.1.0/content.yaml", content: "version: v0.1.0\n" }],
    });
    await git.createTag({ name: "spec-v0.1.0", sha: first, message: "Spec v0.1.0 signed\n" });
    const second = await git.commit({
      expectedHeadSha: first,
      message: "b",
      files: [{ path: "b.md", content: "b" }],
    });
    await expect(
      git.createTag({ name: "spec-v0.1.0", sha: second, message: "again\n" }),
    ).rejects.toBeInstanceOf(TagExistsError);
    expect(await git.tags("spec-v")).toEqual([{ name: "spec-v0.1.0", sha: first }]);
    expect(await git.tags("v")).toEqual([]);
    await git.createRelease();
  });
});
