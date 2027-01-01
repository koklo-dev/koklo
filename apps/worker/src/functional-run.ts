import {
  type Access,
  coreAgentConversations,
  coreAgentMessages,
  createKitDatabase,
  type Database,
  type Executor,
  pgAiUsageMeter,
  pgCredentialLookup,
  projects,
  routingStoreOf,
} from "@koklo/db";
import type { AiEventSink, LlmProvider } from "@koklo/domain";
import { notifyPerson } from "@koklo/events";
import {
  functionalRuns,
  isRunning,
  type ProposalJob,
  type RunOutcome,
  type RunPorts,
  type RunStatus,
  runProposalRun,
} from "@koklo/functional";
import {
  Conflict,
  createTranslator,
  type KitSpecChange,
  kitMessages,
  SPEC_BUSY,
  specLockName,
  waitForLock,
} from "@koklo/kit";
import {
  AiCapReachedError,
  AiNotConfiguredError,
  type CredentialCipher,
  completerFor,
  type MonthlyBudget,
} from "@koklo/llm";
import {
  type CodecRegistry,
  readEntityKeys,
  readSpec,
  readSpecEvolutions,
  readSpecFile,
  readSpecSnapshot,
  readSpecVersions,
  writeSpec,
} from "@koklo/sync";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger.ts";
import { installedMessages } from "./modules.ts";

export interface FunctionalRunDeps {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  /** Asks for the project's git sync once a group is committed. */
  readonly requestSync: (projectId: string) => Promise<unknown>;
  /** The simulated AI (`KOKLO_LLM=fake`), injected by the development stack and the tests; absent: the person's key. */
  readonly llm?: LlmProvider | undefined;
  readonly cipher: CredentialCipher | null;
  readonly budget: MonthlyBudget;
  /** `can`, as the API's doors ask it: the asker's right to write is checked again when the job starts. */
  readonly access: Pick<Access, "can">;
  /** Test only: replaces the provider adapters of the router. */
  readonly providerFor?: Parameters<typeof completerFor>[0]["providerFor"];
}

/** The monthly AI budget of the instance (`KOKLO_AI_MONTHLY_BUDGET_USD`, KO-026), as the API reads it. */
export function budgetFromEnv(db: Database, env: NodeJS.ProcessEnv): MonthlyBudget {
  const raw = env.KOKLO_AI_MONTHLY_BUDGET_USD?.trim();
  const usd = raw ? Number(raw) : undefined;
  if (usd !== undefined && (!Number.isFinite(usd) || usd < 0)) {
    throw new Error("Invalid configuration (KOKLO_AI_MONTHLY_BUDGET_USD: an amount in US dollars)");
  }
  return {
    meter: pgAiUsageMeter(db),
    capMicroUsd: usd === undefined ? undefined : Math.round(usd * 1_000_000),
  };
}

const events: AiEventSink = {
  emit: (event) => {
    logger.info({ event: event.type, organizationId: event.organizationId }, "ai engine event");
  },
};

const translator = createTranslator([kitMessages, ...installedMessages]);

function errorKeyOf(deps: FunctionalRunDeps, error: unknown): string {
  if (error instanceof AiCapReachedError) return "functional.run.errorCap";
  if (error instanceof AiNotConfiguredError) {
    // Without KOKLO_ENCRYPTION_KEY no stored key can be read: adding one would not help.
    return !deps.llm && deps.cipher === null
      ? "functional.run.errorConfiguration"
      : "functional.run.errorNoKey";
  }
  // Someone else was saving the spec: nothing is wrong with the provider.
  if (error instanceof Conflict) return "functional.run.errorBusy";
  return "functional.run.errorProvider";
}

/** The module's own tables, in the organization the job names. */
const kitDbOf = (db: Executor, job: ProposalJob) =>
  createKitDatabase(db, {
    organizationId: job.organizationId,
    spaceId: job.spaceId,
    spaces: "organization",
  });

