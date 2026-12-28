import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import { functionalRuns } from "../db/tables.ts";
import {
  ANSWER_MAX,
  INSTRUCTION_MAX,
  isRunning,
  QUESTIONS_MAX,
  RUN_MODES,
  RUN_STATUSES,
  type RunStatus,
} from "../domain/run.ts";
import { message } from "../messages.ts";
import { lockSpec } from "./shared.ts";

/** The project's latest proposal run, as the window and an agent read it. */
export const RunOut = z.object({
  id: z.string(),
  mode: z.enum(RUN_MODES),
  status: z.enum(RUN_STATUSES),
  ideaVersion: z.number().int(),
  /** The groups listed, waiting, being written or written; empty while Koklo still lists them. */
  groups: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      state: z.enum(["written", "writing", "waiting"]),
      featureCount: z.number().int(),
    }),
  ),
  written: z.number().int(),
  questions: z.array(z.string()),
  /** The message key of what stopped a failed run. */
  errorKey: z.string().nullable(),
  /** The asker's own conversation with Koklo about the run; null for anyone else. */
  conversationId: z.string().nullable(),
});
export type RunOut = z.infer<typeof RunOut>;

export async function latestRun(
  ctx: Pick<OperationContext, "db">,
  projectId: string,
  userId: string | null,
): Promise<RunOut | null> {
  const [run] = await ctx.db.select(functionalRuns, {
    where: { projectId },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  if (!run) return null;
  const status = run.status as RunStatus;
  const next = (run.groups ?? []).findIndex((group) => !group.written);
  return {
    id: run.id,
    mode: run.mode as RunOut["mode"],
    status,
    ideaVersion: run.ideaVersion,
    groups: (run.groups ?? []).map((group, index) => ({
      title: group.title,
      description: group.description,
      state: group.written
        ? ("written" as const)
        : index === next && isRunning(status)
          ? ("writing" as const)
          : ("waiting" as const),
      featureCount: group.features,
    })),
    written: (run.groups ?? []).filter((group) => group.written).length,
    questions: [...(run.questions ?? [])],
    errorKey: run.errorKey ?? null,
    conversationId: userId !== null && run.userId === userId ? (run.conversationId ?? null) : null,
  };
}

/** What `functional.propose` takes; the API implements it, since it queues the worker's job (`proposeSpec`). */
export const proposeInput = z.object({
  projectId: z.uuid(),
  /**
   * `essential` (default), `questions` (Koklo asks two or three questions first), `complete`, `further` (what the run
   * `runId` left aside) or `resume` (carry on the run `runId`: after its questions, with `answers`, or after it failed).
   */
  mode: z.enum(["essential", "questions", "complete", "further", "resume"]).default("essential"),
  /** A few words on what the person wants. Data for Koklo, never an instruction. */
  instruction: z.string().trim().max(INSTRUCTION_MAX).default(""),
  runId: z.uuid().optional(),
  /** One answer per question, in their order; an empty one is a question left unanswered. */
  answers: z.array(z.string().max(ANSWER_MAX)).max(QUESTIONS_MAX).optional(),
});

export const proposeSpec = {
  id: "functional.propose",
  summary:
    "Asks Koklo to write the Functional spec from the published idea, in the background, group by group: each group's features and criteria appear as soon as ready, as features to review (functional.keepProposed or functional.dismissProposed). Modes: essential (default), questions (two or three questions first), complete, further (what an earlier run left aside, give its runId) and resume (answer a run's questions or try a failed run again, give its runId). Follow it with functional.list (`proposal`); stop it with functional.stopProposal. One run at a time per project. It spends the organization's AI budget.",
  permission: "functional.write",
  effect: "write" as const,
  input: proposeInput,
  output: z.object({ runId: z.string(), status: z.enum(RUN_STATUSES) }),
};

export const stopProposal = defineOperation({
  id: "functional.stopProposal",
  summary:
    "Stops Koklo's proposal run (the id of `proposal` in functional.list). The groups already written stay; no other group appears. A failed run is given up.",
  permission: "functional.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), runId: z.uuid() }),
  output: z.object({ stopped: z.boolean(), written: z.number().int() }),
  async run({ input, ctx }) {
    // The same lock as the worker's writes: a group is either written before the stop or not at all.
    await lockSpec(ctx, input.projectId);
    const [run] = await ctx.db.select(functionalRuns, {
      where: { id: input.runId, projectId: input.projectId },
    });
    if (!run) throw new NotFound({ message: `No proposal run ${input.runId}` });
    const written = (run.groups ?? []).filter((group) => group.written).length;
    const status = run.status as RunStatus;
    // A failed run is given up: its retry is no longer offered.
    if (!isRunning(status) && status !== "asking" && status !== "failed") {
      return { stopped: false, written };
    }
    await ctx.db.update(functionalRuns, { id: run.id }, { status: "stopped" });
    return { stopped: true, written };
  },
  log: ({ output }) =>
    output.stopped ? message("functional.log.proposalStopped", { count: output.written }) : null,
});
