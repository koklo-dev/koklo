import type { OperationContext, RowOf } from "@koklo/kit";
import { deliveryDeployments, deliveryPullRequests } from "../db/tables.ts";
import { goLiveEnvironment } from "../domain/environments.ts";
import { type GoLive, goLiveOf } from "../domain/go-live.ts";
import type { DeliverySettings } from "./settings.ts";
import type { VersionFact } from "./shared.ts";

export type DeploymentRow = RowOf<typeof deliveryDeployments>;
export type PullRow = RowOf<typeof deliveryPullRequests>;

/** Everything Delivery knows of one version's go-live. */
export interface VersionGoLive {
  readonly version: VersionFact;
  readonly signed: {
    readonly at: string;
    readonly decision: "accepted" | "reserves";
    readonly signer: string | null;
    readonly commit: string;
  } | null;
  readonly pull: PullRow | null;
  readonly deployment: DeploymentRow | null;
  readonly goLive: GoLive;
}

/** The client's signature of a version, as the Acceptance gives it; null without it (or without the module). */
async function signedOf(ctx: OperationContext, projectId: string, version: string) {
  const read = await ctx
    .call<{ signed: VersionGoLive["signed"] }>("acceptance.signed", { projectId, version })
    .catch(() => ({ signed: null }));
  return read.signed;
}

/** The facts of a version's go-live, and its six steps. */
export async function goLiveFor(
  ctx: OperationContext,
  projectId: string,
  settings: DeliverySettings,
  version: VersionFact,
): Promise<VersionGoLive> {
  const repository = settings.repository;
  const target = goLiveEnvironment(settings.environments);
  const [signed, pulls, deployments] = await Promise.all([
    signedOf(ctx, projectId, version.number),
    repository
      ? ctx.db.select(deliveryPullRequests, {
          where: { projectId, repository, release: version.number },
          orderBy: [{ column: "createdAt", direction: "desc" }],
        })
      : Promise.resolve([]),
    target
      ? ctx.db.select(deliveryDeployments, {
          where: { projectId, environmentId: target.id, version: version.number },
          orderBy: [{ column: "startedAt", direction: "desc" }],
          limit: 1,
        })
      : Promise.resolve([]),
  ]);
  // The merged release pull request wins over one closed or opened again.
  const pull =
    pulls.find((row) => row.state === "merged") ??
    pulls.find((row) => row.state === "open") ??
    null;
  const deployment = deployments[0] ?? null;
  const goLive = goLiveOf({
    versionState: version.state,
    signedAt: signed?.at ?? null,
    releasePull: pull
      ? {
          state: pull.state as "open" | "closed" | "merged",
          checkConclusion: pull.checkConclusion ?? null,
          mergedBy: pull.mergedBy ?? null,
          mergedAt: pull.mergedAt?.toISOString() ?? null,
        }
      : null,
    deployment: deployment
      ? {
          state: deployment.state as "queued" | "running" | "succeeded" | "failed",
          startedAt: deployment.startedAt.toISOString(),
          finishedAt: deployment.finishedAt?.toISOString() ?? null,
          health: (deployment.health ?? null) as "checking" | "answers" | "silent" | null,
          healthAt: deployment.healthAt?.toISOString() ?? null,
          hasAddress: Boolean(deployment.healthAddress),
        }
      : null,
  });
  return { version, signed, pull, deployment, goLive };
}
