import { joinTrusted, slugOf, type Trusted, trusted } from "@koklo/domain";
import { z } from "zod";
import type { KitSpecVersion, MessageRef, OperationContext } from "./context.ts";
import {
  DELIVERABLE_PROPOSAL_DEPTHS,
  type DeliverableLeftOut,
  type DeliverableProposalDepth,
  type DeliverableRunsTable,
  latestDeliverableRun,
} from "./deliverable-runs.ts";
import { Invalid, KitError } from "./errors.ts";
import { type AnyOperation, defineOperation } from "./operation.ts";
import { askKoklo, markDeliverableProposal } from "./proposal.ts";

/**
 * Koklo proposes a deliverable (KO-1305), the same way for Data, Technical and Architecture: `<module>.propose` asks Koklo
 * in its `prepare` (as `design.proposeSystem`, with a document's budget), keeps what fits the depth ("L'essentiel" by
 * default, "Complet" on request) and lists the rest as left out, passes every item through the engine's checks (its
 * `input` and its `check`) with one retry when some fail, and writes the items to review with Koklo's reason. A run
 * table (`defineDeliverableRuns`) says it is writing, so a second proposal and freezing wait. The module brings its
 * instructions, what Koklo reads and the JSON schema of its items.
 */

/** How Koklo writes one item kind. */
export interface DeliverableProposalKind {
  /**
   * The JSON schema of the item's own fields as Koklo writes them, for the provider's structured output: every key
   * `required`, no other key. The Kit adds the item's `id`, its `group` (grouped sections) and `why`.
   */
  readonly properties: Readonly<Record<string, unknown>>;
  readonly required: readonly string[];
  /** What Koklo wrote, turned into what the item's `input` reads (an empty reference left out). Pure. */
  read?(raw: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

export interface DeliverableProposalDefinition {
  readonly runs: DeliverableRunsTable;
  /**
   * What the module tells Koklo, in English (`Trusted`, in the module's `src/agent/`): what the deliverable holds and
   * how to choose it. The Kit adds the shape of the answer and the depth's limits.
   */
  readonly instructions: Trusted;
  /** What Koklo reads, as data (never an instruction): the module asks the other modules through `ctx.call`. */
  sources(ctx: OperationContext, projectId: string): Promise<readonly string[]>;
  /** The item kinds Koklo proposes, by kind (`data.table`); a list section whose kind is not here gets nothing. */
  readonly kinds: Readonly<Record<string, DeliverableProposalKind>>;
  /** The most items a section gets at each depth: "L'essentiel" 8 and "Complet" 40 unless said. */
  readonly limits?: Readonly<
    Record<string, { readonly essential?: number; readonly complete?: number }>
  >;
}

/** The section limits when a module says nothing: "L'essentiel" stays short. */
export const DELIVERABLE_PROPOSAL_LIMITS: Readonly<Record<DeliverableProposalDepth, number>> = {
  essential: 8,
  complete: 40,
};
/** Groups a section may get from one proposal. */
const MAX_GROUPS = 20;
/** Left-out entries kept on a run. */
const MAX_LEFT_OUT = 60;

/** The Kit's own reasons for leaving an item out, translated when read. */
export const DELIVERABLE_LEFT_OUT_REASONS = {
  overLimit: "kit.deliverable.proposal.leftOut.overLimit",
  exists: "kit.deliverable.proposal.leftOut.exists",
  checks: "kit.deliverable.proposal.leftOut.checks",
} as const;

/** What the engine gives the proposal: its sections and items, and its own reads, checks and writes. */
export interface DeliverableProposalEngine {
  readonly module: string;
  readonly deliverable: string;
  readonly write: string;
  readonly lists: readonly {
    readonly id: string;
    readonly item: string;
    readonly flat?: boolean | undefined;
    readonly title: string;
  }[];
  readonly items: ReadonlyMap<
    string,
    {
      readonly kind: string;
      readonly titleField?: string | undefined;
      readonly keyPattern?: RegExp | undefined;
      check?(
        data: Readonly<Record<string, unknown>>,
        context: { readonly key: string; keysOf(kind: string): Promise<readonly string[]> },
      ): void | Promise<void>;
    }
  >;
  groupsFile(ctx: OperationContext): Promise<{
    sections: Record<string, { id: string; title: string; description: string }[]>;
    version: number | null;
  }>;
  writeGroups(
    ctx: OperationContext,
    file: Awaited<ReturnType<DeliverableProposalEngine["groupsFile"]>>,
    section: string,
    groups: readonly { id: string; title: string; description: string }[],
  ): Promise<void>;
  checkedFields(kind: string, data: Record<string, unknown>): Promise<Record<string, unknown>>;
  refuseSettled(versions: readonly KitSpecVersion[], number: string | null): void;
  keyOf(kind: string, data: Readonly<Record<string, unknown>>, used: readonly string[]): string;
  logOf(key: string, params: Record<string, string | number>): MessageRef;
}

// ---------------------------------------------------------------------------------------------------------------------
// The answer.

const ITEM_KEY = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const GROUP_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Groups and items as Koklo (or the agent of a conversation) writes them. */
export const deliverableProposalAnswer = z.object({
  groups: z
    .array(
      z.object({
        section: z.string().max(40),
        id: z.string().max(80).optional(),
        title: z.string().max(200),
        description: z.string().max(500).default(""),
      }),
    )
    .max(200)
    .default([]),
  items: z
    .array(
      z.object({
        section: z.string().max(40),
        id: z.string().max(80).optional(),
        group: z.string().max(80).optional(),
        why: z.string().max(1000).default(""),
        data: z.record(z.string(), z.unknown()),
      }),
    )
    .max(200),
  leftOut: z
    .array(z.object({ title: z.string().max(200), reason: z.string().max(500) }))
    .max(MAX_LEFT_OUT)
    .default([]),
});
export type DeliverableProposalAnswer = z.output<typeof deliverableProposalAnswer>;

/**
 * The JSON schema handed to the provider: one object per list section Koklo writes (its groups, its items), then
 * `leftOut`. Strict, as the provider's structured output wants it.
 */
export function deliverableAnswerSchema(
  engine: Pick<DeliverableProposalEngine, "lists">,
  kinds: DeliverableProposalDefinition["kinds"],
): Readonly<Record<string, unknown>> {
  const sections: Record<string, unknown> = {};
  for (const section of engine.lists) {
    const kind = kinds[section.item];
    if (!kind) continue;
    const grouped = section.flat !== true;
    const item = {
      type: "object",
      additionalProperties: false,
      required: ["id", ...(grouped ? ["group"] : []), "why", ...kind.required],
      properties: {
        id: { type: "string" },
        ...(grouped ? { group: { type: "string" } } : {}),
        why: { type: "string" },
        ...kind.properties,
      },
    };
    sections[section.id] = {
      type: "object",
      additionalProperties: false,
      required: grouped ? ["groups", "items"] : ["items"],
      properties: {
        ...(grouped
          ? {
              groups: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "title", "description"],
                  properties: {
                    id: { type: "string" },
                    title: { type: "string" },
                    description: { type: "string" },
                  },
                },
              },
            }
          : {}),
        items: { type: "array", items: item },
      },
    };
  }
  return {
    type: "object",
    additionalProperties: false,
    required: ["sections", "leftOut"],
    properties: {
      sections: {
        type: "object",
        additionalProperties: false,
        required: Object.keys(sections),
        properties: sections,
      },
      leftOut: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "reason"],
          properties: { title: { type: "string" }, reason: { type: "string" } },
        },
      },
    },
  };
}

