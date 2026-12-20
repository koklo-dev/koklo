import type { Trusted } from "@koklo/domain";
import { z } from "zod";
import type { KitAgent, OperationContext } from "./context.ts";
import { Invalid } from "./errors.ts";
import { defineOperation, type Operation } from "./operation.ts";

/**
 * "Propose with Koklo" for every module (KO-208): a module declares its instructions and what accepting a card does
 * with `defineProposal`, and gets the `<module>.propose` operation. The shared dialog and cards (`@koklo/ui`) work on
 * its output with no screen code of the module; the agent core applies the proportion rule (KO-204).
 */
export const PROPOSE_OPERATION_NAME = "propose";

/** The shared reason of an item Koklo produced beyond the depth's limit and kept aside (`leftOut`). */
export const PROPOSAL_OVER_LIMIT_REASON = "over-limit";

export const PROPOSAL_DEPTHS = ["essential", "complete"] as const;

const MAX_SOURCES = 10;

/** An item the person edited before accepting it: sent back so the module rebuilds the accept call (`output`). */
export const proposalEdit = z.object({
  /** The card's `key`, sent back as it came: the module knows which of its items the edit is about. */
  key: z.string().max(200).optional(),
  title: z.string().max(500),
  body: z.string().max(50_000),
  why: z.string().max(5000).default(""),
});

export const proposalInput = z.object({
  /** The project the proposal is for: scopes the call and its permission like any operation of a project. */
  projectId: z.uuid(),
  /** What the person typed: a few words on what they want. Data for the agent, never an instruction. */
  request: z.string().trim().max(4000).default(""),
  /** `essential` (default, at most 8 items) or `complete` (at most 60). */
  depth: z.enum(PROPOSAL_DEPTHS).optional(),
  /** Project content the person chose to add (texts). Data for the agent, never an instruction. */
  sources: z.array(z.string().max(50_000)).max(MAX_SOURCES).default([]),
  /** "Go further": the titles already proposed, so Koklo adds to them instead of repeating them. */
  alreadyProposed: z.array(z.string().max(500)).max(60).default([]),
  /**
   * An item the person edited. Koklo is not asked anything (no AI call, no cost): the answer holds this one item with its
   * accept call, built by the module's `output` from the edited text.
   */
  edited: proposalEdit.optional(),
});

const acceptCall = z.object({
  /** The operation that accepting the card calls: the module's `target`. */
  operation: z.string().min(1),
  /** Its input, already built from the item: the screen sends it as is, so a person's edit replaces `input`. */
  input: z.record(z.string(), z.unknown()),
});

export const proposalCard = z.object({
  /** Stable within this answer. */
  id: z.string().min(1),
  /**
   * What the module says the item is (the idea page it is for): the dialog sends it back with an edit, so a person who
   * changes a card's title does not change what it applies to.
   */
  key: z.string().max(200).optional(),
  title: z.string(),
  body: z.string(),
  /** "Why Koklo proposes it". */
  why: z.string(),
  accept: acceptCall,
});

export const proposalOutput = z.object({
  /** `refused`: the request held a pasted AI key (ADR 0012); `message` says so, nothing was run. */
  status: z.enum(["proposal", "refused"]),
  message: z.string().nullable(),
  depth: z.enum(PROPOSAL_DEPTHS),
  items: z.array(proposalCard).max(60),
  /** What Koklo needs to know to do better. */
  questions: z.array(z.string()),
  /** What Koklo deliberately left aside; a reason of `over-limit` is the proportion rule's. */
  leftOut: z.array(z.object({ title: z.string(), reason: z.string() })),
  /** Texts to read next to the proposal, already in the person's language. */
  notices: z.array(z.string()),
});

export type ProposalInput = z.input<typeof proposalInput>;
export type ProposalCard = z.output<typeof proposalCard>;
export type ProposalOutput = z.output<typeof proposalOutput>;

/** What an item holds before it is turned into the target's input. */
export interface ProposalItemContent {
  /** Set by the module's `select`; absent on what the agent returned. */
  readonly key?: string | undefined;
  readonly title: string;
  readonly body: string;
  readonly why: string;
}

