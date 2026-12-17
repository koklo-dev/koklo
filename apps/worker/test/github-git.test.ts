import { GitAuthExpiredError, type GitProvider } from "@koklo/domain";
import { PermanentGitError } from "@koklo/sync";
import { describe, expect, it, vi } from "vitest";
import { githubSpecGit } from "../src/github-git.ts";

const owner = { kind: "organization", login: "acme" } as const;

/** A provider whose installation token GitHub no longer accepts. */
const refusing = {
  authenticate: () =>
    Promise.reject(
      new GitAuthExpiredError({
        operation: "authenticate",
        kind: "installation",
        refreshable: false,
      }),
    ),
} as unknown as GitProvider;

describe("the GitHub App's synchronization port (KO-105)", () => {
  it("tells its host when GitHub refuses the installation's access, and blocks the sync", async () => {
    const onAuthExpired = vi.fn(() => Promise.resolve());
    const git = githubSpecGit({
      provider: refusing,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
      onAuthExpired,
    });
    await expect(git.head()).rejects.toBeInstanceOf(PermanentGitError);
    expect(onAuthExpired).toHaveBeenCalledOnce();
  });

  it("still blocks the sync when the host cannot be told", async () => {
    const git = githubSpecGit({
      provider: refusing,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
      onAuthExpired: () => Promise.reject(new Error("database down")),
    });
    await expect(git.head()).rejects.toBeInstanceOf(PermanentGitError);
  });
});