/** The model's object read loosely into the answer: what is out of shape is dropped, never the whole answer. */
export function readDeliverableAnswer(
  raw: Readonly<Record<string, unknown>>,
  engine: Pick<DeliverableProposalEngine, "lists">,
): DeliverableProposalAnswer {
  const sections = (raw.sections ?? {}) as Record<string, unknown>;
  const groups: DeliverableProposalAnswer["groups"] = [];
  const items: DeliverableProposalAnswer["items"] = [];
  for (const section of engine.lists) {
    const part = sections[section.id];
    if (typeof part !== "object" || part === null) continue;
    const { groups: rawGroups, items: rawItems } = part as { groups?: unknown; items?: unknown };
    for (const group of Array.isArray(rawGroups) ? rawGroups.slice(0, 200) : []) {
      if (typeof group !== "object" || group === null) continue;
      const { id, title, description } = group as Record<string, unknown>;
      if (text(title) === "") continue;
      groups.push({
        section: section.id,
        id: text(id),
        title: text(title).slice(0, 200),
        description: text(description).slice(0, 500),
      });
    }
    for (const item of Array.isArray(rawItems) ? rawItems.slice(0, 200) : []) {
      if (typeof item !== "object" || item === null) continue;
      const { id, group, why, ...data } = item as Record<string, unknown>;
      items.push({
        section: section.id,
        id: text(id).slice(0, 80),
        group: text(group).slice(0, 80),
        why: text(why).slice(0, 1000),
        data,
      });
    }
  }
  const leftOut = (Array.isArray(raw.leftOut) ? raw.leftOut : [])
    .flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return [];
      const { title, reason } = entry as Record<string, unknown>;
      return text(title) === ""
        ? []
        : [{ title: text(title).slice(0, 200), reason: text(reason).slice(0, 500) }];
    })
    .slice(0, MAX_LEFT_OUT);
  return { groups, items, leftOut };
}