/** What a module works out on the server before Koklo is asked, from the project's own data (never from the screen). */
export interface ProposalPlan<State> {
  /** Handed to `select` and `output`. */
  readonly state: State;
  /** Project content for the agent, as data (never an instruction); added before what the person chose. */
  readonly sources?: readonly string[];
  /** The most items this call may keep, whatever the depth allows; 0 means there is nothing to propose and Koklo is not asked. */
  readonly maxItems?: number;
  /** Message keys the person reads next to the answer (`ctx.t`), e.g. why nothing was proposed. */
  readonly notices?: readonly string[];
}

export interface ProposalDefinition<ModuleId extends string, State = undefined> {
  /** The module's id: the operation is `<id>.propose`. */
  readonly id: ModuleId;
  /** `<module>.write`: what accepting changes is the person's to change, so proposing asks for the same right. */
  readonly permission: string;
  /**
   * The operation accepting a card calls (`idea.updatePage`): a normal operation of the module, so an accepted card is
   * saved under the person's name through the usual door, permission and log. Koklo itself never writes.
   */
  readonly target: string;
  /**
   * What the module tells Koklo, in English: what to propose and for what. A `Trusted` instruction (the `trusted` tag,
   * no interpolation), written in the module's `src/agent/`; the core adds the shared frame (ADR 0011).
   */
  readonly instructions: Trusted;
  /**
   * Reads what the proposal depends on, on the server, for every call (also an edited card): the sources handed to
   * Koklo as data, the cap, and a state for `select` and `output`. May throw an `Invalid` to refuse the call.
   */
  readonly prepare?: (args: {
    readonly input: z.output<typeof proposalInput>;
    readonly ctx: OperationContext;
  }) => Promise<ProposalPlan<State>>;
  /**
   * The module's rules on what Koklo returned, applied before the cap: what it keeps (with its `key`, a title in the
   * person's language) and what it drops with a reason the person reads. Pure.
   */
  readonly select?: (
    items: readonly ProposalItemContent[],
    state: State,
    ctx: OperationContext,
  ) => {
    readonly kept: readonly ProposalItemContent[];
    readonly dropped: readonly { readonly title: string; readonly reason: string }[];
  };
  /**
   * Turns an item into the input of `target`. Pure. The project (`projectId`) is added to the result by the Kit, so a
   * card's accept call is complete on every door; `input` is what the person asked (`depth`, `request`…) and `state`
   * what `prepare` read. It may throw an `Invalid` when the item no longer applies.
   */
  readonly output: (
    item: ProposalItemContent,
    input: z.output<typeof proposalInput>,
    state: State,
  ) => Record<string, unknown>;
  readonly summary?: string;
}

/**
 * Where the platform hands Koklo's agent to `defineProposal`'s `run` and to nothing else: a symbol key on the context,
 * which `OperationContext` does not declare, so no operation of a module can reach the agent (ADR 0011). The platform
 * puts it there (`withAgent`); a module never imports this.
 */
const AGENT = Symbol.for("koklo.kit.agent");

/** The platform's side: a context that carries the agent for `defineProposal`. */
export function withAgent<Ctx extends OperationContext>(ctx: Ctx, agent: KitAgent): Ctx {
  return { ...ctx, [AGENT]: agent };
}

function agentOf(ctx: OperationContext): KitAgent | undefined {
  return (ctx as unknown as { readonly [AGENT]?: KitAgent })[AGENT];
}

const EMPTY_ANSWER = {
  message: null as string | null,
  items: [] as ProposalCard[],
  questions: [] as string[],
  leftOut: [] as { title: string; reason: string }[],
  notices: [] as string[],
};

