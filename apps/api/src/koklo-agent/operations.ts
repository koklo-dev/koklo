import { coreOperationSpecs, type KokloSuggestion } from "@koklo/contract";
import {
  type AnyOperation,
  defineOperation,
  Forbidden,
  isProposalOperation,
  type OperationContext,
} from "@koklo/kit";
import { onlySpaceIdOf, sessionIdOf } from "../operations/context.ts";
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
  readonly say?: string | undefined;
  readonly tool?: string | undefined;
  readonly input?: Readonly<Record<string, unknown>> | undefined;
};

/**
 * `koklo.suggest` (KO-505): the chips under Koklo's answer, checked. A reply keeps its words. A change names a tool of a
 * write or irreversible operation the person may call, with an input that operation accepts, in this project: it is
 * given back as the operation to prepare, never run here. Anything else is dropped, and counted.
 */
export async function suggestionsOf(
  registry: OperationRegistry,
  ctx: Pick<OperationContext, "can">,
  projectId: string,
  asked: readonly SuggestionInput[],
): Promise<{ suggestions: KokloSuggestion[]; dropped: number }> {
  const suggestions: KokloSuggestion[] = [];
  for (const item of asked) {
    if (item.tool === undefined) {
      suggestions.push({ label: item.label, say: item.say ?? item.label, operation: null });
      continue;
    }
    const entry = registry.operations.find((one) => one.tool === item.tool);
    const operation = entry?.operation;
    if (!operation || operation.effect === "read" || notSuggested(operation)) continue;
    const parsed = operation.input.safeParse(item.input ?? {});
    if (!parsed.success) continue;
    const given = item.input ?? {};
    if ("projectId" in given && given.projectId !== projectId) continue;
    if (!(await ctx.can(operation.permission))) continue;
    suggestions.push({
      label: item.label,
      say: null,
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
      return suggestionsOf(known, ctx, input.projectId, input.suggestions);
    },
  });

  return [listConversations, listMessages, openTurn, ask, suggest];
}
