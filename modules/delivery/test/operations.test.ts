import { describe, expect, it } from "vitest";
import { deliveryDeployments, deliveryPullRequests, deliverySettings } from "../src/db/tables.ts";
import { readClientSite } from "../src/operations/client-site.ts";
import { createFailureTicket } from "../src/operations/failure-ticket.ts";
import { readGoLive } from "../src/operations/go-live.ts";
import { readHistory } from "../src/operations/history.ts";
import { readOverview } from "../src/operations/overview.ts";
import { reportDeployment } from "../src/operations/report.ts";
import { contextOf, PROJECT, runDoor } from "./fake.ts";

const REPO = "atelier-lumiere/portail-reservation";
const SIGNED = {
  "0.1.0": {
    at: "2027-03-03T10:00:00Z",
    decision: "accepted" as const,
    signer: "Marie",
    commit: "a3f9c21",
  },
};

type Row = Record<string, unknown>;
const deployment = (facts: Row): Row => ({
  projectId: PROJECT,
  organizationId: "org",
  repository: REPO,
  environmentId: "prod",
  environmentName: "Production",
  version: "0.1.0",
  ref: "v0.1.0",
  refKind: "tag",
  commit: "a3f9c21b4d5e6f708192a3b4c5d6e7f8091a2b3c",
  source: "github",
  runId: "901",
  runAttempt: 1,
  workflow: "Deploy",
  runUrl: "https://github.com/x/actions/runs/901",
  state: "succeeded",
  startedAt: new Date("2027-03-04T09:11:00Z"),
  finishedAt: new Date("2027-03-04T09:14:00Z"),
  headline: "chore(main): release 0.1.0",
  pullNumber: 48,
  pullTitle: "chore(main): release 0.1.0",
  mergedBy: "awa-dev",
  reportedBy: null,
  health: "answers",
  healthAddress: "reserver.salon-lumiere.fr",
  healthAt: new Date("2027-03-04T09:14:20Z"),
  failure: null,
  ...facts,
});

describe("delivery.overview (KO-1101)", () => {
  it("lists the Technical deliverable's environments and keeps them for the webhooks", async () => {
    const { ctx, rows } = contextOf({ signed: SIGNED });
    const read = await runDoor(readOverview, { projectId: PROJECT }, ctx);
    expect(read.client).toBe("Marie");
    expect(read.repository).toBe(REPO);
    expect(read.source).toBe("technical");
    expect(
      read.environments.map((item) => [item.name, item.trigger, item.branch, item.goLive]),
    ).toEqual([
      ["Développement", "none", null, false],
      ["Recette", "branch", "develop", false],
      ["Production", "tag", null, true],
    ]);
    expect(read.versions).toEqual([{ number: "0.1.0", state: "ready" }]);
    expect(read.followed).toMatchObject({
      number: "0.1.0",
      state: "ready",
      signedAt: "2027-03-03T10:00:00Z",
    });
    expect(read.next).toEqual({ number: "0.2.0", state: "framing" });
    expect(rows(deliverySettings)).toHaveLength(1);
    // Read again unchanged, the kept copy is not written again.
    await runDoor(readOverview, { projectId: PROJECT }, ctx);
    expect(rows(deliverySettings)).toHaveLength(1);
  });

  it("says what is online on each environment, and falls back on Koklo's environments", async () => {
    const seed = new Map<unknown, Row[]>([[deliveryDeployments, [deployment({})]]]);
    const { ctx } = contextOf({
      seed,
      environments: "fails",
      versions: [{ number: "0.1.0", state: "delivered", deliveredAt: "2027-03-04T09:14:20Z" }],
      signed: SIGNED,
    });
    const read = await runDoor(readOverview, { projectId: PROJECT }, ctx);
    expect(read.source).toBe("default");
    expect(read.environments.map((item) => item.id)).toEqual(["test", "production"]);
    // The row names the salon's prod: under Koklo's defaults nothing is online on "production".
    expect(read.environments[1]?.current).toBeNull();
    expect(read.followed?.state).toBe("live");
  });

  it("says nothing is followed before a version is signed", async () => {
    const { ctx } = contextOf({ versions: [{ number: "0.1.0", state: "framing" }] });
    const read = await runDoor(readOverview, { projectId: PROJECT }, ctx);
    expect(read.followed).toBeNull();
    expect(read.versions).toEqual([]);
  });
});

