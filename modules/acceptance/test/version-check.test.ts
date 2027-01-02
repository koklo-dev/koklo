import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptance } from "../koklo.module.ts";
import { acceptanceCampaigns, acceptanceRuns } from "../src/db/tables.ts";
import {
  isFullSha,
  sameCommit,
  VERSION_CHECK,
  type VersionCheckFacts,
  versionCheckOn,
} from "../src/domain/version-check.ts";
import { readReport, sendReport } from "../src/operations/report.ts";
import { reportRun } from "../src/operations/results.ts";
import { readClientReport, sign } from "../src/operations/sign.ts";
import { applyPullRequest, type PullRequestEvent } from "../src/operations/version-check.ts";
import { PROJECT } from "./fake.ts";
import { readyCampaign, withCampaign } from "./report-fixture.ts";

/** The commit Marie accepts, in full (GitHub wants it so), and a commit pushed after it. */
const ACCEPTED = `a3f9c21${"0".repeat(33)}`;
const LATER = `b7e0d14${"1".repeat(33)}`;
const REPOSITORY = "atelier-lumiere/portail";

const ALL = ["acceptance.read", "acceptance.manage", "acceptance.clientRead", "acceptance.sign"];

const facts = (overrides: Partial<VersionCheckFacts> = {}): VersionCheckFacts => ({
  campaign: { number: 1, state: "signed", commit: ACCEPTED, version: "0.1.0" },
  accepted: {
    commit: "a3f9c21",
    version: "0.1.0",
    signer: "Marie Lefèvre",
    at: "2027-03-03T10:00:00.000Z",
  },
  ...overrides,
});

describe("koklo/version, pure (KO-1011)", () => {
  it("names the same commit in short or in full, never below seven characters", () => {
    expect(sameCommit(ACCEPTED, "A3F9C21")).toBe(true);
    expect(sameCommit("a3f9c21", ACCEPTED)).toBe(true);
    expect(sameCommit(LATER, "a3f9c21")).toBe(false);
    expect(sameCommit("a3f9", "a3f9c21")).toBe(false);
    expect(isFullSha(ACCEPTED)).toBe(true);
    expect(isFullSha("a3f9c21")).toBe(false);
  });

  it("is green on the accepted commit, with who signed and when", () => {
    expect(versionCheckOn(ACCEPTED, facts())).toEqual({
      state: "success",
      title: { key: "acceptance.check.signedTitle" },
      summary: {
        key: "acceptance.check.signed",
        params: {
          named: "yes",
          signer: "Marie Lefèvre",
          date: "2027-03-03T10:00:00.000Z",
          version: "0.1.0",
        },
      },
      dates: ["date"],
    });
    const anonymous = facts({ accepted: { ...facts().accepted!, signer: null } });
    expect(versionCheckOn(ACCEPTED, anonymous)?.summary.params).toMatchObject({ named: "no" });
  });

  it("is red on any other head commit, naming the accepted one", () => {
    expect(versionCheckOn(LATER, facts())).toMatchObject({
      state: "failure",
      summary: { key: "acceptance.check.missing", params: { accepted: "yes", commit: "a3f9c21" } },
    });
  });

  it("runs on the commit an open or sent campaign tries, and never turns green after a refusal", () => {
    const running = facts({
      campaign: { number: 2, state: "open", commit: LATER, version: "0.1.0" },
      accepted: null,
    });
    expect(versionCheckOn(LATER, running)).toMatchObject({
      state: "in_progress",
      summary: { params: { campaign: "R-2", version: "0.1.0" } },
    });
    expect(versionCheckOn(ACCEPTED, running)).toMatchObject({
      state: "failure",
      summary: { params: { accepted: "no", commit: "" } },
    });
    const sent = facts({ campaign: { number: 1, state: "sent", commit: LATER, version: "0.2.0" } });
    expect(versionCheckOn(LATER, sent)?.state).toBe("in_progress");
    expect(versionCheckOn(ACCEPTED, sent)?.state).toBe("success");
  });

  it("says nothing of a repository that never had a campaign", () => {
    expect(versionCheckOn(LATER, { campaign: null, accepted: null })).toBeNull();
  });
});

