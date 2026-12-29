import { GitNotFoundError, GitProviderError, WEBHOOK_EVENTS } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import {
  caught,
  createMockGitHub,
  installationAuth,
  providerOn,
  prRef,
  repoRef,
} from "./support/mock-github.ts";

const auth = installationAuth();
const REPO = "/repos/acme/demo";
const SHA = "0123456789abcdef0123456789abcdef01234567";
const pull = (overrides: Record<string, unknown> = {}) => ({
  number: 7,
  state: "open",
  merged: false,
  mergeable: null,
  title: "Titre",
  body: null,
  html_url: "https://github.com/acme/demo/pull/7",
  head: { sha: "h1", ref: "feat" },
  base: { ref: "main" },
  ...overrides,
});
const checkRun = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  head_sha: "h1",
  status: "completed",
  conclusion: "success",
  ...extra,
});

describe("readFile", () => {
  const file = (content: string, extra: Record<string, unknown> = {}) => ({
    body: { type: "file", path: "docs/a é.md", sha: "b1", encoding: "base64", content, ...extra },
  });

  it("decodes UTF-8 and resolves the branch into a commit SHA", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/contents/docs/a%20%C3%A9.md`]: file(
        Buffer.from("bonjour é").toString("base64"),
      ),
      [`GET ${REPO}/commits/feat/x`]: { body: { sha: "c9" } },
    });
    const result = await providerOn(mock).readFile({
      auth,
      repo: repoRef,
      ref: "feat/x",
      path: "docs/a é.md",
    });
    expect(result).toEqual({ path: "docs/a é.md", ref: "c9", content: "bonjour é", sha: "b1" });
    expect(mock.requests[0]?.query.get("ref")).toBe("feat/x");
  });

  it("a full SHA is not resolved a second time", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/contents/a.txt`]: file("YQ==", { path: "a.txt" }),
    });
    const result = await providerOn(mock).readFile({
      auth,
      repo: repoRef,
      ref: SHA,
      path: "a.txt",
    });
    expect(result.ref).toBe(SHA);
    expect(mock.requests).toHaveLength(1);
  });

  it("a folder is not found", async () => {
    const mock = createMockGitHub({ [`GET ${REPO}/contents/docs`]: { body: [{ type: "file" }] } });
    const error = await caught(
      providerOn(mock).readFile({ auth, repo: repoRef, ref: "main", path: "docs" }),
    );
    expect(error).toBeInstanceOf(GitNotFoundError);
  });

  it("a file without included content (too big): explicit port error", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/contents/big.bin`]: file("", { encoding: "none", content: undefined }),
    });
    const error = await caught(
      providerOn(mock).readFile({ auth, repo: repoRef, ref: "main", path: "big.bin" }),
    );
    expect(error.constructor).toBe(GitProviderError);
  });
});

describe("branches and tags", () => {
  const routes = {
    [`GET ${REPO}/commits/main`]: { body: { sha: "c1" } },
    [`POST ${REPO}/git/refs`]: { status: 201, body: {} },
  };

  it("createBranch: refs/heads/{name} on the base's SHA", async () => {
    const mock = createMockGitHub(routes);
    const branch = await providerOn(mock).createBranch({
      auth,
      repo: repoRef,
      base: "main",
      name: "feat",
    });
    expect(branch).toEqual({ name: "feat", sha: "c1" });
    expect(mock.writes()[0]?.body).toMatchObject({ ref: "refs/heads/feat", sha: "c1" });
  });

  it("createTag: lightweight tag refs/tags/{name}", async () => {
    const mock = createMockGitHub(routes);
    const tag = await providerOn(mock).createTag({ auth, repo: repoRef, ref: "main", name: "v1" });
    expect(tag).toEqual({ name: "v1", sha: "c1" });
    expect(mock.writes()[0]?.body).toMatchObject({ ref: "refs/tags/v1", sha: "c1" });
  });
});

describe("the signed version's tag and release (KO-606)", () => {
  it("createTag with a message: tag object, then refs/tags/{name} on it", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/commits/main`]: { body: { sha: "c1" } },
      [`POST ${REPO}/git/tags`]: { status: 201, body: { sha: "t1" } },
      [`POST ${REPO}/git/refs`]: { status: 201, body: {} },
    });
    const tag = await providerOn(mock).createTag({
      auth,
      repo: repoRef,
      ref: "main",
      name: "spec-v0.1.0",
      message: "Spec v0.1.0 signed",
      tagger: { name: "Koklo", email: "bot@koklo.dev" },
    });
    expect(tag).toEqual({ name: "spec-v0.1.0", sha: "c1" });
    expect(mock.writes()[0]?.body).toMatchObject({
      tag: "spec-v0.1.0",
      message: "Spec v0.1.0 signed",
      object: "c1",
      type: "commit",
      tagger: { name: "Koklo", email: "bot@koklo.dev" },
    });
    expect(mock.writes()[1]?.body).toMatchObject({ ref: "refs/tags/spec-v0.1.0", sha: "t1" });
  });

  it("listTags: matching refs, an annotated tag followed to its commit, sorted by name", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/git/matching-refs/tags/spec-v`]: {
        body: [
          { ref: "refs/tags/spec-v0.2.0", object: { type: "commit", sha: "c2" } },
          { ref: "refs/tags/spec-v0.1.0", object: { type: "tag", sha: "t1" } },
        ],
      },
      [`GET ${REPO}/git/tags/t1`]: { body: { sha: "t1", object: { type: "commit", sha: "c1" } } },
    });
    expect(await providerOn(mock).listTags({ auth, repo: repoRef, prefix: "spec-v" })).toEqual([
      { name: "spec-v0.1.0", sha: "c1" },
      { name: "spec-v0.2.0", sha: "c2" },
    ]);
  });

  it("createRelease: the one already there is kept, else one is published", async () => {
    const existing = createMockGitHub({
      [`GET ${REPO}/releases/tags/spec-v0.1.0`]: {
        body: { id: 5, html_url: "https://github.com/acme/demo/releases/tag/spec-v0.1.0" },
      },
    });
    const request = { auth, repo: repoRef, tag: "spec-v0.1.0", name: "v0.1.0", body: "Signed." };
    expect(await providerOn(existing).createRelease(request)).toEqual({
      id: "5",
      tag: "spec-v0.1.0",
      htmlUrl: "https://github.com/acme/demo/releases/tag/spec-v0.1.0",
    });
    expect(existing.writes()).toEqual([]);

    const fresh = createMockGitHub({
      [`POST ${REPO}/releases`]: {
        status: 201,
        body: { id: 6, html_url: "https://github.com/acme/demo/releases/tag/spec-v0.1.0" },
      },
    });
    expect((await providerOn(fresh).createRelease(request)).id).toBe("6");
    expect(fresh.writes()[0]?.body).toMatchObject({
      tag_name: "spec-v0.1.0",
      name: "v0.1.0",
      body: "Signed.",
      draft: false,
    });
  });
});

describe("pull requests", () => {
  it("createPullRequest: not a draft, state and checks of the head", async () => {
    const mock = createMockGitHub({
      [`POST ${REPO}/pulls`]: { status: 201, body: pull() },
      [`GET ${REPO}/commits/h1/check-runs`]: {
        body: {
          total_count: 4,
          check_runs: [
            checkRun("ci", { details_url: "https://ci.test/1", output: { summary: "ok" } }),
            checkRun("lint", { status: "weird", conclusion: "skipped" }),
            checkRun("deploy", { status: "in_progress", conclusion: null }),
            checkRun("old", { conclusion: "stale" }),
          ],
        },
      },
    });
    const result = await providerOn(mock).createPullRequest({
      auth,
      repo: repoRef,
      base: "main",
      head: "feat",
      title: "Titre",
      body: "Corps",
    });
    expect(mock.writes()[0]?.body).toMatchObject({ base: "main", head: "feat", draft: false });
    expect(result).toMatchObject({
      ref: prRef,
      status: "open",
      headSha: "h1",
      baseBranch: "main",
      headBranch: "feat",
      mergeable: null,
      title: "Titre",
      body: "",
      htmlUrl: "https://github.com/acme/demo/pull/7",
    });
    expect(result.checks).toEqual([
      {
        name: "ci",
        sha: "h1",
        status: "completed",
        conclusion: "success",
        detailsUrl: "https://ci.test/1",
        summary: "ok",
      },
      { name: "lint", sha: "h1", status: "queued", conclusion: "neutral" },
      { name: "deploy", sha: "h1", status: "in_progress" },
      { name: "old", sha: "h1", status: "completed", conclusion: "neutral" },
    ]);
  });

  it.each([
    ["fusionnée", pull({ merged: true, state: "closed", merge_commit_sha: "m1" }), "merged", "m1"],
    ["fermée", pull({ state: "closed" }), "closed", undefined],
  ] as const)("getPullRequestState : PR %s", async (_label, body, status, mergedSha) => {
    const mock = createMockGitHub({
      [`GET ${REPO}/pulls/7`]: { body },
      [`GET ${REPO}/commits/h1/check-runs`]: { body: { total_count: 0, check_runs: [] } },
    });
    const state = await providerOn(mock).getPullRequestState({ auth, pullRequest: prRef });
    expect(state.status).toBe(status);
    expect(state.mergedSha).toBe(mergedSha);
    expect(state.checks).toEqual([]);
  });

  it("mergePullRequest: GitHub answers merged=false: not-mergeable", async () => {
    const mock = createMockGitHub({
      [`GET ${REPO}/pulls/7`]: { body: pull() },
      [`PUT ${REPO}/pulls/7/merge`]: { body: { merged: false, sha: "" } },
    });
    const error = await caught(
      providerOn(mock).mergePullRequest({
        auth,
        pullRequest: prRef,
        method: "rebase",
        expectedHeadSha: "h1",
      }),
    );
    expect(error).toMatchObject({ reason: "not-mergeable" });
  });

  it("commentPullRequest: identifier as a string and URL", async () => {
    const mock = createMockGitHub({
      [`POST ${REPO}/issues/7/comments`]: {
        status: 201,
        body: { id: 99, html_url: "https://github.com/acme/demo/pull/7#issuecomment-99" },
      },
    });
    const comment = await providerOn(mock).commentPullRequest({
      auth,
      pullRequest: prRef,
      body: "bonjour",
    });
    expect(comment).toEqual({
      id: "99",
      htmlUrl: "https://github.com/acme/demo/pull/7#issuecomment-99",
    });
    expect(mock.writes()[0]?.body).toEqual({ body: "bonjour" });
  });
});

describe("publishCheck", () => {
  const created = { status: 201, body: checkRun("koklo/policy") };

  it("sends name, SHA, status, conclusion, link and output", async () => {
    const mock = createMockGitHub({ [`POST ${REPO}/check-runs`]: created });
    const run = await providerOn(mock).publishCheck({
      auth,
      repo: repoRef,
      sha: "h1",
      check: {
        name: "koklo/policy",
        status: "completed",
        conclusion: "success",
        title: "Politique",
        summary: "tout est vert",
        detailsUrl: "https://koklo.test/c/1",
      },
    });
    expect(run).toMatchObject({ name: "koklo/policy", sha: "h1", conclusion: "success" });
    expect(mock.writes()[0]?.body).toMatchObject({
      name: "koklo/policy",
      head_sha: "h1",
      status: "completed",
      conclusion: "success",
      details_url: "https://koklo.test/c/1",
      output: { title: "Politique", summary: "tout est vert" },
    });
  });

  it("does not send a queued/in_progress conclusion or an empty output", async () => {
    const mock = createMockGitHub({ [`POST ${REPO}/check-runs`]: created });
    await providerOn(mock).publishCheck({
      auth,
      repo: repoRef,
      sha: "h1",
      check: { name: "koklo/policy", status: "in_progress", conclusion: "in_progress" },
    });
    const body = mock.writes()[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty("conclusion");
    expect(body).not.toHaveProperty("output");
  });
});

describe("subscribeWebhooks", () => {
  const subscription = (events: readonly string[]) =>
    ({ repo: repoRef, events }) as Parameters<
      ReturnType<typeof providerOn>["subscribeWebhooks"]
    >[0]["subscription"];

  it("accepts the port's events without any network call", async () => {
    const mock = createMockGitHub();
    await providerOn(mock).subscribeWebhooks({
      auth,
      subscription: subscription([...WEBHOOK_EVENTS]),
    });
    expect(mock.requests).toEqual([]);
  });

  it("refuses an unknown event", async () => {
    const error = await caught(
      providerOn(createMockGitHub()).subscribeWebhooks({
        auth,
        subscription: subscription(["push", "star"]),
      }),
    );
    expect(error).toBeInstanceOf(GitProviderError);
    expect(error.message).toContain("star");
  });
});

describe("journal", () => {
  it("a successful operation logs operation and duration, without status", async () => {
    const entries: Array<Record<string, unknown>> = [];
    const mock = createMockGitHub({
      [`GET ${REPO}/commits/main`]: { body: { sha: "c1" } },
      [`POST ${REPO}/git/refs`]: { status: 201, body: {} },
    });
    await providerOn(mock, { logger: (entry) => entries.push({ ...entry }) }).createTag({
      auth,
      repo: repoRef,
      ref: "main",
      name: "v1",
    });
    expect(entries).toHaveLength(1);
    expect(Object.keys(entries[0] ?? {}).sort()).toEqual(["durationMs", "operation"]);
  });
});
