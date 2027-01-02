import { describe, expect, it } from "vitest";
import { deliveryDeployments, deliveryPullRequests, deliverySettings } from "../src/db/tables.ts";
import { environmentsOf } from "../src/domain/environments.ts";
import {
  applyDeliveryEvent,
  type DeliveryEvent,
  recordFailure,
  recordHealth,
  type WorkflowRunFact,
} from "../src/operations/github.ts";
import { contextOf, PROJECT, SALON_ENVIRONMENTS } from "./fake.ts";

const REPO = "atelier-lumiere/portail-reservation";
const SHA = "a3f9c21b4d5e6f708192a3b4c5d6e7f8091a2b3c";

const settings = (repository: string | null = REPO) =>
  new Map<unknown, Record<string, unknown>[]>([
    [
      deliverySettings,
      [
        {
          id: "s",
          organizationId: "org",
          projectId: PROJECT,
          repository,
          environments: environmentsOf(
            SALON_ENVIRONMENTS.map((item) => ({
              id: item.id,
              title: item.title,
              address: item.cells[0] ?? null,
              deployment: item.cells[1] ?? "",
            })),
          ).environments,
          source: "technical",
        },
      ],
    ],
  ]);

const run = (facts: Partial<WorkflowRunFact> = {}): DeliveryEvent => ({
  kind: "workflow_run",
  repository: REPO,
  run: {
    id: 901,
    attempt: 1,
    name: "Deploy",
    path: ".github/workflows/deploy.yml",
    headBranch: "v0.1.0",
    headSha: SHA,
    status: "in_progress",
    conclusion: null,
    url: "https://github.com/atelier-lumiere/portail-reservation/actions/runs/901",
    startedAt: "2027-03-04T09:11:00Z",
    updatedAt: "2027-03-04T09:11:00Z",
    message: "chore(main): release 0.1.0",
    actor: "awa-dev",
    ...facts,
  },
});

const release = (merged: boolean): DeliveryEvent => ({
  kind: "pull_request",
  repository: REPO,
  defaultBranch: "main",
  pullRequest: {
    number: 48,
    title: "chore(main): release 0.1.0",
    url: "https://github.com/x/pull/48",
    base: "main",
    head: "release-please--branches--main",
    headSha: SHA,
    state: merged ? "closed" : "open",
    merged,
    mergedBy: merged ? "awa-dev" : null,
    mergedAt: merged ? "2027-03-04T09:10:00Z" : null,
    mergeSha: merged ? "b".repeat(40) : null,
    changedFiles: 2,
  },
});

