/**
 * Conformance of `Repo.id` and `getRepo` (TK-43, QB1). A file separate from `suite.ts` (already over
 * 300 lines); same principles: a single test body, run against the in-memory fake and
 * against the Octokit adapter wired to the simulated transport (CI), then, by hand, against
 * real GitHub (see the ticket's NEEDS-HUMAN).
 */
import {
  type GitAuth,
  GitNotFoundError,
  type GitOwner,
  type GitProvider,
  type Repo,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";

export type GetRepoContext = {
  readonly provider: GitProvider;
  readonly owner: GitOwner;
  /** Valid installation token for `owner`. */
  readonly auth: () => Promise<GitAuth>;
  /** Repository name unique to the run. */
  readonly uniqueName: (prefix: string) => string;
};

export type GetRepoFactory = () => Promise<GetRepoContext>;

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("la promesse s'est résolue alors qu'une erreur typée était attendue");
}

export function runGetRepoConformance(label: string, factory: GetRepoFactory): void {
  describe(`GitProvider getRepo and Repo.id: ${label}`, () => {
    const created = async (prefix = "get-repo"): Promise<{ ctx: GetRepoContext; repo: Repo }> => {
      const ctx = await factory();
      const repo = await ctx.provider.createRepo({
        auth: await ctx.auth(),
        owner: ctx.owner,
        name: ctx.uniqueName(prefix),
        visibility: "private",
      });
      return { ctx, repo };
    };

    it('createRepo returns an id: a non-empty string, never the "owner/name"', async () => {
      const { repo } = await created();
      expect(typeof repo.id).toBe("string");
      expect(repo.id.length).toBeGreaterThan(0);
      expect(repo.id).not.toContain("/");
      expect(repo.id).not.toBe(repo.ref.name);
    });

    it("two repositories have two distinct identifiers", async () => {
      const ctx = await factory();
      const auth = await ctx.auth();
      const make = () =>
        ctx.provider.createRepo({
          auth,
          owner: ctx.owner,
          name: ctx.uniqueName("get-repo-distinct"),
          visibility: "private",
        });
      const [first, second] = [await make(), await make()];
      expect(first.id).not.toBe(second.id);
    });

    it("getRepo of an existing repository returns the same repository (id, ref, visibility, branch, URL)", async () => {
      const { ctx, repo } = await created();
      const read = await ctx.provider.getRepo({ auth: await ctx.auth(), repo: repo.ref });
      expect(read).toEqual(repo);
      expect(read.id).toBe(repo.id);
      expect(read.visibility).toBe("private");
      expect(read.defaultBranch).toBe("main");
      expect(read.ref.owner).toEqual(ctx.owner);
    });

    it("getRepo is stable: two successive reads return the same id", async () => {
      const { ctx, repo } = await created();
      const auth = await ctx.auth();
      const [a, b] = [
        await ctx.provider.getRepo({ auth, repo: repo.ref }),
        await ctx.provider.getRepo({ auth, repo: repo.ref }),
      ];
      expect(a.id).toBe(b.id);
    });

    it("getRepo of a missing repository: GitNotFoundError", async () => {
      const ctx = await factory();
      const error = await rejection(
        ctx.provider.getRepo({
          auth: await ctx.auth(),
          repo: { owner: ctx.owner, name: ctx.uniqueName("absent") },
        }),
      );
      expect(error).toBeInstanceOf(GitNotFoundError);
      expect(error).toMatchObject({ operation: "getRepo" });
    });
  });
}
