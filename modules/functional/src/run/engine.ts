import type { Unvalidated } from "@koklo/domain";
import { Conflict, type KitDatabase, type KitSpec } from "@koklo/kit";
import {
  type AgentCall,
  type CallContext,
  featuresCall,
  groupsCall,
  parseFeatures,
  parseGroups,
  parseQuestions,
  questionsCall,
} from "../agent/calls.ts";
import { functionalRuns } from "../db/tables.ts";
import { isRunning, limitsOf, type RunGroup, type RunMode, type RunStatus } from "../domain/run.ts";
import { FEATURE_KIND, GROUP_KIND, nextFeatureId, numbered } from "../domain/spec.ts";
import {
  folderFor,
  lockSpec,
  type StoredFeature,
  type StoredGroup,
  storedFeatures,
  storedGroups,
} from "../operations/shared.ts";

/** The published idea version, as `core/sync`'s codec stores it. */
const IDEA_VERSION_KIND = "idea-version";
/** The idea pages a feature may say it comes from; the need when it names another. */
const IDEA_PAGES = ["besoin", "pour-qui", "objectifs", "perimetre", "concurrence"];

/** What a run reads and writes through, for one transaction. */
export interface RunContext {
  readonly db: KitDatabase;
  readonly spec: KitSpec;
}

export interface RunPorts {
  readonly projectId: string;
  readonly runId: string;
  /** One transaction whose context writes the spec as the person who asked. */
  transaction<T>(work: (ctx: RunContext) => Promise<T>): Promise<T>;
  /** One model call, within the organization's key and monthly budget. */
  ask(call: AgentCall): Promise<Unvalidated<unknown>>;
  /** A group was committed: the repository can be synced. */
  written(): Promise<void>;
  /** The message key of what stopped a call, for the person to read. */
  errorKeyOf(error: unknown): string;
  /** Aborted when the job is given up (expired, worker stopping): no further model call is made. */
  readonly signal?: AbortSignal | undefined;
}

export type RunOutcome =
  | {
      readonly kind: "done";
      readonly groups: number;
      readonly features: number;
      readonly criteria: number;
      readonly leftOut: readonly string[];
    }
  | { readonly kind: "asking"; readonly questions: readonly string[] }
  /** Stopped by the person, or nothing left to do: nobody is told. */
  | { readonly kind: "stopped" }
  | { readonly kind: "failed"; readonly errorKey: string; readonly cause: unknown };

/** A title as compared: without accents, case or extra spaces. */
const normalized = (title: string): string =>
  title.normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
const same = (a: string, b: string): boolean => normalized(a) === normalized(b);
/** A feature number taken by someone else in the meantime: the next one is tried, as `createFeature` does. */
const NUMBER_TRIES = 5;

/** The run while it still runs, under the spec's lock so a stop cannot slip between the check and a write. */
async function running(ctx: RunContext, ports: RunPorts) {
  await lockSpec(ctx, ports.projectId);
  const run = await ctx.db.get(functionalRuns, ports.runId);
  return run && isRunning(run.status as RunStatus) ? run : null;
}

async function ideaOf(ctx: RunContext, version: number) {
  const item = (await ctx.spec.list(IDEA_VERSION_KIND)).find(
    (entry) => (entry.data as { number?: number }).number === version,
  );
  const pages = (item?.data as { pages?: { id: string; contentMd: string }[] } | undefined)?.pages;
  return (pages ?? [])
    .map((page) => ({ page: page.id, text: page.contentMd }))
    .sort((a, b) => IDEA_PAGES.indexOf(a.page) - IDEA_PAGES.indexOf(b.page));
}

/** What the calls are made from: the run, the idea and what the spec already holds. */
async function contextOf(ctx: RunContext, run: RunRow, runId: string): Promise<CallContext> {
  const further = run.mode === "further";
  const [idea, groups, features] = await Promise.all([
    ideaOf(ctx, run.ideaVersion),
    further ? storedGroups(ctx) : Promise.resolve([] as StoredGroup[]),
    further ? storedFeatures(ctx) : Promise.resolve([] as StoredFeature[]),
  ]);
  const questions = run.questions ?? [];
  return {
    mode: run.mode as RunMode,
    contentLocale: run.contentLocale,
    idea,
    instruction: run.instruction,
    answers: questions.map((question, index) => ({
      question,
      answer: run.answers?.[index] ?? "",
    })),
    existing: groups.map(
      (group) =>
        `${group.title}: ${features
          .filter((feature) => feature.group === group.id)
          .map((feature) => feature.title)
          .join("; ")}`,
    ),
    leftOutBefore: further ? (run.leftOut ?? []) : [],
    correlationId: runId,
  };
}

