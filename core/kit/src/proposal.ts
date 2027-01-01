import type { Trusted } from "@koklo/domain";
import { z } from "zod";
import type { KitAgent, KitDraftOutcome, KitDraftRequest, OperationContext } from "./context.ts";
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

/**
 * The input of a proposal about the whole organization (the invitations of the Team app, KO-302): the same fields
 * without a project, so the call is scoped and checked on the organization like any organization-wide operation.
 */
export const organizationProposalInput = proposalInput.omit({ projectId: true });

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
export type OrganizationProposalInput = z.input<typeof organizationProposalInput>;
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

/** What a proposal declares, whatever it is about; `Input` is the call's input (with a project, or without). */
interface ProposalRules<State, Input> {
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
    readonly input: Input;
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
   * Turns an item into the input of `target`. Pure. For a project's proposal the Kit adds the project (`projectId`) to
   * the result, so a card's accept call is complete on every door; `input` is what the person asked (`depth`,
   * `request`…) and `state` what `prepare` read. It may throw an `Invalid` when the item no longer applies.
   */
  readonly output: (
    item: ProposalItemContent,
    input: Input,
    state: State,
  ) => Record<string, unknown>;
  readonly summary?: string;
}

export interface ProposalDefinition<ModuleId extends string, State = undefined>
  extends ProposalRules<State, z.output<typeof proposalInput>> {
  /** The module's id: the operation is `<id>.propose`. */
  readonly id: ModuleId;
}

/** A proposal about the organization, not a project (the Team app's invitations): its own operation id. */
export interface OrganizationProposalDefinition<OperationId extends string, State = undefined>
  extends ProposalRules<State, z.output<typeof organizationProposalInput>> {
  /** The operation's id, `team.proposeInvitations`. */
  readonly id: OperationId;
  /** What the operation does, in one sentence for agents; required, there is no default for a name of its own. */
  readonly summary: string;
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

/**
 * Asks Koklo to write one element (KO-702): for the `prepare` of an operation declared with `asksKoklo`, which then
 * validates the object and writes it. Throws `kit.error.agentUnavailable` where no agent is wired for the call (no AI,
 * or an operation that did not declare `asksKoklo`). A module never reaches the model any other way (ADR 0011).
 */
export async function askKoklo(
  ctx: OperationContext,
  request: Omit<KitDraftRequest, "projectId">,
): Promise<KitDraftOutcome> {
  const agent = agentOf(ctx);
  if (!agent?.draft) {
    throw new Invalid({
      key: "kit.error.agentUnavailable",
      message: "The Koklo agent is not wired for this call.",
    });
  }
  return agent.draft({ ...request, ...(ctx.projectId ? { projectId: ctx.projectId } : {}) });
}

/**
 * The agent the platform hands an `asksKoklo` operation on Koklo's own door: the conversation is a model run already,
 * so asking Koklo again is refused (`kit.error.agentNested`) rather than nesting one run in another; the agent passes
 * what it proposes in the operation's input instead.
 */
export const NESTED_AGENT: KitAgent = {
  propose: () =>
    Promise.reject(
      new Invalid({
        key: "kit.error.agentNested",
        message: "Koklo's door never nests a model run.",
      }),
    ),
  draft: () =>
    Promise.reject(
      new Invalid({
        key: "kit.error.agentNested",
        message: "Koklo's door never nests a model run.",
      }),
    ),
};

const EMPTY_ANSWER = {
  message: null as string | null,
  items: [] as ProposalCard[],
  questions: [] as string[],
  leftOut: [] as { title: string; reason: string }[],
  notices: [] as string[],
};

interface ProposalCall<State, Input extends z.output<typeof organizationProposalInput>> {
  readonly rules: ProposalRules<State, Input>;
  readonly moduleId: string;
  readonly input: Input;
  readonly ctx: OperationContext;
  /** The project, for a project's proposal. */
  readonly projectId?: string;
  /** What the card's accept call holds besides the target's input. */
  readonly scoped: (input: Record<string, unknown>) => Record<string, unknown>;
}

/** What every proposal does, whatever it is about: prepare, ask Koklo (or rebuild an edited card), apply the rules. */
async function answerProposal<State, Input extends z.output<typeof organizationProposalInput>>(
  call: ProposalCall<State, Input>,
): Promise<ProposalOutput> {
  const { rules, input, ctx } = call;
  const plan: ProposalPlan<State> = rules.prepare
    ? await rules.prepare({ input, ctx })
    : { state: undefined as State };
  const accept = (item: ProposalItemContent) => ({
    operation: rules.target,
    input: call.scoped(rules.output(item, input, plan.state)),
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
    module: call.moduleId,
    ...(call.projectId ? { projectId: call.projectId } : {}),
    instructions: rules.instructions,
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
  const selected = rules.select
    ? rules.select(outcome.items, plan.state, ctx)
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
    leftOut: [...outcome.leftOut.map((entry) => ({ ...entry })), ...selected.dropped, ...overCap],
    notices: [...notices, ...outcome.notices.map((key) => ctx.t(key))],
  };
}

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
    run: ({ input, ctx }) =>
      answerProposal({
        rules: definition,
        moduleId: definition.id,
        input,
        ctx,
        projectId: input.projectId,
        scoped: (target) => ({ ...target, projectId: input.projectId }),
      }),
  });
}