/** An item kept for writing. */
export interface PlannedItem {
  readonly section: string;
  readonly kind: string;
  readonly key: string;
  readonly group: string | null;
  readonly title: string;
  readonly why: string;
  readonly data: Record<string, unknown>;
}

export interface DeliverableSelection {
  /** The groups to add, by section, in Koklo's order. */
  readonly groups: Readonly<Record<string, { id: string; title: string; description: string }[]>>;
  readonly items: readonly PlannedItem[];
  readonly leftOut: readonly DeliverableLeftOut[];
  /** What the engine's checks refused, in English, for Koklo's retry. */
  readonly issues: readonly string[];
}

/**
 * Applies the proportion rule and the engine's checks to an answer: the groups a section lacks, the items that fit the
 * depth's limit (the rest left out), each item checked field by field and against the others (a reference names a table
 * that exists or is proposed with it) until what is kept holds together. What is already in the deliverable stays and
 * is left out of the proposal.
 */
export async function selectDeliverableProposal(args: {
  readonly engine: DeliverableProposalEngine;
  readonly definition: Pick<DeliverableProposalDefinition, "kinds" | "limits">;
  readonly answer: DeliverableProposalAnswer;
  readonly depth: DeliverableProposalDepth;
  readonly existing: {
    readonly groups: Readonly<Record<string, readonly { id: string }[]>>;
    keysOf(kind: string): Promise<readonly string[]>;
    /** Every key ever used by a kind, deleted ones included: a new item never takes one. */
    usedKeys?(kind: string): Promise<readonly string[]>;
  };
}): Promise<DeliverableSelection> {
  const { engine, definition, answer, depth, existing } = args;
  const leftOut: DeliverableLeftOut[] = [...answer.leftOut];
  const groups: Record<string, { id: string; title: string; description: string }[]> = {};
  for (const group of answer.groups) {
    const section = engine.lists.find((item) => item.id === group.section);
    if (!section || section.flat) continue;
    const known = [
      ...(existing.groups[section.id] ?? []).map((item) => item.id),
      ...(groups[section.id] ?? []).map((item) => item.id),
    ];
    const given = group.id && GROUP_KEY.test(group.id) ? group.id : slugOf(group.title, "group");
    if (known.includes(given)) continue;
    const mine = groups[section.id] ?? [];
    groups[section.id] = mine;
    if (mine.length >= MAX_GROUPS) continue;
    mine.push({ id: given.slice(0, 80), title: group.title, description: group.description });
  }
  const groupIds = (section: string) => [
    ...(existing.groups[section] ?? []).map((item) => item.id),
    ...(groups[section] ?? []).map((item) => item.id),
  ];

  // Keys first: Koklo's id when it is one, else made from the title; what the deliverable holds already stays.
  const used = new Map<string, string[]>();
  const usedOf = async (kind: string) => {
    let keys = used.get(kind);
    if (!keys) {
      keys = [...(await (existing.usedKeys ?? existing.keysOf)(kind))];
      used.set(kind, keys);
    }
    return keys;
  };
  const counted = new Map<string, number>();
  let planned: PlannedItem[] = [];
  for (const item of answer.items) {
    const section = engine.lists.find((list) => list.id === item.section);
    const kind = section ? definition.kinds[section.item] : undefined;
    if (!section || !kind) continue;
    const definitionOf = engine.items.get(section.item);
    const data = kind.read ? kind.read(item.data) : { ...item.data };
    const title = text(data[definitionOf?.titleField ?? "title"]) || text(item.id) || section.item;
    const keys = await usedOf(section.item);
    const wanted =
      item.id && (definitionOf?.keyPattern ?? ITEM_KEY).test(item.id) ? item.id : undefined;
    if (wanted && (await existing.keysOf(section.item)).includes(wanted)) {
      leftOut.push({ title, reason: DELIVERABLE_LEFT_OUT_REASONS.exists });
      continue;
    }
    const limit = definition.limits?.[section.id]?.[depth] ?? DELIVERABLE_PROPOSAL_LIMITS[depth];
    const count = counted.get(section.id) ?? 0;
    if (count >= limit) {
      leftOut.push({ title, reason: DELIVERABLE_LEFT_OUT_REASONS.overLimit });
      continue;
    }
    counted.set(section.id, count + 1);
    const key = engine.keyOf(section.item, wanted ? { ...data, id: wanted } : data, keys);
    keys.push(key);
    const group =
      section.flat || !item.group || !groupIds(section.id).includes(item.group) ? null : item.group;
    planned.push({
      section: section.id,
      kind: section.item,
      key,
      group,
      title,
      why: item.why,
      data,
    });
  }

  // Then the checks, until what is kept holds together: an item refused may have been the one another cites.
  const issues: string[] = [];
  for (let round = 0; round < 5; round += 1) {
    const refused = new Set<PlannedItem>();
    const checked: PlannedItem[] = [];
    for (const item of planned) {
      const definitionOf = engine.items.get(item.kind);
      try {
        const fields = await engine.checkedFields(item.kind, item.data);
        await definitionOf?.check?.(fields, {
          key: item.key,
          keysOf: async (kind) => [
            ...(await existing.keysOf(kind)),
            ...planned
              .filter((other) => other.kind === kind && !refused.has(other))
              .map((other) => other.key),
          ],
        });
        checked.push({ ...item, data: fields });
      } catch (error) {
        if (!(error instanceof KitError)) throw error;
        refused.add(item);
        issues.push(`${item.section}.${item.key}: ${error.message}`);
        leftOut.push({ title: item.title, reason: DELIVERABLE_LEFT_OUT_REASONS.checks });
      }
    }
    planned = checked;
    if (refused.size === 0) break;
  }
  // A group nothing is proposed in is not written.
  for (const [section, list] of Object.entries(groups)) {
    groups[section] = list.filter((group) =>
      planned.some((item) => item.section === section && item.group === group.id),
    );
  }
  return { groups, items: planned, leftOut: leftOut.slice(0, MAX_LEFT_OUT), issues };
}

