import { createKitDatabase, projects, routingStoreOf } from "@koklo/db";
import {
  functionalRuns,
  isRunning,
  lockSpec,
  type ProposalJob,
  proposeSpec,
  type RunStatus,
  seenAs,
} from "@koklo/functional";
import {
  type AnyOperation,
  Conflict,
  defineOperation,
  Invalid,
  type OperationContext,
  RateLimited,
} from "@koklo/kit";
import { assertWithinBudget, guardAgainstPastedKey, type MonthlyBudget } from "@koklo/llm";
import { eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import type { Limits } from "../limits/config.ts";
import type { RateLimitStore } from "../limits/rate-limit-store.ts";
import { afterCommit, executorOf } from "./context.ts";

/** How `functional.propose` hands a run to the worker: pg-boss in the API, a list in tests. */
export interface ProposalQueue {
  send(job: ProposalJob): Promise<void>;
}

/** The published version of the idea, which Koklo reads; refuses a project without one. */
async function publishedVersion(ctx: OperationContext): Promise<number> {
  const numbers = (await ctx.spec.list("idea-version")).map(
    (item) => (item.data as { number: number }).number,
  );
  if (numbers.length === 0) {
    throw new Invalid({ key: "functional.error.noIdea", message: "The idea is not published" });
  }
  return Math.max(...numbers);
}

/** A run needs a usable key: said before anything is queued, so the screen offers to add one. */
async function requireAi(api: ApiDeps, organizationId: string): Promise<void> {
  if (api.llm) return;
  const routing = await routingStoreOf(api.db).load(organizationId);
  if (!api.cipher || routing.availableProviders.length === 0) {
    throw new Invalid({
      key: "kit.error.agentUnavailable",
      message: "No AI key is usable for this organization.",
    });
  }
}

/** A key pasted in the guidance or in an answer goes to no model and is kept nowhere (ADR 0012). */
function refuseKeys(texts: readonly string[]): void {
  for (const text of texts) {
    const guard = guardAgainstPastedKey(text);
    if (guard.refused)
      throw new Invalid({ key: guard.messageKey, message: "An AI key was pasted" });
  }
}

/** Koklo writes into the current version: not one the Functional spec is frozen for or set aside from (KO-407). */
async function refuseSettled(ctx: OperationContext): Promise<void> {
  const current = (await ctx.spec.versions()).find((version) => version.current);
  const state = current?.deliverables?.functional;
  if (!current || !state) return;
  const params = { version: current.number };
  if (state === "frozen") throw new Invalid({ key: "functional.error.frozen", params });
  throw new Invalid({ key: "functional.error.dismissed", params });
}

const noRun = () => new Invalid({ key: "functional.error.noRun", message: "No run to carry on" });

/** At most so many runs going on in the organization, and so many launches an hour in the project. */
async function limitRuns(
  ctx: OperationContext,
  spaceId: string,
  store: RateLimitStore,
  limits: Limits,
): Promise<void> {
  const max = limits.functionalRunsActive;
  if (max > 0) {
    // Launches of the whole organization one at a time, so that two cannot both take the last place.
    await lockSpec(ctx, ctx.organizationId);
    const organization = createKitDatabase(executorOf(ctx), {
      organizationId: ctx.organizationId,
      spaceId,
      spaces: "organization",
    });
    const going = await Promise.all(
      (["queued", "writing"] as const).map((status) =>
        organization.select(functionalRuns, { where: { status } }),
      ),
    );
    if (going.flat().filter((run) => isRunning(seenAs(run).status)).length >= max) {
      throw new RateLimited({
        key: "functional.error.tooManyRuns",
        retryAfterSeconds: 60,
        message: "Too many proposal runs at once for the organization",
      });
    }
  }
  const hit = await store.hit(`functional-runs:${ctx.projectId}`, limits.functionalRuns);
  if (!hit.allowed) {
    throw new RateLimited({
      retryAfterSeconds: hit.retryAfterSeconds,
      message: "Too many proposal runs this hour for the project",
    });
  }
}

/**
 * `functional.propose` (KO-405): checks what a run needs, records it, and queues it for the worker once the call has
 * committed. The door has checked `functional.write` on the project.
 */
function proposeFunctional(
  api: ApiDeps,
  budget: MonthlyBudget,
  rateLimits: RateLimitStore,
  limits: Limits,
) {
  return defineOperation({
    ...proposeSpec,
    async run({ input, ctx }) {
      const queue = api.proposalQueue;
      if (!queue) throw new Error("No queue for proposal runs.");
      if (ctx.actor.kind === "system") throw new Invalid({ key: "kit.error.personOnly" });
      const userId = ctx.actor.userId;
      const { projectId, mode, instruction, runId, answers } = input;
      refuseKeys([instruction, ...(answers ?? [])]);
      // One run per project: two launches at once are serialized here, and the second is refused.
      await lockSpec(ctx, projectId);
      await refuseSettled(ctx);
      const runs = await ctx.db.select(functionalRuns, {
        where: { projectId },
        orderBy: [{ column: "createdAt", direction: "desc" }],
      });
      let latest = runs[0];
      // A run that stopped making progress is failed for good, so a job coming back late writes nothing.
      if (latest && isRunning(latest.status as RunStatus)) {
        const seen = seenAs(latest);
        if (seen.status === "failed") {
          await ctx.db.update(functionalRuns, { id: latest.id }, { ...seen });
          latest = { ...latest, ...seen };
        }
      }
      if (latest && isRunning(latest.status as RunStatus)) {
        throw new Conflict({ key: "functional.error.running", message: "A run is already on" });
      }
      const named =
        runId === undefined
          ? undefined
          : runId === latest?.id
            ? latest
            : runs.find((run) => run.id === runId);
      if (runId !== undefined && !named) throw noRun();
      await requireAi(api, ctx.organizationId);
      await assertWithinBudget(budget, ctx.organizationId);
      const [project] = await executorOf(ctx)
        .select({ contentLocale: projects.contentLocale, spaceId: projects.spaceId })
        .from(projects)
        .where(eq(projects.id, projectId));
      if (!project) throw noRun();
      // What a run costs is bounded on top of the general limits: runs at once, then launches per hour.
      await limitRuns(ctx, project.spaceId, rateLimits, limits);

      let id: string;
      if (mode === "resume") {
        // The latest run only: an older one was overtaken.
        if (!named || named.id !== latest?.id) throw noRun();
        if (named.status !== "asking" && named.status !== "failed") throw noRun();
        id = named.id;
        await ctx.db.update(
          functionalRuns,
          { id },
          {
            status: "queued",
            errorKey: null,
            userId,
            locale: ctx.locale,
            ...(answers ? { answers } : {}),
            // Another person carries it on: Koklo answers them in their own panel.
            ...(named.userId === userId ? {} : { conversationId: null }),
          },
        );
      } else {
        const ideaVersion = await publishedVersion(ctx);
        // Questions nobody answered are given up by a new run.
        if (latest?.status === "asking") {
          await ctx.db.update(functionalRuns, { id: latest.id }, { status: "stopped" });
        }
        const previous = mode === "further" ? (named ?? latest) : undefined;
        const row = await ctx.db.insert(functionalRuns, {
          projectId,
          userId,
          mode,
          status: "queued",
          instruction,
          ideaVersion,
          locale: ctx.locale,
          contentLocale: project.contentLocale,
          leftOut: previous?.leftOut ?? null,
          conversationId: previous?.userId === userId ? (previous.conversationId ?? null) : null,
        });
        id = row.id;
      }
      const job = { runId: id, organizationId: ctx.organizationId, spaceId: project.spaceId };
      afterCommit(ctx, () =>
        queue.send(job).catch(async (error: unknown) => {
          // The run exists but no job will take it: failed, so that it can be tried again at once.
          await createKitDatabase(api.db, { ...job, spaces: "organization" }).update(
            functionalRuns,
            { id, status: "queued" },
            { status: "failed", errorKey: "functional.run.errorStalled" },
          );
          throw error;
        }),
      );
      return { runId: id, status: "queued" as const };
    },
    log: () => ({ key: "functional.log.proposalStarted", params: {} }),
  });
}

/** The operations of `modules/functional` the API implements, served when the module is on. */
export const functionalOperations = (
  api: ApiDeps,
  budget: MonthlyBudget,
  rateLimits: RateLimitStore,
  limits: Limits,
): AnyOperation[] => [proposeFunctional(api, budget, rateLimits, limits)];
