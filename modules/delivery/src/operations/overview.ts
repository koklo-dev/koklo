import { defineOperation, z } from "@koklo/kit";
import { deliveryDeployments } from "../db/tables.ts";
import { goLiveEnvironment } from "../domain/environments.ts";
import { GO_LIVE_STATES } from "../domain/go-live.ts";
import { goLiveFor } from "./facts.ts";
import { refreshSettings } from "./settings.ts";
import {
  compareNumbers,
  followedVersion,
  listedVersions,
  VersionNumber,
  versionsListOf,
} from "./shared.ts";

const Current = z
  .object({
    version: z.string().nullable(),
    commit: z.string(),
    ref: z.string(),
    refKind: z.enum(["branch", "tag"]),
    at: z.string(),
  })
  .nullable();

export const Environment = z.object({
  id: z.string(),
  name: z.string(),
  named: z.enum(["team", "koklo"]),
  address: z.string().nullable(),
  trigger: z.enum(["branch", "tag", "none"]),
  branch: z.string().nullable(),
  goLive: z.boolean(),
  /** What is online there now: the last deployment that succeeded. */
  current: Current,
});

export const OverviewOut = z.object({
  /** The first name of the project's client who validates ("Marie"); null when it has none. */
  client: z.string().nullable(),
  repository: z.string().nullable(),
  source: z.enum(["technical", "default"]),
  environments: z.array(Environment),
  /** "Vers la production": the last delivered version and every signed one not delivered yet. */
  versions: z.array(z.object({ number: z.string(), state: z.enum(GO_LIVE_STATES) })),
  followed: z
    .object({
      number: z.string(),
      state: z.enum(GO_LIVE_STATES),
      signedAt: z.string().nullable(),
      liveAt: z.string().nullable(),
    })
    .nullable(),
  /** The next version after the one followed, and where it is (the banner once it is live). */
  next: z.object({ number: z.string(), state: z.string() }).nullable(),
});
export type OverviewRead = z.output<typeof OverviewOut>;

/**
 * Delivery's overview (KO-1101, boards FinLivraison*): the environments of the Technical deliverable (else Test and
 * Production) with what is online on each, the signed versions on their way to production and where each one is, and
 * the version the app follows. Koklo reads GitHub; it never deploys.
 */
export const readOverview = defineOperation({
  id: "delivery.overview",
  summary:
    "Delivery's overview (KO-1101): the repository Koklo follows, the environments of the Technical deliverable in its order (else Koklo's Test and Production), each with its address, how GitHub reaches it (the pushes on a branch, the tags vX.Y.Z, or not followed), whether versions go live there, and what is online there now (version, commit, when); the signed versions on their way to production (waiting for the client's signature, ready to merge, running, failed, live) and the one followed (`version`, such as 0.1.0, else the lowest not delivered yet). Koklo reads GitHub, never deploys nor merges. The agency's.",
  permission: "delivery.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber.optional() }),
  output: OverviewOut,
  async run({ input, ctx }) {
    const { versions, client } = await versionsListOf(ctx, input.projectId);
    const followed = followedVersion(versions, input.version);
    const settings = await refreshSettings(ctx, input.projectId, followed?.number ?? null);
    const target = goLiveEnvironment(settings.environments);
    const listed = listedVersions(versions);
    const goLives = await Promise.all(
      listed.map((version) => goLiveFor(ctx, input.projectId, settings, version)),
    );
    const succeeded = await ctx.db.select(deliveryDeployments, {
      where: { projectId: input.projectId, state: "succeeded" },
      orderBy: [{ column: "startedAt", direction: "desc" }],
      limit: 100,
    });
    const environments = settings.environments.map((environment) => {
      const last = succeeded.find((row) => row.environmentId === environment.id);
      return {
        id: environment.id,
        name: environment.name,
        named: environment.named,
        address: environment.address,
        trigger: environment.trigger.kind,
        branch: environment.trigger.kind === "branch" ? environment.trigger.branch : null,
        goLive: environment.id === target?.id,
        current: last
          ? {
              version: last.version ?? null,
              commit: last.commit.slice(0, 7),
              ref: last.ref,
              refKind: last.refKind as "branch" | "tag",
              at: (last.finishedAt ?? last.startedAt).toISOString(),
            }
          : null,
      };
    });
    const current = followed
      ? goLives.find((item) => item.version.number === followed.number)
      : undefined;
    const next = followed
      ? versions
          .filter((version) => compareNumbers(version.number, followed.number) > 0)
          .sort((a, b) => compareNumbers(a.number, b.number))[0]
      : undefined;
    return {
      client,
      repository: settings.repository,
      source: settings.source,
      environments,
      versions: goLives.map((item) => ({ number: item.version.number, state: item.goLive.state })),
      followed: current
        ? {
            number: current.version.number,
            state: current.goLive.state,
            signedAt: current.signed?.at ?? null,
            liveAt: current.goLive.liveAt,
          }
        : null,
      next: next ? { number: next.number, state: next.state } : null,
    };
  },
});
