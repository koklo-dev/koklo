import { defineOperation, Invalid, z } from "@koklo/kit";
import { deliveryDeployments } from "../db/tables.ts";
import { goLiveEnvironment, versionOfTag } from "../domain/environments.ts";
import { DEPLOYMENT_STATES, headlineOf } from "../domain/github.ts";
import { message } from "../messages.ts";
import { keptSettings } from "./settings.ts";
import { actorId } from "./shared.ts";

/**
 * A deployment told by a door (KO-1102: a pipeline that is not a GitHub workflow, an agent, `koklo delivery report`):
 * recorded like a workflow run, one per `reportId` (telling it again moves its state). A go-live that succeeded gets its
 * site checked like one seen on GitHub. Koklo still deploys nothing: it writes down what it is told.
 */
export const reportDeployment = defineOperation({
  id: "delivery.report",
  summary:
    "Tells Koklo about a deployment it cannot see on GitHub (KO-1102): a pipeline of another CI, an agent, or `koklo delivery report`. `environment` names one of delivery.overview's environments (its id or its name), `state` is queued, running, succeeded or failed, `commit` the commit deployed, `ref` the branch or tag (a tag vX.Y.Z names the version), `reportId` your own id for this deployment (telling it again with the same id moves its state), `url` where its log is. A go-live that succeeded has its site checked, then the version is delivered. Koklo never deploys: it records what it is told. Owner, Admin and Developer, and their agents.",
  permission: "delivery.report",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    environment: z.string().trim().min(1).max(200),
    state: z.enum(DEPLOYMENT_STATES),
    commit: z
      .string()
      .trim()
      .regex(/^[0-9a-f]{7,40}$/i),
    ref: z.string().trim().min(1).max(200).optional(),
    reportId: z.string().trim().min(1).max(200),
    url: z.url().max(2000).optional(),
    headline: z.string().trim().max(500).optional(),
  }),
  output: z.object({
    id: z.string(),
    environment: z.string(),
    version: z.string().nullable(),
    state: z.enum(DEPLOYMENT_STATES),
    checking: z.boolean(),
    changed: z.boolean(),
  }),
  async run({ input, ctx }) {
    const settings = await keptSettings(ctx, input.projectId);
    const wanted = input.environment.toLowerCase();
    const environment = settings.environments.find(
      (item) =>
        item.id.toLowerCase() === wanted ||
        item.name.toLowerCase() === wanted ||
        ctx.t(item.name).toLowerCase() === wanted,
    );
    if (!environment) {
      throw new Invalid({
        key: "delivery.error.unknownEnvironment",
        params: { environment: input.environment },
      });
    }
    const target = goLiveEnvironment(settings.environments);
    const goLive = target?.id === environment.id;
    const ref =
      input.ref ??
      (environment.trigger.kind === "branch" ? environment.trigger.branch : input.commit);
    const version = versionOfTag(ref);
    const refKind = version ? "tag" : "branch";
    const repository = settings.repository ?? "";
    const runId = `report:${input.reportId}`;
    const checking = goLive && input.state === "succeeded" && environment.address !== null;
    const finishedAt = input.state === "succeeded" || input.state === "failed" ? new Date() : null;
    const facts = {
      environmentId: environment.id,
      environmentName: environment.name,
      version,
      ref,
      refKind,
      commit: input.commit.toLowerCase(),
      runUrl: input.url ?? null,
      state: input.state,
      finishedAt,
      headline: headlineOf(input.headline ?? ""),
      reportedBy: actorId(ctx),
      ...(input.state === "succeeded"
        ? { health: checking ? ("checking" as const) : null, healthAddress: environment.address }
        : {}),
    };
    const [kept] = await ctx.db.select(deliveryDeployments, {
      where: { projectId: input.projectId, repository, runId },
      limit: 1,
    });
    if (kept?.state === input.state) {
      return {
        id: kept.id,
        environment: environment.id,
        version,
        state: input.state,
        checking: kept.health === "checking",
        changed: false,
      };
    }
    const row = kept
      ? (await ctx.db.update(deliveryDeployments, { id: kept.id }, facts))[0]
      : await ctx.db.insert(deliveryDeployments, {
          projectId: input.projectId,
          repository,
          source: "report",
          runId,
          workflow: "",
          startedAt: new Date(),
          ...facts,
        });
    await ctx.emit("delivery.changed", {});
    return {
      id: row?.id ?? kept?.id ?? "",
      environment: environment.id,
      version,
      state: input.state,
      checking,
      changed: true,
    };
  },
  log: ({ output }) =>
    output.changed
      ? message("delivery.log.reported", {
          environment: output.environment,
          state: output.state,
        })
      : null,
});