/** The report sent by Awa, then Marie at the keyboard, on a campaign opened on `commit`. */
async function sentToMarie(commit = ACCEPTED, available = true) {
  const context = await readyCampaign({
    permissions: ALL,
    names: { awa: "Awa Ndiaye", marie: "Marie Lefèvre" },
    checks: { available },
    commit,
    calls: {
      "versions.markAccepted": (input) => ({ ...(input as object), changed: true }),
    },
  });
  const people = context.call.getMockImplementation();
  context.call.mockImplementation(async (operation: string, input?: unknown) =>
    operation === "projects.people"
      ? { agency: [{ id: "jo", role: "owner" }], clients: [] }
      : people?.(operation, input),
  );
  await runOperation(sendReport, { projectId: PROJECT }, context.ctx);
  Object.assign(context.ctx, { actor: { kind: "person", userId: "marie" } });
  const read = await runOperation(readClientReport, { projectId: PROJECT }, context.ctx);
  context.publish.mockClear();
  return { ...context, fingerprint: read.report?.fingerprint ?? "" };
}

const pullRequest = (overrides: Partial<PullRequestEvent> = {}): PullRequestEvent => ({
  action: "synchronize",
  repository: "Atelier-Lumiere/Portail",
  defaultBranch: "main",
  pullRequest: { number: 7, headSha: LATER, base: "main", state: "open" },
  ...overrides,
});

