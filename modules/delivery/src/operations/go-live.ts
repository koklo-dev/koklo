import { defineOperation, NotFound, z } from "@koklo/kit";
import { goLiveEnvironment } from "../domain/environments.ts";
import { GO_LIVE_STATES, STEP_IDS, STEP_STATES } from "../domain/go-live.ts";
import { goLiveFor } from "./facts.ts";
import { refreshSettings } from "./settings.ts";
import { listedVersions, VersionNumber, versionsListOf } from "./shared.ts";

export const Failure = z.object({
  job: z.string().nullable(),
  step: z.string().nullable(),
  lines: z.array(z.string()),
  reason: z.object({ key: z.string(), params: z.record(z.string(), z.string()).optional() }),
  unread: z.string().optional(),
});

export const GoLiveOut = z.object({
  client: z.string().nullable(),
  version: z.string(),
  versionState: z.string(),
  state: z.enum(GO_LIVE_STATES),
  environment: z
    .object({ name: z.string(), named: z.enum(["team", "koklo"]), address: z.string().nullable() })
    .nullable(),
  repository: z.string().nullable(),
  steps: z.array(z.object({ id: z.enum(STEP_IDS), state: z.enum(STEP_STATES) })),
  signed: z
    .object({
      at: z.string(),
      decision: z.enum(["accepted", "reserves"]),
      signer: z.string().nullable(),
    })
    .nullable(),
  pull: z
    .object({
      number: z.number().int(),
      title: z.string(),
      url: z.string(),
      base: z.string(),
      head: z.string(),
      state: z.enum(["open", "closed", "merged"]),
      check: z.string().nullable(),
      changedFiles: z.number().int().nullable(),
      mergedBy: z.string().nullable(),
      mergedAt: z.string().nullable(),
    })
    .nullable(),
  deployment: z
    .object({
      id: z.string(),
      state: z.enum(["queued", "running", "succeeded", "failed"]),
      ref: z.string(),
      workflow: z.string(),
      runUrl: z.string().nullable(),
      startedAt: z.string(),
      finishedAt: z.string().nullable(),
      health: z.enum(["checking", "answers", "silent"]).nullable(),
      healthAt: z.string().nullable(),
      failure: Failure.nullable(),
    })
    .nullable(),
  liveAt: z.string().nullable(),
});
export type GoLiveRead = z.output<typeof GoLiveOut>;

/**
 * The go-live of a signed version (KO-1104, boards FinLivraisonMiseEnLigne*): its six steps, the release pull request
 * and its check, the deployment its tag started, the site check and, when it failed, what Koklo read in the log.
 */
export const readGoLive = defineOperation({
  id: "delivery.goLive",
  summary:
    "The go-live of a signed version (KO-1104; `version`, such as 0.1.0) on the environment versions go live on (the last one reached by a tag): its six steps, each done, current, failed or waiting (the client's signature of the acceptance report; the koklo/version check on the release pull request; the merge, always by a person on GitHub, Koklo never merges; the deployment the tag vX.Y.Z starts; the site check; the switch the clients see), the release pull request (number, title, branches, check, files, who merged and when), the deployment (its run on GitHub, times, site check) and, when it failed, what Koklo read in its log (the failed job and step, the lines that say why, secrets masked). Refused for a version not signed. The agency's.",
  permission: "delivery.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: GoLiveOut,
  async run({ input, ctx }) {
    const { versions, client } = await versionsListOf(ctx, input.projectId);
    const version = listedVersions(versions).find((item) => item.number === input.version);
    const any = versions.find((item) => item.number === input.version);
    const known = version ?? (any?.state === "delivered" ? any : undefined);
    if (!known) {
      throw new NotFound({
        key: "delivery.error.notSigned",
        params: { version: input.version },
        message: `v${input.version} is not signed: it has no go-live.`,
      });
    }
    const settings = await refreshSettings(ctx, input.projectId, known.number);
    const target = goLiveEnvironment(settings.environments);
    const facts = await goLiveFor(ctx, input.projectId, settings, known);
    const { pull, deployment, signed } = facts;
    return {
      client,
      version: known.number,
      versionState: known.state,
      state: facts.goLive.state,
      environment: target
        ? { name: target.name, named: target.named, address: target.address }
        : null,
      repository: settings.repository,
      steps: [...facts.goLive.steps],
      signed: signed ? { at: signed.at, decision: signed.decision, signer: signed.signer } : null,
      pull: pull
        ? {
            number: pull.number,
            title: pull.title,
            url: pull.url,
            base: pull.baseBranch,
            head: pull.headBranch,
            state: pull.state as "open" | "closed" | "merged",
            check: pull.checkConclusion ?? null,
            changedFiles: pull.changedFiles ?? null,
            mergedBy: pull.mergedBy ?? null,
            mergedAt: pull.mergedAt?.toISOString() ?? null,
          }
        : null,
      deployment: deployment
        ? {
            id: deployment.id,
            state: deployment.state as "queued" | "running" | "succeeded" | "failed",
            ref: deployment.ref,
            workflow: deployment.workflow,
            runUrl: deployment.runUrl ?? null,
            startedAt: deployment.startedAt.toISOString(),
            finishedAt: deployment.finishedAt?.toISOString() ?? null,
            health: (deployment.health ?? null) as "checking" | "answers" | "silent" | null,
            healthAt: deployment.healthAt?.toISOString() ?? null,
            failure: deployment.failure
              ? { ...deployment.failure, lines: [...deployment.failure.lines] }
              : null,
          }
        : null,
      liveAt: facts.goLive.liveAt,
    };
  },
});
