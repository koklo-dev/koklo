import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blobSha, HeadMovedError } from "@koklo/sync";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalGit } from "../src/local-git.ts";

let dir: string;
let git: LocalGit;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "koklo-git-"));
  git = await LocalGit.init(join(dir, "demo.git"), "main");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("dépôt git local", () => {
  it("écrit un commit, liste les fichiers avec le SHA de blob git", async () => {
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

  it("supprime un fichier", async () => {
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

  it("refuse d'écraser une branche qui a bougé", async () => {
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
});