describe("the release pull request's check (KO-1011)", () => {
  it("queues koklo/version running when a campaign opens on a full commit", async () => {
    const context = await withCampaign({ checks: { available: true }, commit: ACCEPTED });
    expect(context.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        repository: REPOSITORY,
        sha: ACCEPTED,
        name: VERSION_CHECK,
        state: "in_progress",
        summary: { key: "acceptance.check.running", params: { campaign: "R-1", version: "0.1.0" } },
      }),
    );
    // A short commit waits for the pull request's webhook, which gives the full one.
    const short = await withCampaign({ checks: { available: true } });
    expect(short.publish).not.toHaveBeenCalled();
  });

  it("turns green on the commit Marie accepted, with her name", async () => {
    const context = await sentToMarie();
    await runOperation(
      sign,
      { projectId: PROJECT, fingerprint: context.fingerprint, decision: "accepted" },
      context.ctx,
    );
    expect(context.publish).toHaveBeenCalledWith({
      repository: REPOSITORY,
      sha: ACCEPTED,
      name: VERSION_CHECK,
      state: "success",
      title: { key: "acceptance.check.signedTitle" },
      summary: expect.objectContaining({
        params: expect.objectContaining({ signer: "Marie Lefèvre", version: "0.1.0" }),
      }),
      dates: ["date"],
    });
  });

  it("publishes nothing on a short commit, nor when she does not sign yet", async () => {
    const short = await sentToMarie("a3f9c21");
    await runOperation(
      sign,
      { projectId: PROJECT, fingerprint: short.fingerprint, decision: "accepted" },
      short.ctx,
    );
    expect(short.publish).not.toHaveBeenCalled();
    const refused = await sentToMarie();
    await runOperation(
      sign,
      {
        projectId: PROJECT,
        fingerprint: refused.fingerprint,
        decision: "refused",
        words: "Le rappel part trop tôt.",
      },
      refused.ctx,
    );
    expect(refused.publish).not.toHaveBeenCalled();
  });

  it("is red on a commit pushed after the signature, green again on the accepted head", async () => {
    const context = await sentToMarie();
    await runOperation(
      sign,
      { projectId: PROJECT, fingerprint: context.fingerprint, decision: "accepted" },
      context.ctx,
    );
    context.publish.mockClear();
    Object.assign(context.ctx, { actor: { kind: "system" } });
    expect(await applyPullRequest(context.ctx, PROJECT, pullRequest())).toBe(true);
    expect(context.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        repository: "Atelier-Lumiere/Portail",
        sha: LATER,
        state: "failure",
        summary: {
          key: "acceptance.check.missing",
          params: { accepted: "yes", commit: "a3f9c21" },
        },
      }),
    );
    const head = pullRequest({
      action: "opened",
      pullRequest: { number: 7, headSha: ACCEPTED, base: "main", state: "open" },
    });
    expect(await applyPullRequest(context.ctx, PROJECT, head)).toBe(true);
    expect(context.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ sha: ACCEPTED, state: "success" }),
    );
  });

  it("leaves other actions, other bases, closed pull requests and other repositories alone", async () => {
    const context = await sentToMarie();
    Object.assign(context.ctx, { actor: { kind: "system" } });
    const ignored = [
      pullRequest({ action: "edited" }),
      pullRequest({ action: null }),
      pullRequest({ defaultBranch: null }),
      pullRequest({ pullRequest: { number: 7, headSha: LATER, base: "develop", state: "open" } }),
      pullRequest({ pullRequest: { number: 7, headSha: LATER, base: "main", state: "closed" } }),
      pullRequest({ repository: "atelier-lumiere/autre" }),
    ];
    for (const event of ignored) {
      expect(await applyPullRequest(context.ctx, PROJECT, event)).toBe(false);
    }
    expect(context.publish).not.toHaveBeenCalled();
  });

  it("runs on the commit a new run moves the campaign to", async () => {
    const context = await withCampaign({ checks: { available: true }, commit: ACCEPTED });
    await runOperation(
      reportRun,
      {
        projectId: PROJECT,
        repository: REPOSITORY,
        commit: LATER,
        tests: [{ name: "pays", outcome: "passed", tags: ["@TS-016-1"] }],
      },
      context.ctx,
    );
    expect(context.rows(acceptanceRuns)).toHaveLength(1);
    expect(context.publish).toHaveBeenCalledWith(
      expect.objectContaining({ sha: LATER, state: "in_progress" }),
    );
  });

  it("does nothing without the port", async () => {
    const context = await withCampaign({ commit: ACCEPTED });
    const campaign = context.rows(acceptanceCampaigns)[0];
    expect(campaign).toMatchObject({ commit: ACCEPTED });
    expect(await applyPullRequest(context.ctx, PROJECT, pullRequest())).toBe(false);
  });

  it("tells the report page whether the check can be published", async () => {
    const linked = await sentToMarie(ACCEPTED, true);
    Object.assign(linked.ctx, { actor: { kind: "person", userId: "awa" } });
    expect(
      (await runOperation(readReport, { projectId: PROJECT }, linked.ctx)).checkPublished,
    ).toBe(true);
    const unlinked = await sentToMarie(ACCEPTED, false);
    Object.assign(unlinked.ctx, { actor: { kind: "person", userId: "awa" } });
    expect(
      (await runOperation(readReport, { projectId: PROJECT }, unlinked.ctx)).checkPublished,
    ).toBe(false);
    const none = await withCampaign({});
    expect((await runOperation(readReport, { projectId: PROJECT }, none.ctx)).checkPublished).toBe(
      false,
    );
  });
});

/** Every source file of the module, as text. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "generated") return [];
    return statSync(path).isDirectory() ? sources(path) : [readFileSync(path, "utf8")];
  });
}

describe("what the module never does (KO-1011)", () => {
  it("has no operation that tags, merges or deploys", () => {
    const ids = acceptance.operations.map((operation) => operation.id);
    expect(ids.filter((id) => /tag|merge|deploy|release/i.test(id))).toEqual([]);
    const code = sources(join(import.meta.dirname, "..", "src")).join("\n");
    expect(code).not.toMatch(/\b(createTag|createRelease|mergePullRequest|createDeployment)\b/);
  });
});
