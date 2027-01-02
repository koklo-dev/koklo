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

  const expired = () =>
    new GitAuthExpiredError({ operation: "listCommits", kind: "installation", refreshable: false });

  it("asks for a new token once when the kept one is refused, and tells nobody when that works", async () => {
    const onAuthExpired = vi.fn(() => Promise.resolve());
    const onAuthWorking = vi.fn(() => Promise.resolve());
    const first = { kind: "installation", token: "old", expiresAt: "2999-01-01T00:00:00Z" };
    const second = { kind: "installation", token: "new", expiresAt: "2999-01-01T00:00:00Z" };
    const authenticate = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    // GitHub took the old token back after the first call.
    let used = 0;
    const listCommits = vi.fn(({ auth }: { auth: { token: string } }) =>
      auth.token === "old" && used++ > 0
        ? Promise.reject(expired())
        : Promise.resolve([{ sha: "abc", message: "m" }]),
    );
    const git = githubSpecGit({
      provider: { authenticate, listCommits } as unknown as GitProvider,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
      onAuthExpired,
      onAuthWorking,
    });
    expect(await git.head()).toEqual({ sha: "abc", message: "m" });
    expect(await git.head()).toEqual({ sha: "abc", message: "m" });
    expect(authenticate).toHaveBeenCalledTimes(2);
    expect(onAuthExpired).not.toHaveBeenCalled();
    // Told once per synchronization port, not at every call.
    expect(onAuthWorking).toHaveBeenCalledOnce();
  });

  it("tells the host once when GitHub refuses a new token too", async () => {
    const onAuthExpired = vi.fn(() => Promise.resolve());
    const onAuthWorking = vi.fn(() => Promise.resolve());
    const good = { kind: "installation", token: "t", expiresAt: "2999-01-01T00:00:00Z" };
    const authenticate = vi
      .fn()
      .mockResolvedValueOnce(good)
      .mockRejectedValueOnce(
        new GitAuthExpiredError({
          operation: "authenticate",
          kind: "installation",
          refreshable: false,
        }),
      );
    let used = 0;
    const listCommits = vi.fn(() =>
      used++ === 0 ? Promise.resolve([{ sha: "a", message: "m" }]) : Promise.reject(expired()),
    );
    const git = githubSpecGit({
      provider: { authenticate, listCommits } as unknown as GitProvider,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
      onAuthExpired,
      onAuthWorking,
    });
    await git.head();
    onAuthWorking.mockClear();
    await expect(git.head()).rejects.toBeInstanceOf(PermanentGitError);
    expect(onAuthExpired).toHaveBeenCalledOnce();
    expect(onAuthWorking).not.toHaveBeenCalled();
  });

  it("does not tell anybody when a call is refused with a token GitHub just gave", async () => {
    const onAuthExpired = vi.fn(() => Promise.resolve());
    const authenticate = vi.fn(() =>
      Promise.resolve({ kind: "installation", token: "t", expiresAt: "2999-01-01T00:00:00Z" }),
    );
    const listCommits = vi.fn(() => Promise.reject(expired()));
    const git = githubSpecGit({
      provider: { authenticate, listCommits } as unknown as GitProvider,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
      onAuthExpired,
    });
    await expect(git.head()).rejects.toBeInstanceOf(PermanentGitError);
    expect(onAuthExpired).not.toHaveBeenCalled();
  });
});

describe("the check runs of the GitHub App's port (KO-1011)", () => {
  const token = { kind: "installation", token: "t", expiresAt: "2999-01-01T00:00:00Z" };
  const portOn = (publishCheck: ReturnType<typeof vi.fn>) =>
    githubSpecGit({
      provider: {
        authenticate: vi.fn().mockResolvedValue(token),
        publishCheck,
      } as unknown as GitProvider,
      installation: { id: "42", owner },
      repo: { owner, name: "spec" },
      branch: "main",
    });

  it("publishes on the repository named, of the same installation, else on the followed one", async () => {
    const publishCheck = vi.fn().mockResolvedValue({});
    const git = portOn(publishCheck);
    const check = { sha: "a".repeat(40), name: "koklo/version", status: "completed" as const };
    await git.publishCheck({ ...check, repository: "acme/portail", title: "T", summary: "S" });
    await git.publishCheck({ ...check, conclusion: "failure", title: "T", summary: "S" });
    expect(publishCheck.mock.calls.map(([request]) => request.repo)).toEqual([
      { owner, name: "portail" },
      { owner, name: "spec" },
    ]);
    expect(publishCheck.mock.calls[1]?.[0].check).toEqual({
      name: "koklo/version",
      status: "completed",
      conclusion: "failure",
      title: "T",
      summary: "S",
    });
  });
});
