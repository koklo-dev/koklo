import { projects, routingStoreOf } from "@koklo/db";
import {
  functionalRuns,
  isRunning,
  lockSpec,
  type ProposalJob,
  proposeSpec,
  type RunStatus,
} from "@koklo/functional";
import {
  type AnyOperation,
  Conflict,
  defineOperation,
  Invalid,
  type OperationContext,
} from "@koklo/kit";
import { assertWithinBudget, guardAgainstPastedKey, type MonthlyBudget } from "@koklo/llm";
import { eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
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

const noRun = () => new Invalid({ key: "functional.error.noRun", message: "No run to carry on" });

/**
 * `functional.propose` (KO-405): checks what a run needs, records it, and queues it for the worker once the call has
 * committed. The door has checked `functional.write` on the project.
 */
function proposeFunctional(api: ApiDeps, budget: MonthlyBudget) {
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
      const runs = await ctx.db.select(functionalRuns, {
        where: { projectId },
        orderBy: [{ column: "createdAt", direction: "desc" }],
      });
      const latest = runs[0];
      if (latest && isRunning(latest.status as RunStatus)) {
        throw new Conflict({ key: "functional.error.running", message: "A run is already on" });
      }
      const named = runId === undefined ? undefined : runs.find((run) => run.id === runId);
      if (runId !== undefined && !named) throw noRun();
      await requireAi(api, ctx.organizationId);
      await assertWithinBudget(budget, ctx.organizationId);
      const [project] = await executorOf(ctx)
        .select({ contentLocale: projects.contentLocale, spaceId: projects.spaceId })
        .from(projects)
        .where(eq(projects.id, projectId));
      if (!project) throw noRun();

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
      afterCommit(ctx, () =>
        queue.send({ runId: id, organizationId: ctx.organizationId, spaceId: project.spaceId }),
      );
      return { runId: id, status: "queued" as const };
    },
    log: () => ({ key: "functional.log.proposalStarted", params: {} }),
  });
}

/** The operations of `modules/functional` the API implements, served when the module is on. */
export const functionalOperations = (api: ApiDeps, budget: MonthlyBudget): AnyOperation[] => [
  proposeFunctional(api, budget),
];
