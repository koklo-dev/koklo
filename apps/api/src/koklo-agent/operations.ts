import { coreOperationSpecs, type KokloSuggestion } from "@koklo/contract";
import {
  type AnyOperation,
  defineOperation,
  Forbidden,
  isProposalOperation,
  type OperationContext,
} from "@koklo/kit";
import { conversationIdOf, onlySpaceIdOf, sessionIdOf } from "../operations/context.ts";
import type { OperationRegistry } from "../operations/registry.ts";
import type { KokloTurnScope, KokloTurns } from "./turns.ts";

/**
 * The operations that start a model run of Koklo (KO-206, KO-405). `koklo.ask`, `koklo.openTurn` and
 * `functional.propose` start one, and Koklo's own agent already is one: nesting them would be a model inside a model, so Koklo's door has no tool for them (the screen and MCP
 * serve them; the invoker refuses them on the `agent` door). The conversation lists are plain reads and stay tools.
 */
export const NESTED_AGENT_OPERATIONS: ReadonlySet<string> = new Set([
  coreOperationSpecs.kokloAsk.id,
  coreOperationSpecs.kokloOpenTurn.id,
  // Koklo's proposal of the Functional spec, run by the worker (KO-405), like a module's `propose` (KO-208).
  "functional.propose",
]);

export const isNestedAgentOperation = (operation: { readonly id: string }): boolean =>
  NESTED_AGENT_OPERATIONS.has(operation.id);

/** The person who talks, or for whom their agent calls. */
export function scopeOf(ctx: OperationContext): KokloTurnScope {
  if (ctx.actor.kind === "system") {
    throw new Forbidden({ key: "kit.error.personOnly", message: "Only a person talks to Koklo" });
  }
  return {
    organizationId: ctx.organizationId,
    userId: ctx.actor.userId,
    locale: ctx.locale,
    sessionId: sessionIdOf(ctx),
    // A token limited to a space: Koklo's own session in the turn keeps that limit.
    onlySpaceId: onlySpaceIdOf(ctx),
  };
}

/**
 * Never offered as a chip: the agents' own operations (approving a confirmation is the person's alone), Koklo's
 * conversation itself, and what runs a model.
 */
const notSuggested = (operation: AnyOperation): boolean =>
  operation.id.startsWith("agents.") ||
  operation.id.startsWith("koklo.") ||
  isProposalOperation(operation) ||
  isNestedAgentOperation(operation);

type SuggestionInput = {
  readonly label: string;
  readonly tool?: string | undefined;
  readonly input?: Readonly<Record<string, unknown>> | undefined;
};

/**
 * `koklo.suggest` (KO-505): the chips under Koklo's answer, checked. A reply is its label and nothing else: the chip
 * sends exactly the words it shows. A change names a tool of a write or irreversible operation the person may call, with
 * an input that operation accepts and that names `projectId`, the project of the conversation as the server holds it
 * (`project`, undefined outside a conversation: no change then). `ctx.can` must be about that project. A change is given
 * back as the operation to prepare, never run here. Anything else is dropped, and counted.
 */
export async function suggestionsOf(
  registry: OperationRegistry,
  ctx: Pick<OperationContext, "can">,
  project: string | undefined,
  asked: readonly SuggestionInput[],
): Promise<{ suggestions: KokloSuggestion[]; dropped: number }> {
  const suggestions: KokloSuggestion[] = [];
  for (const item of asked) {
    if (item.tool === undefined) {
      suggestions.push({ label: item.label, operation: null });
      continue;
    }
    if (project === undefined) continue;
    const entry = registry.operations.find((one) => one.tool === item.tool);
    const operation = entry?.operation;
    if (!operation || operation.effect === "read" || notSuggested(operation)) continue;
    const given = item.input ?? {};
    // A change says where it applies, and only the conversation's project: an operation without one is never a chip.
    if (given.projectId !== project) continue;
    if (!operation.input.safeParse(given).success) continue;
    if (!(await ctx.can(operation.permission))) continue;
    suggestions.push({
      label: item.label,
      operation: {
        id: operation.id,
        summary: operation.summary,
        effect: operation.effect,
        // As the agent wrote it: the screen door parses it again when the person confirms.
        input: given,
      },
    });
  }
  return { suggestions, dropped: asked.length - suggestions.length };
}

/**
 * The project a chip may change: the one of the conversation Koklo's call runs in, read on the server. Undefined outside
 * a conversation (the screen, MCP), or when the call itself is about another project, so that `ctx.can` is never asked
 * about another one than the conversation's.
 */
async function suggestedProjectOf(
  turns: KokloTurns,
  ctx: OperationContext,
  projectId: string,
): Promise<string | undefined> {
  const conversationId = conversationIdOf(ctx);
  if (conversationId === null) return undefined;
  const project = await turns.projectOfConversation(scopeOf(ctx), conversationId);
  return project !== undefined && project === projectId && ctx.projectId === project
    ? project
    : undefined;
}

/** The operations of the person's conversations with Koklo, over the shared turns. */
export function kokloOperations(
  turns: KokloTurns,
  registry?: () => OperationRegistry,
): readonly AnyOperation[] {
  const listConversations = defineOperation({
    ...coreOperationSpecs.kokloListConversations,
    run: ({ input, ctx }) => turns.listConversations(scopeOf(ctx), input),
  });

  const listMessages = defineOperation({
    ...coreOperationSpecs.kokloListMessages,
    run: async ({ input, ctx }) => ({
      messages: await turns.listMessages(scopeOf(ctx), input.projectId, input.conversationId),
    }),
  });

  const openTurn = defineOperation({
    ...coreOperationSpecs.kokloOpenTurn,
    run: ({ input, ctx }) => turns.open(scopeOf(ctx), input),
    // A message is not an event of the project: its place is the conversation.
    log: () => null,
  });

  const ask = defineOperation({
    ...coreOperationSpecs.kokloAsk,
    // The model run happens before the transaction opens: it must not hold a pooled connection while it waits.
    async prepare({ input, ctx }) {
      const scope = scopeOf(ctx);
      const opened = await turns.open(scope, input);
      if (opened.refused) {
        return {
          conversationId: opened.conversationId,
          refused: true,
          text: opened.notice ?? "",
          confirmations: [],
        };
      }
      const answer = await turns.ask(scope, { ...input, conversationId: opened.conversationId });
      return { conversationId: opened.conversationId, refused: false, ...answer };
    },
    run: async ({ prepared }) => prepared as never,
    log: () => null,
  });

  const suggest = defineOperation({
    ...coreOperationSpecs.kokloSuggest,
    run: async ({ input, ctx }) => {
      const known = registry?.();
      if (!known) return { suggestions: [], dropped: input.suggestions.length };
      const project = await suggestedProjectOf(turns, ctx, input.projectId);
      return suggestionsOf(known, ctx, project, input.suggestions);
    },
  });

  const runSuggestion = defineOperation({
    ...coreOperationSpecs.kokloRunSuggestion,
    // The change runs through the pipeline as its own call, before this call's transaction opens (none is needed).
    async prepare({ input, ctx }) {
      if (ctx.actor.kind !== "person") {
        throw new Forbidden({ key: "kit.error.personOnly", message: "Only a person can do this" });
      }
      return turns.runSuggestion(scopeOf(ctx), input, (id, operationInput) =>
        ctx.call(id, operationInput),
      );
    },
    run: async ({ prepared }) => prepared as { operationId: string; note: string },
    // The change logs itself; the note lives in the conversation.
    log: () => null,
  });

  return [listConversations, listMessages, openTurn, ask, suggest, runSuggestion];
}