describe("delivery.goLive (KO-1104)", () => {
  it("walks the six steps with the release pull request and the run", async () => {
    const seed = new Map<unknown, Row[]>([
      [
        deliveryPullRequests,
        [
          {
            id: "p",
            organizationId: "org",
            projectId: PROJECT,
            repository: REPO,
            number: 48,
            title: "chore(main): release 0.1.0",
            url: "https://github.com/x/pull/48",
            baseBranch: "main",
            headBranch: "release-please--branches--main",
            headSha: "a3f9c21",
            release: "0.1.0",
            state: "merged",
            changedFiles: 2,
            mergedBy: "awa-dev",
            mergedAt: new Date("2027-03-04T09:10:00Z"),
            checkConclusion: "success",
            createdAt: new Date(),
          },
        ],
      ],
      [
        deliveryDeployments,
        [deployment({ id: "d", state: "running", finishedAt: null, health: null, healthAt: null })],
      ],
    ]);
    const { ctx } = contextOf({ seed, signed: SIGNED });
    const read = await runDoor(readGoLive, { projectId: PROJECT, version: "v0.1.0" }, ctx);
    expect(read.state).toBe("running");
    expect(read.environment).toEqual({
      name: "Production",
      named: "team",
      address: "reserver.salon-lumiere.fr",
    });
    expect(read.steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "done",
      "current",
      "waiting",
      "waiting",
    ]);
    expect(read.pull).toMatchObject({
      number: 48,
      check: "success",
      mergedBy: "awa-dev",
      changedFiles: 2,
    });
    expect(read.deployment).toMatchObject({ id: "d", state: "running", ref: "v0.1.0" });
  });

  it("is refused for a version not signed", async () => {
    const { ctx } = contextOf();
    await expect(
      runDoor(readGoLive, { projectId: PROJECT, version: "0.2.0" }, ctx),
    ).rejects.toMatchObject({
      messageKey: "delivery.error.notSigned",
    });
  });
});

describe("delivery.history (KO-1103)", () => {
  const many = () =>
    new Map<unknown, Row[]>([
      [
        deliveryDeployments,
        Array.from({ length: 12 }, (_, index) =>
          deployment({
            id: `d${index}`,
            runId: String(index),
            environmentId: index % 2 ? "recette" : "prod",
            environmentName: index % 2 ? "Recette" : "Production",
            headline: index === 3 ? "feat: rappels (TK-116)" : `change ${index}`,
            startedAt: new Date(Date.UTC(2027, 2, 1 + index)),
            finishedAt: null,
            health: null,
          }),
        ),
      ],
    ]);

  it("gives ten a page, newest first, for one environment or all, searched", async () => {
    const { ctx } = contextOf({ seed: many() });
    const first = await runDoor(readHistory, { projectId: PROJECT }, ctx);
    expect(first.total).toBe(12);
    expect(first.items).toHaveLength(10);
    expect(first.items[0]?.id).toBe("d11");
    const second = await runDoor(readHistory, { projectId: PROJECT, page: 2 }, ctx);
    expect(second.items.map((item) => item.id)).toEqual(["d1", "d0"]);
    const recette = await runDoor(readHistory, { projectId: PROJECT, environment: "recette" }, ctx);
    expect(recette.total).toBe(6);
    const found = await runDoor(readHistory, { projectId: PROJECT, search: "tk-116" }, ctx);
    expect(found.items.map((item) => item.id)).toEqual(["d3"]);
    expect(found.environments.map((item) => item.id)).toEqual(["test", "production"]);
  });
});