function portsOf(
  deps: FunctionalRunDeps,
  job: ProposalJob,
  projectId: string,
  userId: string,
  signal: AbortSignal | undefined,
): RunPorts {
  const complete = completerFor(
    {
      llm: deps.llm,
      budget: deps.budget,
      routing: routingStoreOf(deps.db),
      credentials: pgCredentialLookup(deps.db),
      cipher: deps.cipher,
      events,
      providerFor: deps.providerFor,
    },
    { organizationId: job.organizationId, userId },
    "spec_deliverables",
  );
  const actor = { kind: "person", userId } as const;
  return {
    projectId,
    runId: job.runId,
    transaction: (work) =>
      deps.db.transaction((tx) => {
        const db = kitDbOf(tx, job);
        return work({
          db,
          spec: {
            list: (kind) => readSpec(tx, projectId, kind),
            keys: (kind) => readEntityKeys(tx, projectId, kind),
            versions: () => readSpecVersions(tx, projectId),
            evolutions: (kind) => readSpecEvolutions(tx, projectId, kind),
            snapshot: (kind, version) => readSpecSnapshot(tx, projectId, kind, version),
            file: (kind, key) => readSpecFile(tx, deps.codecs, projectId, kind, key),
            lock: (busy = SPEC_BUSY) => waitForLock(db, specLockName(projectId), busy),
            // The sync is asked for after the commit, by `written`.
            write: (change: KitSpecChange) =>
              writeSpec(
                tx,
                { codecs: deps.codecs, requestSync: async () => undefined },
                { actor },
                projectId,
                change,
              ),
          },
        });
      }),
    ask: async (call) => {
      const response = await complete({ usage: "spec_deliverables", ...call });
      return response.output;
    },
    written: async () => {
      await deps.requestSync(projectId);
    },
    errorKeyOf: (error) => errorKeyOf(deps, error),
    signal,
  };
}

const ASKED: Readonly<Record<string, string>> = {
  essential: "functional.chat.askEssential",
  questions: "functional.chat.askQuestions",
  complete: "functional.chat.askComplete",
  further: "functional.chat.askFurther",
};

/** What Koklo says in the person's panel: what it wrote, or what it asks. */
function replyOf(
  outcome: Extract<RunOutcome, { kind: "done" | "asking" }>,
  runId: string,
  locale: string,
) {
  const say = translator.forLocale(locale);
  if (outcome.kind === "asking") {
    const text = say("functional.chat.questions");
    return {
      content: [text, ...outcome.questions].join("\n"),
      parts: [
        { type: "text", text },
        { type: "data-functional-questions", data: { runId, questions: outcome.questions } },
      ],
    };
  }
  if (outcome.features === 0) {
    const text = say("functional.chat.nothing");
    return { content: text, parts: [{ type: "text", text }] };
  }
  const done = say("functional.chat.done", {
    groups: outcome.groups,
    features: outcome.features,
    criteria: outcome.criteria,
  });
  const leftOut = outcome.leftOut.slice(0, 5);
  const text =
    leftOut.length === 0
      ? done
      : `${done} ${say("functional.chat.leftOut", {
          list: new Intl.ListFormat(locale, { type: "conjunction" }).format(leftOut),
        })}`;
  return {
    content: text,
    parts:
      leftOut.length === 0
        ? [{ type: "text", text }]
        : [
            { type: "text", text },
            { type: "data-functional-next", data: { runId } },
          ],
  };
}

/**
 * Tells the person who asked (KO-405): Koklo's message in their own conversation and a notification, so closing the
 * window loses nothing. A run they stopped says nothing.
 */