type RunRow = NonNullable<Awaited<ReturnType<typeof running>>>;

/** Writes one group and its features as proposals, and marks the group written. Under the spec's lock. */
async function writeGroup(
  ctx: RunContext,
  run: RunRow,
  index: number,
  answer: ReturnType<typeof parseFeatures>,
): Promise<void> {
  const listed = run.groups ?? [];
  const target = listed[index] as RunGroup;
  const limits = limitsOf(run.mode as RunMode);
  const [groups, features, versions] = await Promise.all([
    storedGroups(ctx),
    storedFeatures(ctx),
    ctx.spec.versions(),
  ]);
  const existing = groups.find((group) => same(group.title, target.title));
  const written = listed.reduce((sum, group) => sum + group.features, 0);
  // Anywhere in the project: "further" must not add under one group what another already holds.
  const fresh = answer.features.filter(
    (feature, at) =>
      !features.some((other) => same(other.title, feature.title)) &&
      answer.features.findIndex((other) => same(other.title, feature.title)) === at,
  );
  const kept = fresh.slice(0, Math.min(limits.perGroup, limits.features - written));
  const leftOut = [
    ...(run.leftOut ?? []).filter((title) => !kept.some((feature) => same(feature.title, title))),
    ...fresh.slice(kept.length).map((feature) => feature.title),
    ...answer.leftOut.map((item) => item.title),
  ];
  let groupId = existing?.id ?? null;
  if (kept.length > 0 && groupId === null) {
    groupId = await folderFor(ctx, target.title);
    await ctx.spec.write({
      op: "create",
      kind: GROUP_KIND,
      data: {
        id: groupId,
        title: target.title,
        description: target.description,
        position: groups.reduce((max, group) => Math.max(max, group.position), 0) + 1,
      },
    });
  }
  const used = [...(await ctx.spec.keys(FEATURE_KIND))];
  const addedIn = versions.find((item) => item.current)?.number;
  for (const feature of kept) {
    for (let tries = 1; ; tries += 1) {
      const id = nextFeatureId(used);
      used.push(id);
      try {
        await ctx.spec.write({
          op: "create",
          kind: FEATURE_KIND,
          data: {
            id,
            group: groupId as string,
            title: feature.title,
            summary: feature.summary,
            description: "",
            ...numbered(feature.criteria.map((text) => ({ text }))),
            ...(addedIn === undefined ? {} : { addedIn }),
            source: {
              page: IDEA_PAGES.includes(feature.page) ? feature.page : "besoin",
              version: run.ideaVersion,
            },
            proposedBy: "koklo",
            toReview: true,
            ...(feature.reason === "" ? {} : { proposedWhy: feature.reason }),
          },
        });
        break;
      } catch (error) {
        if (!(error instanceof Conflict) || tries >= NUMBER_TRIES) throw error;
      }
    }
  }
  await ctx.db.update(
    functionalRuns,
    { id: run.id },
    {
      groups: listed.map((group, at) =>
        at === index
          ? {
              ...group,
              groupId,
              features: kept.length,
              criteria: kept.reduce((sum, feature) => sum + feature.criteria.length, 0),
              written: true,
            }
          : group,
      ),
      leftOut: [...new Set(leftOut)],
    },
  );
}

/** Asks the two or three questions, unless there is nothing to ask. */
async function askQuestions(
  ports: RunPorts,
  context: CallContext,
): Promise<RunOutcome | undefined> {
  const questions = parseQuestions(await ports.ask(questionsCall(context)));
  if (questions.length === 0) return undefined;
  const asked = await ports.transaction(async (ctx) => {
    if (!(await running(ctx, ports))) return false;
    await ctx.db.update(functionalRuns, { id: ports.runId }, { status: "asking", questions });
    return true;
  });
  return asked ? { kind: "asking", questions } : { kind: "stopped" };
}