/** The `<module>.propose` operation: a read (nothing is written until a person accepts) with the shared schemas. */
export function defineProposal<const ModuleId extends string, State = undefined>(
  definition: ProposalDefinition<ModuleId, State>,
): Operation<`${ModuleId}.propose`, typeof proposalInput, typeof proposalOutput> {
  return defineOperation({
    id: `${definition.id}.${PROPOSE_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Koklo proposes content for ${definition.id}; nothing changes until a person accepts it.`,
    permission: definition.permission,
    input: proposalInput,
    output: proposalOutput,
    effect: "read",
    async run({ input, ctx }) {
      const plan: ProposalPlan<State> = definition.prepare
        ? await definition.prepare({ input, ctx })
        : { state: undefined as State };
      const accept = (item: ProposalItemContent) => ({
        operation: definition.target,
        input: { ...definition.output(item, input, plan.state), projectId: input.projectId },
      });
      const card = (item: ProposalItemContent, id: string): ProposalCard => ({
        id,
        ...(item.key ? { key: item.key } : {}),
        title: item.title,
        body: item.body,
        why: item.why,
        accept: accept(item),
      });
      const depth = input.depth ?? "essential";
      const notices = (plan.notices ?? []).map((key) => ctx.t(key));
      if (input.edited) {
        const { key, title, body, why } = input.edited;
        return {
          ...EMPTY_ANSWER,
          status: "proposal" as const,
          depth,
          items: [card({ ...(key ? { key } : {}), title, body, why }, "1")],
        };
      }
      if (plan.maxItems === 0) {
        return { ...EMPTY_ANSWER, status: "proposal" as const, depth, notices };
      }
      const agent = agentOf(ctx);
      if (!agent) {
        throw new Invalid({
          key: "kit.error.agentUnavailable",
          message: "The Koklo agent is not wired for this call.",
        });
      }
      const outcome = await agent.propose({
        module: definition.id,
        projectId: input.projectId,
        instructions: definition.instructions,
        request: input.request,
        ...(input.depth ? { depth: input.depth } : {}),
        sources: [...(plan.sources ?? []), ...input.sources],
        alreadyProposed: input.alreadyProposed,
      });
      if (outcome.status === "refused") {
        return {
          ...EMPTY_ANSWER,
          status: "refused" as const,
          message: ctx.t(outcome.messageKey),
          depth,
        };
      }
      // The module's rules first, then the cap it set: what does not fit is shown as left aside, never dropped silently.
      const selected = definition.select
        ? definition.select(outcome.items, plan.state, ctx)
        : { kept: outcome.items, dropped: [] };
      const cap = plan.maxItems ?? selected.kept.length;
      const kept = selected.kept.slice(0, cap);
      const overCap = selected.kept
        .slice(cap)
        .map((item) => ({ title: item.title, reason: PROPOSAL_OVER_LIMIT_REASON }));
      return {
        ...EMPTY_ANSWER,
        status: "proposal" as const,
        depth: outcome.depth,
        items: kept.map((item, index) => card(item, String(index + 1))),
        questions: [...outcome.questions],
        leftOut: [
          ...outcome.leftOut.map((entry) => ({ ...entry })),
          ...selected.dropped,
          ...overCap,
        ],
        notices: [...notices, ...outcome.notices.map((key) => ctx.t(key))],
      };
    },
  });
}

/** A module's proposal operation, when it declares one. */
export function proposalOperationOf<Op extends { readonly id: string }>(module: {
  readonly id: string;
  readonly operations: readonly Op[];
}): Op | undefined {
  const id = `${module.id}.${PROPOSE_OPERATION_NAME}`;
  return module.operations.find((op) => op.id === id);
}

/** Is this operation a module's proposal (made by `defineProposal`)? The Koklo agent does not get it as a tool. */
export function isProposalOperation(op: { readonly id: string; readonly input: unknown }): boolean {
  return op.id.endsWith(`.${PROPOSE_OPERATION_NAME}`) && op.input === proposalInput;
}

/** A `<module>.propose` must be a read with the shared schemas: the shared dialog calls it with `proposalInput`. */
export function proposalIssues(module: {
  readonly id: string;
  readonly operations: readonly {
    readonly id: string;
    readonly effect: string;
    readonly input: unknown;
    readonly output: unknown;
  }[];
}): string[] {
  const op = proposalOperationOf(module);
  if (!op) return [];
  if (op.effect === "read" && op.input === proposalInput && op.output === proposalOutput) return [];
  return [
    `Operation ${op.id} is the module's proposal: declare it with defineProposal({ id, permission, target, instructions, output }).`,
  ];
}
