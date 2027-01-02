import { describe, expect, it } from "vitest";
import {
  DEFAULT_ENVIRONMENTS,
  environmentOfRun,
  environmentsOf,
  goLiveEnvironment,
  runRefOf,
  triggerOf,
  versionOfTag,
} from "../src/domain/environments.ts";
import { failureOf, maskSecrets, reasonOf } from "../src/domain/failure.ts";
import {
  deploymentStateOf,
  headlineOf,
  isDeploymentWorkflow,
  releaseVersionOf,
  ticketOf,
} from "../src/domain/github.ts";
import { goLiveOf } from "../src/domain/go-live.ts";
import { checkAddress, isPrivateIp, isPublicHost } from "../src/domain/health.ts";

describe("environments (sprint 11 decisions)", () => {
  it("reads how GitHub reaches an environment from its deployment line, by rules", () => {
    expect(triggerOf("À chaque fusion sur develop", "recette.salon.fr")).toEqual({
      kind: "branch",
      branch: "develop",
    });
    expect(triggerOf("On every merge to main", "staging.app.io")).toEqual({
      kind: "branch",
      branch: "main",
    });
    expect(triggerOf("Au tag vX.Y.Z, après la recette signée", "salon.fr")).toEqual({
      kind: "tag",
    });
    expect(triggerOf("Sur le poste, non suivi", "localhost:5173")).toEqual({ kind: "none" });
    expect(triggerOf("À chaque fusion sur develop", null)).toEqual({ kind: "none" });
    expect(triggerOf("Quand on veut", "salon.fr")).toEqual({ kind: "none" });
    expect(triggerOf("sur la branche", "salon.fr")).toEqual({ kind: "none" });
  });

  it("takes the Technical deliverable's environments in its order, else Test and Production", () => {
    expect(environmentsOf([])).toEqual({ environments: DEFAULT_ENVIRONMENTS, source: "default" });
    const { environments, source } = environmentsOf([
      {
        id: "r",
        title: "Recette",
        address: "https://recette.salon.fr/",
        deployment: "sur develop",
      },
      { id: "p", title: "Production", address: "salon.fr", deployment: "au tag" },
    ]);
    expect(source).toBe("technical");
    expect(environments.map((item) => [item.name, item.address, item.trigger.kind])).toEqual([
      ["Recette", "recette.salon.fr", "branch"],
      ["Production", "salon.fr", "tag"],
    ]);
    expect(goLiveEnvironment(environments)?.id).toBe("p");
    expect(goLiveEnvironment([environments[0] as never])).toBeNull();
  });

  it("finds the environment a run reaches: a tag vX.Y.Z the go-live's, a branch its own", () => {
    const envs = DEFAULT_ENVIRONMENTS;
    expect(environmentOfRun(envs, { kind: "tag", name: "v0.1.0" })?.id).toBe("production");
    expect(environmentOfRun(envs, { kind: "tag", name: "nightly" })).toBeNull();
    expect(environmentOfRun(envs, { kind: "branch", name: "develop" })?.id).toBe("test");
    expect(environmentOfRun(envs, { kind: "branch", name: "feature/x" })).toBeNull();
    expect(runRefOf("refs/tags/v0.1.0", false)).toEqual({ kind: "tag", name: "v0.1.0" });
    expect(runRefOf("refs/heads/develop", true)).toEqual({ kind: "branch", name: "develop" });
    expect(runRefOf("v0.2.0", true)).toEqual({ kind: "tag", name: "v0.2.0" });
    expect(versionOfTag("v1.2.3")).toBe("1.2.3");
    expect(versionOfTag("1.2")).toBeNull();
  });
});

describe("what Delivery reads of GitHub", () => {
  it("knows a deployment workflow by its file or its name", () => {
    expect(isDeploymentWorkflow("CI", ".github/workflows/deploy.yml")).toBe(true);
    expect(isDeploymentWorkflow("Release", ".github/workflows/cd.yml")).toBe(true);
    expect(isDeploymentWorkflow("Déploiement", "x.yml")).toBe(true);
    expect(isDeploymentWorkflow("CI", ".github/workflows/ci.yml")).toBe(false);
  });

  it("finds the version a release pull request releases", () => {
    expect(releaseVersionOf("chore(main): release 0.1.0", "release-please--branches--main")).toBe(
      "0.1.0",
    );
    expect(releaseVersionOf("Release v0.2.0", "x")).toBe("0.2.0");
    expect(releaseVersionOf("Bump", "release/v1.0.0")).toBe("1.0.0");
    expect(releaseVersionOf("feat: rappels", "tk-116")).toBeNull();
  });

  it("says a run's state, and leaves out a skipped one", () => {
    expect(deploymentStateOf("queued", null)).toBe("queued");
    expect(deploymentStateOf("in_progress", null)).toBe("running");
    expect(deploymentStateOf("completed", "success")).toBe("succeeded");
    expect(deploymentStateOf("completed", "cancelled")).toBe("failed");
    expect(deploymentStateOf("completed", "skipped")).toBeNull();
    expect(headlineOf("feat: rappels\n\nbody")).toBe("feat: rappels");
    expect(headlineOf("x".repeat(200))).toHaveLength(120);
    expect(ticketOf("fix(TK-116): rappels")).toBe("TK-116");
    expect(ticketOf("nothing")).toBeNull();
  });
});