// ---------------------------------------------------------------------------------------------------------------------
// The operations.

/** The frame of every deliverable's proposal, before the module's instructions (ADR 0011: no interpolation). */
const FRAME = trusted`You propose the content of one deliverable of a software project: its groups and its items, which the team reviews one by one before anything is frozen.
Answer with one JSON object: "sections" holds, for each section, its "groups" (grouped sections only: "id" in lower case words joined by "-", "title", "description" in one line) and its "items"; "leftOut" lists what you deliberately left aside, each with "title" and "reason" (one short sentence).
Each item has "id" (lower case, digits and "_", such as "rendez_vous"), "group" (the id of one of the section's groups, or "" for none) and "why": why the project needs it, one sentence the team can check against the data (quote the feature or the screen it comes from).
Depth "L'essentiel": at most the limit the module gives per section, usually far fewer; list what goes beyond in "leftOut" rather than proposing it. Depth "Complet": everything the product reasonably needs, still without padding.
The deliverable may already hold items, listed in the data: keep them, propose only what is missing, never the same id again.
When a previous answer of yours is given with the checks it failed, answer again with the same content corrected so that every check passes.`;

const RunOut = z.object({
  id: z.string(),
  depth: z.enum(DELIVERABLE_PROPOSAL_DEPTHS),
  state: z.enum(["writing", "done", "failed"]),
  total: z.number().int().nullable(),
  written: z.number().int(),
  leftOut: z.array(z.object({ title: z.string(), reason: z.string() })),
  /** Why it failed, in the person's language; null otherwise. */
  error: z.string().nullable(),
  /** The message key of the failure (`kit.error.agentUnavailable`: no AI key, links to the Settings). */
  errorKey: z.string().nullable(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});

interface Prepared {
  readonly runId: string;
  readonly by: string;
  readonly target: string | null;
  readonly current: string | null;
  readonly selection: DeliverableSelection;
  readonly notices: readonly string[];
  fail(error: unknown): Promise<void>;
}

const errorKeyOf = (error: unknown): string =>
  error instanceof KitError
    ? error.messageKey
    : typeof (error as { messageKey?: unknown })?.messageKey === "string"
      ? (error as { messageKey: string }).messageKey
      : "kit.error.agentFailed";

/** Who proposes: Koklo when the model wrote it or Koklo's own door calls; else the person whose agent wrote it. */
function proposerOf(ctx: OperationContext, written: boolean): string {
  const { actor } = ctx;
  if (!written || actor.kind === "system") return "koklo";
  if (actor.kind === "agent" && actor.agentId === "koklo") return "koklo";
  return actor.userId;
}

const personOf = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "person" || ctx.actor.kind === "agent" ? ctx.actor.userId : null;

/**
 * `<module>.propose` and `<module>.proposal` for a deliverable that declares its `proposal`: the first asks Koklo and
 * writes the items to review, the second reads the latest run (the button's progress, what was left out).
 */
export function deliverableProposalOperations(
  engine: DeliverableProposalEngine,
  definition: DeliverableProposalDefinition,
): { readonly propose: AnyOperation; readonly proposal: AnyOperation } {
  const { module } = engine;
  const { runs } = definition;
  const schema = deliverableAnswerSchema(engine, definition.kinds);
  const reasonText = (ctx: OperationContext, reason: string) =>
    reason.startsWith("kit.deliverable.proposal.") ? ctx.t(reason) : reason;
  const runOut = (
    ctx: OperationContext,
    run: NonNullable<Awaited<ReturnType<typeof latestDeliverableRun>>>,
  ) => ({
    ...run,
    leftOut: run.leftOut.map((entry) => ({
      title: entry.title,
      reason: reasonText(ctx, entry.reason),
    })),
    error: run.error ? ctx.t(run.error) : null,
    errorKey: run.error,
  });
  const sectionsNamed = engine.lists
    .filter((section) => definition.kinds[section.item])
    .map((section) => section.id);

  const propose = defineOperation({
    id: `${module}.propose`,
    summary: `Koklo proposes the ${module} deliverable for the current version, in proportion: depth \`essential\` (default: "L'essentiel", at most ${DELIVERABLE_PROPOSAL_LIMITS.essential} items a section unless the module says fewer) or \`complete\`, with an optional \`instruction\` (a line of guidance). It reads the project's other deliverables, writes its groups and items (sections ${sectionsNamed.join(", ")}) as proposals to review, each with Koklo's reason, and lists what it left out. Items already there stay. One retry when some items fail the deliverable's checks; what still fails is left out. Refused while Koklo writes it already, or where the version is signed or the deliverable frozen or set aside. On the screen and over MCP, Koklo writes it with the organization's AI; Koklo in its conversation (and a local agent that wants to) writes it itself and passes it as \`proposal\` (groups with section, id, title, description; items with section, id, group, why and data, the item's own fields).`,
    permission: engine.write,
    effect: "write",
    asksKoklo: true,
    input: z.object({
      projectId: z.uuid(),
      depth: z.enum(DELIVERABLE_PROPOSAL_DEPTHS).optional(),
      instruction: z.string().trim().max(300).default(""),
      proposal: deliverableProposalAnswer.optional(),
    }),
    output: z.object({
      run: RunOut,
      items: z.array(
        z.object({
          section: z.string(),
          id: z.string(),
          title: z.string(),
          group: z.string().nullable(),
        }),
      ),
      groups: z.number().int(),
      notices: z.array(z.string()),
    }),
    // The model's call runs here, before the write's transaction opens: it may take a minute or two.
    async prepare({ input, ctx }): Promise<Prepared> {
      const projectId = input.projectId;
      const running = await latestDeliverableRun(ctx, runs, projectId);
      if (running?.state === "writing") {
        throw new Invalid({
          key: "kit.deliverable.proposal.error.writing",
          message: `Koklo is writing ${module} already`,
        });
      }
      const versions = await ctx.spec.versions();
      const current = versions.find((version) => version.current)?.number ?? null;
      const followed = versions.find((version) => version.followed && !version.signed)?.number;
      const target = followed ?? current;
      engine.refuseSettled(versions, target);
      const depth = input.depth ?? "essential";
      const row = await ctx.db.insert(runs, {
        projectId,
        requestedBy: personOf(ctx),
        depth,
        instruction: input.instruction,
        state: "writing",
        written: 0,
        leftOut: [],
      });
      const fail = async (error: unknown) => {
        await ctx.db.update(
          runs,
          { id: row.id },
          { state: "failed", error: errorKeyOf(error), endedAt: new Date() },
        );
      };
      try {
        const [file, held] = await Promise.all([
          engine.groupsFile(ctx),
          Promise.all(
            engine.lists.map(async (section) => ({
              section: section.id,
              items: await ctx.spec.list(section.item),
            })),
          ),
        ]);
        const existing = {
          groups: file.sections,
          keysOf: async (kind: string) => (await ctx.spec.list(kind)).map((item) => item.key),
          usedKeys: (kind: string) => ctx.spec.keys(kind),
        };
        const choose = (answer: DeliverableProposalAnswer) =>
          selectDeliverableProposal({ engine, definition, answer, depth, existing });
        if (input.proposal) {
          return {
            runId: row.id,
            by: proposerOf(ctx, true),
            target,
            current,
            selection: await choose(input.proposal),
            notices: [],
            fail,
          };
        }
        const already = held
          .filter((part) => part.items.length > 0)
          .map(
            (part) =>
              `# Already in the section "${part.section}" (keep them, do not propose them again)\n${part.items
                .map((item) => `- ${item.key}: ${text(item.data.title)}`)
                .join("\n")}`,
          );
        const limits = engine.lists
          .filter((section) => definition.kinds[section.item])
          .map(
            (section) =>
              `- ${section.id}: at most ${definition.limits?.[section.id]?.[depth] ?? DELIVERABLE_PROPOSAL_LIMITS[depth]} items`,
          );
        const sources = [
          `# Limits of this proposal (depth ${depth})\n${limits.join("\n")}`,
          ...(await definition.sources(ctx, projectId)),
          ...already,
        ];
        const ask = async (replaces?: string) => {
          const outcome = await askKoklo(ctx, {
            module,
            instructions: joinTrusted(FRAME, definition.instructions),
            schema,
            request: input.instruction,
            depth,
            sources,
            size: "document",
            ...(replaces ? { replaces } : {}),
          });
          if (outcome.status === "refused") {
            throw new Invalid({ key: outcome.messageKey, message: "An AI key was pasted" });
          }
          return outcome;
        };
        const first = await ask();
        let selection = await choose(readDeliverableAnswer(first.output, engine));
        let notices = first.notices;
        // One retry when the engine's checks refused part of the answer: Koklo reads what failed and corrects it.
        if (selection.issues.length > 0) {
          const again = await ask(
            `Your previous answer:\n${JSON.stringify(first.output)}\n\nThe checks it failed:\n${selection.issues
              .map((issue) => `- ${issue}`)
              .join("\n")}`,
          );
          selection = await choose(readDeliverableAnswer(again.output, engine));
          notices = [...notices, ...again.notices];
        }
        await ctx.db.update(runs, { id: row.id }, { total: selection.items.length });
        return {
          runId: row.id,
          by: proposerOf(ctx, false),
          target,
          current,
          selection,
          notices: [...new Set(notices)].map((key) => ctx.t(key)),
          fail,
        };
      } catch (error) {
        await fail(error);
        throw error;
      }
    },
    async run({ input, ctx, prepared }) {
      const { runId, by, target, current, selection, notices, fail } = prepared as Prepared;
      try {
        await ctx.spec.lock();
        // Read again in the write's transaction: the version may have been frozen or signed while Koklo wrote.
        const versions = await ctx.spec.versions();
        engine.refuseSettled(versions, target);
        let groups = 0;
        for (const [section, added] of Object.entries(selection.groups)) {
          // Read again for each section: the groups file moved to its next version with the last one.
          const file = await engine.groupsFile(ctx);
          const known = file.sections[section] ?? [];
          const fresh = added.filter((group) => !known.some((item) => item.id === group.id));
          if (fresh.length === 0) continue;
          await engine.writeGroups(ctx, file, section, [...known, ...fresh]);
          groups += fresh.length;
        }
        const leftOut = [...selection.leftOut];
        const written: PlannedItem[] = [];
        for (const item of selection.items) {
          // Someone may have added the same item while Koklo wrote: theirs stays.
          if ((await ctx.spec.keys(item.kind)).includes(item.key)) {
            leftOut.push({ title: item.title, reason: DELIVERABLE_LEFT_OUT_REASONS.exists });
            continue;
          }
          await ctx.spec.write({
            op: "create",
            kind: item.kind,
            data: {
              ...item.data,
              id: item.key,
              ...(item.group ? { group: item.group } : {}),
              proposedBy: by,
              toReview: true,
              ...(item.why ? { proposedWhy: item.why } : {}),
              ...(current ? { addedIn: current } : {}),
            },
            plannedFor: target,
          });
          written.push(item);
        }
        await ctx.db.update(
          runs,
          { id: runId },
          {
            state: "done",
            total: selection.items.length,
            written: written.length,
            leftOut: leftOut.slice(0, MAX_LEFT_OUT),
            endedAt: new Date(),
          },
        );
        const run = await latestDeliverableRun(ctx, runs, input.projectId);
        if (!run) throw new Error(`The run ${runId} of ${module} is gone.`);
        return {
          run: runOut(ctx, run),
          items: written.map((item) => ({
            section: item.section,
            id: item.key,
            title: item.title,
            group: item.group,
          })),
          groups,
          notices: [...notices],
        };
      } catch (error) {
        // The write rolls back; the run says why, outside it, so the button does not wait for nothing.
        await fail(error).catch(() => undefined);
        throw error;
      }
    },
    log: ({ output }) => engine.logOf("proposed", { count: output.items.length }),
  });

  const proposal = defineOperation({
    id: `${module}.proposal`,
    summary: `Gives Koklo's latest proposal of the ${module} deliverable: writing (with the count once Koklo answered), done (items written to review, what it left out and why) or failed (why, in the person's language); null when Koklo never proposed it.`,
    permission: `${module}.read`,
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: z.object({ run: RunOut.nullable() }),
    async run({ input, ctx }) {
      const run = await latestDeliverableRun(ctx, runs, input.projectId);
      return { run: run ? runOut(ctx, run) : null };
    },
  });

  return { propose: markDeliverableProposal(propose), proposal };
}
