import { coreOperationSpecs } from "@koklo/contract";
import { type AnyOperation, defineOperation, Forbidden, type OperationContext } from "@koklo/kit";
import { onlySpaceIdOf, sessionIdOf } from "../operations/context.ts";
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

/** The operations of the person's conversations with Koklo, over the shared turns. */
export function kokloOperations(turns: KokloTurns): readonly AnyOperation[] {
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

  return [listConversations, listMessages, openTurn, ask];
}