describe("the go-live's six steps (KO-1104)", () => {
  const signedAt = "2027-03-03T10:00:00Z";
  it("waits for the client's signature", () => {
    const live = goLiveOf({
      versionState: "acceptance",
      signedAt: null,
      releasePull: null,
      deployment: null,
    });
    expect(live.state).toBe("waiting");
    expect(live.steps.map((step) => step.state)).toEqual([
      "current",
      "waiting",
      "waiting",
      "waiting",
      "waiting",
      "waiting",
    ]);
  });

  it("is ready once signed, the check green: the merge is a person's", () => {
    const live = goLiveOf({
      versionState: "acceptance",
      signedAt,
      releasePull: { state: "open", checkConclusion: "success", mergedBy: null, mergedAt: null },
      deployment: null,
    });
    expect(live.state).toBe("ready");
    expect(live.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "current",
      "waiting",
      "waiting",
      "waiting",
    ]);
  });

  it("says a refused check", () => {
    const live = goLiveOf({
      versionState: "acceptance",
      signedAt,
      releasePull: { state: "open", checkConclusion: "failure", mergedBy: null, mergedAt: null },
      deployment: null,
    });
    expect(live.steps[1]?.state).toBe("failed");
  });

  const run = {
    state: "running" as const,
    startedAt: "2027-03-04T09:10:00Z",
    finishedAt: null,
    health: null,
    healthAt: null,
    hasAddress: true,
  };
  const merged = {
    state: "merged" as const,
    checkConclusion: "success",
    mergedBy: "awa",
    mergedAt: "2027-03-04T09:10:00Z",
  };

  it("runs, checks the site, then is live", () => {
    expect(
      goLiveOf({ versionState: "acceptance", signedAt, releasePull: merged, deployment: run })
        .state,
    ).toBe("running");
    const checking = goLiveOf({
      versionState: "acceptance",
      signedAt,
      releasePull: merged,
      deployment: {
        ...run,
        state: "succeeded",
        finishedAt: "2027-03-04T09:13:00Z",
        health: "checking",
      },
    });
    expect(checking.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "current",
      "waiting",
    ]);
    const live = goLiveOf({
      versionState: "delivered",
      signedAt,
      releasePull: merged,
      deployment: {
        ...run,
        state: "succeeded",
        finishedAt: "2027-03-04T09:13:00Z",
        health: "answers",
        healthAt: "2027-03-04T09:14:00Z",
      },
    });
    expect(live.state).toBe("live");
    expect(live.liveAt).toBe("2027-03-04T09:14:00Z");
  });

  it("fails when the run fails or the site stays silent", () => {
    const failed = goLiveOf({
      versionState: "acceptance",
      signedAt,
      releasePull: merged,
      deployment: { ...run, state: "failed", finishedAt: "2027-03-04T09:12:00Z" },
    });
    expect(failed.state).toBe("failed");
    expect(failed.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "done",
      "failed",
      "waiting",
      "failed",
    ]);
    const silent = goLiveOf({
      versionState: "acceptance",
      signedAt,
      releasePull: merged,
      deployment: {
        ...run,
        state: "succeeded",
        finishedAt: "2027-03-04T09:12:00Z",
        health: "silent",
      },
    });
    expect(silent.state).toBe("failed");
    expect(silent.steps[4]?.state).toBe("failed");
  });

  it("is live without a site to check, and for a version delivered before Koklo saw a run", () => {
    expect(
      goLiveOf({
        versionState: "acceptance",
        signedAt,
        releasePull: null,
        deployment: {
          ...run,
          state: "succeeded",
          finishedAt: "2027-03-04T09:12:00Z",
          hasAddress: false,
        },
      }).state,
    ).toBe("live");
    expect(
      goLiveOf({ versionState: "delivered", signedAt: null, releasePull: null, deployment: null })
        .state,
    ).toBe("live");
  });
});