/** Step 1: the list of groups, stored so the screen shows them waiting. */
async function listGroups(ports: RunPorts, context: CallContext): Promise<boolean> {
  const answer = parseGroups(await ports.ask(groupsCall(context)));
  const limits = limitsOf(context.mode);
  const unique = answer.groups.filter(
    (group, at) => answer.groups.findIndex((other) => same(other.title, group.title)) === at,
  );
  return ports.transaction(async (ctx) => {
    const run = await running(ctx, ports);
    if (!run) return false;
    // Another copy of the job listed them first: its list stands.
    if (run.groups) return true;
    await ctx.db.update(
      functionalRuns,
      { id: run.id },
      {
        groups: unique.slice(0, limits.groups).map((group) => ({
          ...group,
          groupId: null,
          features: 0,
          criteria: 0,
          written: false,
        })),
        leftOut: [
          ...new Set([
            ...(run.leftOut ?? []),
            ...unique.slice(limits.groups).map((group) => group.title),
            ...answer.leftOut.map((item) => item.title),
          ]),
        ],
      },
    );
    return true;
  });
}

/** What this run wrote, for Koklo's message. */
function summaryOf(run: RunRow): RunOutcome {
  const written = (run.groups ?? []).filter((group) => group.features > 0);
  return {
    kind: "done",
    groups: written.length,
    features: written.reduce((sum, group) => sum + group.features, 0),
    criteria: written.reduce((sum, group) => sum + group.criteria, 0),
    leftOut: run.leftOut ?? [],
  };
}

async function proposal(ports: RunPorts): Promise<RunOutcome> {
  if (ports.signal?.aborted) return { kind: "stopped" };
  const start = await ports.transaction(async (ctx) => {
    const run = await running(ctx, ports);
    if (!run) return null;
    await ctx.db.update(functionalRuns, { id: run.id }, { status: "writing", errorKey: null });
    return { run, context: await contextOf(ctx, run, ports.runId) };
  });
  if (!start) return { kind: "stopped" };
  const { run, context } = start;
  if (run.mode === "questions" && !run.questions) {
    const asked = await askQuestions(ports, context);
    if (asked) return asked;
  }
  if (!run.groups) {
    // Stopped while Koklo was thinking of questions, or the job given up: the list is not asked for.
    const goOn = await ports.transaction(async (ctx) => Boolean(await running(ctx, ports)));
    if (!goOn || ports.signal?.aborted || !(await listGroups(ports, context))) {
      return { kind: "stopped" };
    }
  }
  for (let index = 0; ; index += 1) {
    const listed = await ports.transaction(async (ctx) => (await running(ctx, ports))?.groups);
    if (!listed) return { kind: "stopped" };
    const group = listed[index];
    if (!group) break;
    if (group.written) continue;
    // Given up: the run stays as it is, for the retry of the job or of the person.
    if (ports.signal?.aborted) return { kind: "stopped" };
    const answer = parseFeatures(await ports.ask(featuresCall(context, group, listed)));
    const wrote = await ports.transaction(async (ctx) => {
      // Stopped while Koklo was writing this group: it is not written.
      const current = await running(ctx, ports);
      if (!current) return false;
      // Another copy of the job wrote it while this one was asking.
      if (current.groups?.[index]?.written) return true;
      await writeGroup(ctx, current, index, answer);
      return true;
    });
    if (!wrote) return { kind: "stopped" };
    await ports.written();
  }
  return ports.transaction(async (ctx) => {
    const current = await running(ctx, ports);
    if (!current) return { kind: "stopped" } as const;
    const summary = summaryOf(current);
    await ctx.db.update(functionalRuns, { id: current.id }, { status: "done" });
    return summary;
  });
}

/**
 * One proposal run, group by group (KO-405): the list of groups, then each group's features and criteria, written as
 * soon as they are ready, as features to review. What is written stays whatever happens next: a stop, or a provider
 * that fails mid-way, after which the person can try again from the group that failed. Safe to run twice: a written
 * group is skipped.
 */
export async function runProposalRun(ports: RunPorts): Promise<RunOutcome> {
  try {
    return await proposal(ports);
  } catch (cause) {
    const errorKey = ports.errorKeyOf(cause);
    const failed = await ports.transaction(async (ctx) => {
      if (!(await running(ctx, ports))) return false;
      await ctx.db.update(functionalRuns, { id: ports.runId }, { status: "failed", errorKey });
      return true;
    });
    return failed ? { kind: "failed", errorKey, cause } : { kind: "stopped" };
  }
}
