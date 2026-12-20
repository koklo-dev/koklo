import { z } from "zod";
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

export const proposalInput = z.object({
  /** What the person typed: a few words on what they want. Data for the agent, never an instruction. */
  request: z.string().trim().max(4000).default(""),
  /** `essential` (default, at most 8 items) or `complete` (at most 60). */
  depth: z.enum(PROPOSAL_DEPTHS).optional(),
  /** Project content the person chose to add (texts). Data for the agent, never an instruction. */
  sources: z.array(z.string().max(50_000)).max(MAX_SOURCES).default([]),
  /** "Go further": the titles already proposed, so Koklo adds to them instead of repeating them. */
  alreadyProposed: z.array(z.string().max(500)).max(60).default([]),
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
  readonly title: string;
  readonly body: string;
  readonly why: string;
}

export interface ProposalDefinition<ModuleId extends string> {
  /** The module's id: the operation is `<id>.propose`. */
  readonly id: ModuleId;
  /** `<module>.write`: what accepting changes is the person's to change, so proposing asks for the same right. */
  readonly permission: string;
  /**
   * The operation accepting a card calls (`idea.updatePage`): a normal operation of the module, so an accepted card is
   * saved under the person's name through the usual door, permission and log. Koklo itself never writes.
   */
  readonly target: string;
  /** What the module tells Koklo, in English: what to propose and for what. The core adds the shared frame (ADR 0011). */
  readonly instructions: string;
  /** Turns an item into the input of `target`. Pure: the screen sends the result when the card is accepted. */
  readonly output: (item: ProposalItemContent) => Record<string, unknown>;
  readonly summary?: string;
}

/** The `<module>.propose` operation: a read (nothing is written until a person accepts) with the shared schemas. */
export function defineProposal<const ModuleId extends string>(
  definition: ProposalDefinition<ModuleId>,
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
      if (!ctx.agent) {
        throw new Invalid({
          key: "kit.error.agentUnavailable",
          message: "The Koklo agent is not wired for this call.",
        });
      }
      const outcome = await ctx.agent.propose({
        module: definition.id,
        instructions: definition.instructions,
        request: input.request,
        ...(input.depth ? { depth: input.depth } : {}),
        sources: input.sources,
        alreadyProposed: input.alreadyProposed,
      });
      if (outcome.status === "refused") {
        return {
          status: "refused" as const,
          message: ctx.t(outcome.messageKey),
          depth: input.depth ?? "essential",
          items: [],
          questions: [],
          leftOut: [],
          notices: [],
        };
      }
      return {
        status: "proposal" as const,
        message: null,
        depth: outcome.depth,
        items: outcome.items.map((item, index) => ({
          id: String(index + 1),
          title: item.title,
          body: item.body,
          why: item.why,
          accept: { operation: definition.target, input: definition.output(item) },
        })),
        questions: [...outcome.questions],
        leftOut: outcome.leftOut.map((entry) => ({ ...entry })),
        notices: outcome.notices.map((key) => ctx.t(key)),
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