async function report(deps: FunctionalRunDeps, job: ProposalJob, outcome: RunOutcome) {
  if (outcome.kind === "stopped") return;
  await deps.db.transaction(async (tx) => {
    const kitDb = kitDbOf(tx, job);
    const run = await kitDb.get(functionalRuns, job.runId);
    if (!run?.userId) return;
    const scope = {
      organizationId: job.organizationId,
      spaceId: job.spaceId,
      projectId: run.projectId,
      userId: run.userId,
    };
    if (outcome.kind !== "failed") {
      const [own] = run.conversationId
        ? await tx
            .select({ id: coreAgentConversations.id })
            .from(coreAgentConversations)
            .where(
              and(
                eq(coreAgentConversations.id, run.conversationId),
                eq(coreAgentConversations.userId, run.userId),
              ),
            )
        : [];
      const asked = translator.forLocale(run.locale)(
        ASKED[run.mode] ?? "functional.chat.askEssential",
      );
      let conversationId = own?.id;
      if (conversationId === undefined) {
        const [created] = await tx
          .insert(coreAgentConversations)
          .values({ ...scope, title: asked })
          .returning({ id: coreAgentConversations.id });
        conversationId = (created as { id: string }).id;
      }
      // One by one, so their `seq` follows the order: the person's request, then Koklo's answer.
      // A run that carries on after its questions does not repeat the request.
      if (!own || outcome.kind === "asking") {
        await tx.insert(coreAgentMessages).values({
          organizationId: job.organizationId,
          conversationId,
          role: "user",
          content: asked,
        });
      }
      await tx.insert(coreAgentMessages).values({
        organizationId: job.organizationId,
        conversationId,
        role: "assistant",
        ...replyOf(outcome, job.runId, run.locale),
      });
      await tx
        .update(coreAgentConversations)
        .set({ updatedAt: new Date() })
        .where(eq(coreAgentConversations.id, conversationId));
      await kitDb.update(functionalRuns, { id: job.runId }, { conversationId });
    }
    const kind =
      outcome.kind === "done" ? "ready" : outcome.kind === "asking" ? "questions" : "failed";
    await notifyPerson(tx, {
      ...scope,
      app: "functional",
      path: "/",
      message: { key: `functional.notification.${kind}`, params: {} },
      ...(outcome.kind === "done"
        ? {
            detail: {
              key: "functional.notification.readyDetail",
              params: { features: outcome.features },
            },
          }
        : outcome.kind === "failed"
          ? { detail: { key: "functional.notification.failedDetail", params: {} } }
          : {}),
    });
  });
}

/** One job of the proposal queue: the run, group by group, then what the person is told. */
export async function runFunctionalJob(
  deps: FunctionalRunDeps,
  job: ProposalJob,
  signal?: AbortSignal,
): Promise<RunOutcome> {
  const run = await kitDbOf(deps.db, job).get(functionalRuns, job.runId);
  if (!run?.userId) return { kind: "stopped" };
  const [project] = await deps.db
    .select({ spaceId: projects.spaceId })
    .from(projects)
    .where(and(eq(projects.id, run.projectId), eq(projects.organizationId, job.organizationId)));
  if (!project) return { kind: "stopped" };
  const scoped = { ...job, spaceId: project.spaceId };
  // The run writes in their name: they must still be allowed to, not only be in the organization.
  const allowed = await deps.access.can(
    { kind: "person", userId: run.userId },
    "functional.write",
    { type: "project", id: run.projectId },
  );
  if (!allowed) {
    if (!isRunning(run.status as RunStatus)) return { kind: "stopped" };
    const errorKey = "functional.run.errorNoAccess";
    await kitDbOf(deps.db, scoped).update(
      functionalRuns,
      { id: job.runId },
      { status: "failed", errorKey },
    );
    // Nobody is notified: the person has no access to what it would open.
    return { kind: "failed", errorKey, cause: new Error("The asker may no longer write") };
  }
  const outcome = await runProposalRun(portsOf(deps, scoped, run.projectId, run.userId, signal));
  if (outcome.kind === "failed") {
    // For the operator: the error may quote a provider, never the idea.
    logger.warn(
      {
        runId: job.runId,
        errorKey: outcome.errorKey,
        error: outcome.cause instanceof Error ? outcome.cause.message : String(outcome.cause),
      },
      "functional proposal failed",
    );
  }
  await report(deps, scoped, outcome);
  return outcome;
}