/**
 * A proposal about the whole organization, not one project (KO-302: Koklo prepares the invitations from a sentence). The
 * same mechanism as `defineProposal`: nothing is written, the cards carry the accept call, and the Koklo agent does not
 * get the operation as a tool. Its input has no `projectId`, so the call is checked on the organization.
 */
export function defineOrganizationProposal<const OperationId extends string, State = undefined>(
  definition: OrganizationProposalDefinition<OperationId, State>,
): Operation<OperationId, typeof organizationProposalInput, typeof proposalOutput> {
  return defineOperation({
    id: definition.id,
    summary: definition.summary,
    permission: definition.permission,
    input: organizationProposalInput,
    output: proposalOutput,
    effect: "read",
    run: ({ input, ctx }) =>
      answerProposal({
        rules: definition,
        moduleId: definition.id.split(".")[0] ?? definition.id,
        input,
        ctx,
        scoped: (target) => target,
      }),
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

/** Is this operation a proposal (made by `defineProposal` or `defineOrganizationProposal`)? The Koklo agent does not get it as a tool. */
export function isProposalOperation(op: { readonly id: string; readonly input: unknown }): boolean {
  return (
    (op.id.endsWith(`.${PROPOSE_OPERATION_NAME}`) && op.input === proposalInput) ||
    op.input === organizationProposalInput
  );
}

/** The `<module>.propose` of a deliverable (KO-1305): a write that asks Koklo, not the shared cards' read. */
const DELIVERABLE_PROPOSALS = new WeakSet<object>();

/**
 * Marks a deliverable's `<module>.propose` (made by the Kit's deliverable engine only) by its input schema, which stays
 * the same object wherever the operation is copied.
 */
export function markDeliverableProposal<Op extends { readonly input: object }>(op: Op): Op {
  DELIVERABLE_PROPOSALS.add(op.input);
  return op;
}

/** Is this the proposal of a deliverable (`defineDeliverable`'s `proposal`)? Its window calls it, not the shared dialog. */
export function isDeliverableProposal(op: { readonly input: unknown }): boolean {
  return typeof op.input === "object" && op.input !== null && DELIVERABLE_PROPOSALS.has(op.input);
}

/**
 * A `<module>.propose` must be a read with the shared schemas (the shared dialog calls it with `proposalInput`), or the
 * proposal a deliverable's engine generates.
 */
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
  if (!op || isDeliverableProposal(op)) return [];
  if (op.effect === "read" && op.input === proposalInput && op.output === proposalOutput) return [];
  return [
    `Operation ${op.id} is the module's proposal: declare it with defineProposal({ id, permission, target, instructions, output }).`,
  ];
}