describe("delivery.report (KO-1102)", () => {
  it("records what a door tells, once per report, and asks for the site check of a go-live", async () => {
    const { ctx, rows } = contextOf({ signed: SIGNED });
    await runDoor(readOverview, { projectId: PROJECT }, ctx);
    const running = await runDoor(
      reportDeployment,
      {
        projectId: PROJECT,
        environment: "Production",
        state: "running",
        commit: "A3F9C21",
        ref: "v0.1.0",
        reportId: "gl-1",
      },
      ctx,
    );
    expect(running).toMatchObject({
      environment: "prod",
      version: "0.1.0",
      state: "running",
      checking: false,
      changed: true,
    });
    const again = await runDoor(
      reportDeployment,
      {
        projectId: PROJECT,
        environment: "prod",
        state: "running",
        commit: "a3f9c21",
        ref: "v0.1.0",
        reportId: "gl-1",
      },
      ctx,
    );
    expect(again.changed).toBe(false);
    const done = await runDoor(
      reportDeployment,
      {
        projectId: PROJECT,
        environment: "prod",
        state: "succeeded",
        commit: "a3f9c21",
        ref: "v0.1.0",
        reportId: "gl-1",
      },
      ctx,
    );
    expect(done).toMatchObject({ checking: true, changed: true });
    expect(rows(deliveryDeployments)).toHaveLength(1);
    expect(rows(deliveryDeployments)[0]).toMatchObject({
      source: "report",
      reportedBy: "awa",
      health: "checking",
    });
    expect(reportDeployment.log?.({ input: {} as never, output: done })).toMatchObject({
      key: "delivery.log.reported",
    });
  });

  it("is refused for an environment Koklo does not know", async () => {
    const { ctx } = contextOf();
    await expect(
      runDoor(
        reportDeployment,
        {
          projectId: PROJECT,
          environment: "Staging",
          state: "running",
          commit: "a3f9c21",
          reportId: "x",
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "delivery.error.unknownEnvironment" });
  });

  it("names Koklo's Test environment in the reader's words", async () => {
    const { ctx } = contextOf({ environments: "fails" });
    await runDoor(readOverview, { projectId: PROJECT }, ctx);
    const read = await runDoor(
      reportDeployment,
      {
        projectId: PROJECT,
        environment: "test",
        state: "succeeded",
        commit: "a3f9c21",
        reportId: "y",
      },
      ctx,
    );
    expect(read).toMatchObject({ environment: "test", version: null, checking: false });
  });
});

describe("delivery.failureTicket (KO-1106)", () => {
  it("makes a blocking ticket titled after what Koklo read", async () => {
    const made: unknown[] = [];
    const seed = new Map<unknown, Row[]>([
      [
        deliveryDeployments,
        [
          deployment({
            id: "00000000-0000-4000-8000-000000000009",
            state: "failed",
            health: null,
            failure: {
              job: "deploy",
              step: null,
              lines: [],
              reason: { key: "delivery.failure.network" },
            },
          }),
        ],
      ],
    ]);
    const { ctx } = contextOf({
      seed,
      calls: {
        "tickets.createDefect": (input) => {
          made.push(input);
          return { key: "TK-117" };
        },
      },
    });
    const out = await runDoor(
      createFailureTicket,
      { projectId: PROJECT, deploymentId: "00000000-0000-4000-8000-000000000009" },
      ctx,
    );
    expect(out).toEqual({ key: "TK-117", version: "0.1.0" });
    expect(made[0]).toMatchObject({
      version: "0.1.0",
      returnId: "00000000-0000-4000-8000-000000000009",
      defect: "blocking",
      title: "Mise en ligne de v0.1.0 : Le serveur de destination n’a pas répondu.",
    });
  });

  it("is refused for a deployment that did not fail", async () => {
    const seed = new Map<unknown, Row[]>([
      [deliveryDeployments, [deployment({ id: "00000000-0000-4000-8000-000000000001" })]],
    ]);
    const { ctx } = contextOf({ seed });
    await expect(
      runDoor(
        createFailureTicket,
        { projectId: PROJECT, deploymentId: "00000000-0000-4000-8000-000000000001" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "delivery.error.notFailed" });
  });
});

describe("delivery.clientSite (KO-1107)", () => {
  const client = (seed: Map<unknown, Row[]>, campaign: string, version = "0.1.0") =>
    contextOf({
      seed,
      permissions: ["delivery.clientRead"],
      calls: {
        "acceptance.clientNotes": () => ({ version }),
        "acceptance.clientWindow": () => ({ campaign: { state: campaign } }),
      },
    });
  const kept = (): Row[] => [
    {
      id: "s",
      organizationId: "org",
      projectId: PROJECT,
      repository: REPO,
      source: "technical",
      environments: [
        {
          id: "prod",
          name: "Production",
          named: "team",
          address: "reserver.salon-lumiere.fr",
          trigger: { kind: "tag" },
        },
      ],
    },
  ];

  it("says none before she accepted, soon once she did, late an hour after the merge, then live", async () => {
    const none = client(new Map([[deliverySettings, kept()]]), "sent");
    expect(await runDoor(readClientSite, { projectId: PROJECT }, none.ctx)).toMatchObject({
      state: "none",
    });
    const soon = client(new Map([[deliverySettings, kept()]]), "signed");
    expect(await runDoor(readClientSite, { projectId: PROJECT }, soon.ctx)).toMatchObject({
      state: "soon",
      version: "0.1.0",
      address: "reserver.salon-lumiere.fr",
    });
    const late = client(
      new Map<unknown, Row[]>([
        [deliverySettings, kept()],
        [deliveryDeployments, [deployment({ state: "failed", health: null })]],
      ]),
      "signed",
    );
    expect(await runDoor(readClientSite, { projectId: PROJECT }, late.ctx)).toMatchObject({
      state: "late",
    });
    const live = client(
      new Map<unknown, Row[]>([
        [deliverySettings, kept()],
        [deliveryDeployments, [deployment({})]],
      ]),
      "open",
      "0.2.0",
    );
    expect(await runDoor(readClientSite, { projectId: PROJECT }, live.ctx)).toEqual({
      state: "live",
      version: "0.1.0",
      address: "reserver.salon-lumiere.fr",
      liveAt: "2027-03-04T09:14:20.000Z",
      next: "0.2.0",
    });
  });
});