describe("what Koklo reads in a failed run's log (KO-1106)", () => {
  it("masks what looks like a secret", () => {
    expect(maskSecrets("token ghp_abcdefghijklmnopqrstuvwxyz0123")).toBe("token ***");
    expect(maskSecrets("PASSWORD=hunter2 next")).toBe("PASSWORD=*** next");
    expect(maskSecrets("Authorization: Bearer abc.def")).toBe("Authorization: Bearer ***");
    expect(maskSecrets("postgres://app:s3cret@db:5432/x")).toBe("postgres://app:***@db:5432/x");
    expect(maskSecrets("AKIAABCDEFGHIJKLMNOP")).toBe("***");
    expect(maskSecrets("nothing to hide")).toBe("nothing to hide");
  });

  it("keeps the lines that say why, and a reason by rules", () => {
    const log = [
      "2027-03-04T09:12:00.0000000Z ##[group]Run deploy",
      "2027-03-04T09:12:01.0000000Z Pulling image",
      "2027-03-04T09:12:02.0000000Z Error: connect ECONNREFUSED 10.0.0.2:22",
      "2027-03-04T09:12:03.0000000Z ##[error]Process completed with exit code 1.",
    ].join("\n");
    const failure = failureOf(log, "deploy", "Push to server");
    expect(failure.job).toBe("deploy");
    expect(failure.step).toBe("Push to server");
    expect(failure.lines).toEqual([
      "Error: connect ECONNREFUSED 10.0.0.2:22",
      "Process completed with exit code 1.",
    ]);
    expect(failure.reason.key).toBe("delivery.failure.network");
    expect(failureOf("all good\nbye", null, null).lines).toEqual(["all good", "bye"]);
    expect(reasonOf(["3 failed, 12 passed"]).key).toBe("delivery.failure.tests");
    expect(reasonOf(["error TS2322: nope"]).key).toBe("delivery.failure.build");
    expect(reasonOf(["secret DEPLOY_KEY is not set"]).key).toBe("delivery.failure.secret");
    expect(reasonOf(["permission denied (publickey)"]).key).toBe("delivery.failure.permission");
    expect(reasonOf(["ENOSPC"]).key).toBe("delivery.failure.disk");
    expect(reasonOf(["The run was canceled"]).key).toBe("delivery.failure.cancelled");
    expect(reasonOf(["something odd"]).key).toBe("delivery.failure.generic");
  });
});

describe("the site check (KO-1105)", () => {
  it("asks only public names resolving to public addresses", () => {
    expect(isPublicHost("reserver.salon-lumiere.fr")).toBe(true);
    for (const host of ["localhost", "10.0.0.1", "db.internal", "intranet", "[::1]", "x.local"]) {
      expect(isPublicHost(host)).toBe(false);
    }
    for (const ip of [
      "10.1.2.3",
      "127.0.0.1",
      "192.168.1.1",
      "172.20.0.1",
      "169.254.169.254",
      "::1",
      "fd00::1",
      "100.64.0.1",
    ]) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    expect(isPrivateIp("93.184.216.34")).toBe(false);
    expect(isPrivateIp("2606:4700::1111")).toBe(false);
  });

  it("says the site answers below 500, over https, without following a redirect", async () => {
    const asked: string[] = [];
    const ports = (status: number, ips = ["93.184.216.34"]) => ({
      resolve: async () => ips,
      fetch: async (url: string, init: { redirect: string }) => {
        asked.push(`${url} ${init.redirect}`);
        return { status };
      },
    });
    expect(await checkAddress("reserver.salon-lumiere.fr", ports(200))).toBe(true);
    expect(asked).toEqual(["https://reserver.salon-lumiere.fr/ manual"]);
    expect(await checkAddress("http://salon.fr/app", ports(301))).toBe(true);
    expect(await checkAddress("salon.fr", ports(503))).toBe(false);
    expect(await checkAddress("salon.fr", ports(200, ["10.0.0.5"]))).toBe(false);
    expect(await checkAddress("salon.fr:8080", ports(200))).toBe(false);
    expect(await checkAddress("localhost", ports(200))).toBe(false);
    expect(
      await checkAddress("salon.fr", {
        resolve: async () => ["93.184.216.34"],
        fetch: async () => {
          throw new Error("down");
        },
      }),
    ).toBe(false);
  });
});