describe("what Delivery records of GitHub (KO-1102)", () => {
  it("keeps the release pull request and the conclusion of koklo/version on its head", async () => {
    const { ctx, rows, emit } = contextOf({ seed: settings(), actor: { kind: "system" } });
    expect((await applyDeliveryEvent(ctx, PROJECT, release(false), false)).changed).toBe(true);
    const check: DeliveryEvent = {
      kind: "check_run",
      repository: REPO,
      check: {
        name: "koklo/version",
        headSha: SHA,
        status: "completed",
        conclusion: "success",
        at: "2027-03-03T12:00:00Z",
      },
    };
    expect((await applyDeliveryEvent(ctx, PROJECT, check, false)).changed).toBe(true);
    const other = { ...check, check: { ...check.check, name: "tests" } };
    expect((await applyDeliveryEvent(ctx, PROJECT, other, false)).changed).toBe(false);
    await applyDeliveryEvent(ctx, PROJECT, release(true), false);
    const [pull] = rows(deliveryPullRequests);
    expect(pull).toMatchObject({
      number: 48,
      release: "0.1.0",
      state: "merged",
      mergedBy: "awa-dev",
      checkConclusion: "success",
    });
    expect(emit).toHaveBeenCalledWith("delivery.changed", {});
  });

  it("leaves out a pull request that releases nothing and a branch's still open", async () => {
    const { ctx, rows } = contextOf({ seed: settings(), actor: { kind: "system" } });
    const feature = release(false);
    if (feature.kind !== "pull_request") throw new Error("pull request");
    const open = {
      ...feature,
      pullRequest: { ...feature.pullRequest, title: "feat: rappels", base: "develop" },
    };
    expect((await applyDeliveryEvent(ctx, PROJECT, open, false)).changed).toBe(false);
    const elsewhere = { ...feature, pullRequest: { ...feature.pullRequest, base: "hotfix" } };
    expect((await applyDeliveryEvent(ctx, PROJECT, elsewhere, false)).changed).toBe(false);
    const merged = {
      ...open,
      pullRequest: { ...open.pullRequest, state: "closed" as const, merged: true, mergeSha: SHA },
    };
    expect((await applyDeliveryEvent(ctx, PROJECT, merged, false)).changed).toBe(true);
    expect(rows(deliveryPullRequests)[0]).toMatchObject({ release: null, state: "merged" });
  });

  it("records a tag's run on the go-live environment, and asks for the site check once it succeeded", async () => {
    const { ctx, rows } = contextOf({ seed: settings(), actor: { kind: "system" } });
    await applyDeliveryEvent(ctx, PROJECT, release(true), false);
    const started = await applyDeliveryEvent(ctx, PROJECT, run(), false);
    expect(started).toEqual({ changed: true });
    expect(rows(deliveryDeployments)[0]).toMatchObject({
      environmentId: "prod",
      version: "0.1.0",
      refKind: "tag",
      state: "running",
      pullNumber: 48,
      mergedBy: "awa-dev",
    });
    // The same news again changes nothing.
    expect((await applyDeliveryEvent(ctx, PROJECT, run(), false)).changed).toBe(false);
    const done = await applyDeliveryEvent(
      ctx,
      PROJECT,
      run({ status: "completed", conclusion: "success", updatedAt: "2027-03-04T09:14:00Z" }),
      false,
    );
    expect(done.goLive).toEqual({
      deploymentId: rows(deliveryDeployments)[0]?.id,
      address: "reserver.salon-lumiere.fr",
      version: "0.1.0",
    });
    expect(rows(deliveryDeployments)[0]).toMatchObject({ state: "succeeded", health: "checking" });
    const id = String(rows(deliveryDeployments)[0]?.id);
    expect(await recordHealth(ctx, id, "answers")).not.toBeNull();
    expect(rows(deliveryDeployments)[0]).toMatchObject({ health: "answers" });
    // Once answered, a second round does not move it again.
    expect(await recordHealth(ctx, id, "silent")).toBeNull();
  });

  it("records a push on a followed branch, says a failed run, and takes a new attempt", async () => {
    const { ctx, rows } = contextOf({ seed: settings(), actor: { kind: "system" } });
    const failed = await applyDeliveryEvent(
      ctx,
      PROJECT,
      run({
        headBranch: "develop",
        status: "completed",
        conclusion: "failure",
        message: "feat: rappels (TK-116)",
      }),
      false,
    );
    expect(failed.failed).toMatchObject({ repository: REPO, runId: 901 });
    expect(rows(deliveryDeployments)[0]).toMatchObject({
      environmentId: "recette",
      refKind: "branch",
      version: null,
      headline: "feat: rappels (TK-116)",
    });
    const id = String(rows(deliveryDeployments)[0]?.id);
    await recordFailure(ctx, id, {
      job: "deploy",
      step: "ssh",
      lines: ["Error"],
      reason: { key: "delivery.failure.network" },
    });
    expect(rows(deliveryDeployments)[0]?.failure).toMatchObject({ job: "deploy" });
    await applyDeliveryEvent(ctx, PROJECT, run({ headBranch: "develop", attempt: 2 }), false);
    expect(rows(deliveryDeployments)[0]).toMatchObject({
      runAttempt: 2,
      state: "running",
      failure: null,
    });
    // An older attempt arriving late is left out.
    expect(
      (
        await applyDeliveryEvent(
          ctx,
          PROJECT,
          run({ headBranch: "develop", attempt: 1, status: "completed", conclusion: "failure" }),
          false,
        )
      ).changed,
    ).toBe(false);
  });

  it("leaves out what is not a followed deployment", async () => {
    const { ctx, rows } = contextOf({ seed: settings(), actor: { kind: "system" } });
    expect(
      (
        await applyDeliveryEvent(
          ctx,
          PROJECT,
          run({ name: "CI", path: ".github/workflows/ci.yml" }),
          false,
        )
      ).changed,
    ).toBe(false);
    expect(
      (await applyDeliveryEvent(ctx, PROJECT, run({ headBranch: "feature/x" }), false)).changed,
    ).toBe(false);
    expect(
      (
        await applyDeliveryEvent(
          ctx,
          PROJECT,
          run({ status: "completed", conclusion: "skipped" }),
          false,
        )
      ).changed,
    ).toBe(false);
    expect(
      (await applyDeliveryEvent(ctx, PROJECT, { ...run(), repository: "someone/else" }, true))
        .changed,
    ).toBe(false);
    expect(rows(deliveryDeployments)).toEqual([]);
  });

  it("follows the project's own repository before anyone opened Delivery, with Koklo's environments", async () => {
    const { ctx, rows } = contextOf({ actor: { kind: "system" } });
    expect((await applyDeliveryEvent(ctx, PROJECT, run(), false)).changed).toBe(false);
    expect((await applyDeliveryEvent(ctx, PROJECT, run(), true)).changed).toBe(true);
    expect(rows(deliveryDeployments)[0]).toMatchObject({
      environmentId: "production",
      environmentName: "delivery.environment.production",
    });
  });
});
