import { defineOperation, z } from "@koklo/kit";
import { deliveryDeployments, deliveryPullRequests } from "../db/tables.ts";
import { goLiveEnvironment } from "../domain/environments.ts";
import { keptSettings } from "./settings.ts";

/** Past an hour since the release pull request was merged without the site live, her window says it takes longer. */
export const LATE_AFTER_MS = 60 * 60 * 1000;

export const CLIENT_SITE_STATES = ["none", "soon", "late", "live"] as const;

export const ClientSiteOut = z.object({
  /** `none` before she accepted a version, `soon` once she did, `late` an hour after the merge, `live` once it is. */
  state: z.enum(CLIENT_SITE_STATES),
  version: z.string().nullable(),
  address: z.string().nullable(),
  liveAt: z.string().nullable(),
  /** The next version, once this one is live: "La version 0.2.0 se prépare". */
  next: z.string().nullable(),
});
export type ClientSiteRead = z.output<typeof ClientSiteOut>;

/**
 * Her `Votre site` (KO-1107, boards FinMarieSite*): whether the version she accepted is about to go live, takes longer,
 * or is live, at which address and since when; never a date promised, never who deploys, never GitHub.
 */
export const readClientSite = defineOperation({
  id: "delivery.clientSite",
  summary:
    "The client's `Votre site` (KO-1107): the version she accepted and whether it is about to go live (`soon`), takes longer than expected (`late`, an hour after the team merged it), or is live (`live`, with its address and since when); `none` before she accepted one; and the next version once it is live. No date promised, no person, no GitHub. The client's only: the agency reads delivery.overview.",
  permission: "delivery.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: ClientSiteOut,
  async run({ input, ctx }) {
    // Her side reads no version of the agency's (ADR 0003): her campaign says which version she tries and whether she
    // signed it; the deployments say what is live.
    const [notes, window] = await Promise.all([
      ctx
        .call<{ version: string | null }>("acceptance.clientNotes", { projectId: input.projectId })
        .catch(() => ({ version: null })),
      ctx
        .call<{ campaign: { state: string } | null }>("acceptance.clientWindow", {
          projectId: input.projectId,
        })
        .catch(() => ({ campaign: null })),
    ]);
    // The deployments are the team's, in the project's space: read within the organization, like her trials.
    const db = ctx.db.unscoped();
    const settings = await keptSettings(ctx, input.projectId, db);
    const target = goLiveEnvironment(settings.environments);
    const address = target?.address ?? null;
    const runs = target
      ? await db.select(deliveryDeployments, {
          where: {
            organizationId: ctx.organizationId,
            projectId: input.projectId,
            environmentId: target.id,
          },
          orderBy: [{ column: "startedAt", direction: "desc" }],
          limit: 50,
        })
      : [];
    const isLive = (run: (typeof runs)[number]) =>
      run.state === "succeeded" &&
      (run.health === "answers" || (run.health === null && !run.healthAddress));
    const live = runs.find((run) => run.version && isLive(run));
    const tried = notes.version;
    const signed = window.campaign?.state === "signed";
    const triedLive = tried ? runs.some((run) => run.version === tried && isLive(run)) : false;
    if (tried && signed && !triedLive) {
      const last = runs.find((run) => run.version === tried);
      const [pull] = await db.select(deliveryPullRequests, {
        where: {
          organizationId: ctx.organizationId,
          projectId: input.projectId,
          release: tried,
          state: "merged",
        },
        limit: 1,
      });
      const mergedAt = pull?.mergedAt?.getTime() ?? last?.startedAt.getTime() ?? null;
      const late =
        last?.state === "failed" ||
        last?.health === "silent" ||
        (mergedAt !== null && Date.now() - mergedAt > LATE_AFTER_MS);
      return {
        state: late ? ("late" as const) : ("soon" as const),
        version: tried,
        address,
        liveAt: null,
        next: null,
      };
    }
    if (live?.version) {
      const liveAt = (live.healthAt ?? live.finishedAt ?? live.startedAt).toISOString();
      const next = tried && tried !== live.version && !triedLive ? tried : null;
      return { state: "live" as const, version: live.version, address, liveAt, next };
    }
    return { state: "none" as const, version: tried, address, liveAt: null, next: null };
  },
});
