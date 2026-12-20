import { coreAgentConversations, coreAgentMessages, type Database } from "@koklo/db";
import type { AiUsage, LlmBudget, LlmCredential, LlmProvider, Trusted } from "@koklo/domain";
import type { Translator } from "@koklo/kit";
import {
  budgetedProvider,
  type MonthlyBudget,
  type ProposalDepth,
  type ProposalOutput,
  REDACTED_MESSAGE_KEY,
  runProposal,
} from "@koklo/llm";
import { and, eq } from "drizzle-orm";

/** What a conversation needs to run the agent: the provider already resolved for the organization, within its budget. */
export interface KokloConversationDeps {
  readonly db: Database;
  readonly translator: Translator;
  /** The simulated AI in development (`KOKLO_LLM=fake`) or the organization's provider (KO-104). */
  readonly provider: LlmProvider;
  readonly model: string;
  readonly credential: LlmCredential;
  /** The organization's monthly AI budget (KO-026): checked before each call, fed after it. */
  readonly budget: MonthlyBudget;
}

export interface KokloTurn {
  readonly organizationId: string;
  readonly projectId: string;
  readonly userId: string;
  /** The person's interface language (KO-022). */
  readonly language: string;
  /** Continue this conversation; absent starts one. It must be the person's own, in this project. */
  readonly conversationId?: string;
  readonly message: string;
  readonly depth?: ProposalDepth | undefined;
  /** What the module that asked provides (`src/agent/` of the module). */
  readonly moduleInstructions: Trusted;
  readonly usage: AiUsage;
  readonly sources?: readonly string[];
  readonly alreadyProposed?: readonly string[];
  readonly callBudget: LlmBudget;
  readonly correlationId: string;
}

export type KokloReply =
  | { readonly kind: "refused"; readonly text: string }
  | { readonly kind: "proposal"; readonly output: ProposalOutput; readonly depth: ProposalDepth };

export class ConversationNotFoundError extends Error {
  constructor() {
    super("Conversation not found.");
    this.name = "ConversationNotFoundError";
  }
}

async function conversationOf(deps: KokloConversationDeps, turn: KokloTurn): Promise<string> {
  if (turn.conversationId === undefined) {
    const [row] = await deps.db
      .insert(coreAgentConversations)
      .values({
        organizationId: turn.organizationId,
        projectId: turn.projectId,
        userId: turn.userId,
      })
      .returning({ id: coreAgentConversations.id });
    return (row as { id: string }).id;
  }
  // A conversation is per project and per person: someone else's is "not found", never "forbidden".
  const [own] = await deps.db
    .select({ id: coreAgentConversations.id })
    .from(coreAgentConversations)
    .where(
      and(
        eq(coreAgentConversations.id, turn.conversationId),
        eq(coreAgentConversations.organizationId, turn.organizationId),
        eq(coreAgentConversations.projectId, turn.projectId),
        eq(coreAgentConversations.userId, turn.userId),
      ),
    );
  if (!own) throw new ConversationNotFoundError();
  return own.id;
}

/**
 * One turn of the person's conversation with Koklo (KO-204). A message that holds an AI key is refused before anything
 * else: it is stored redacted (never as written), no model sees it, the key is never used, and Koklo tells the person
 * to add it in Settings (ADR 0012). Otherwise one proposal run, within the organization's monthly budget.
 */
export async function runKokloTurn(
  deps: KokloConversationDeps,
  turn: KokloTurn,
): Promise<{
  readonly conversationId: string;
  readonly reply: KokloReply;
}> {
  const conversationId = await conversationOf(deps, turn);
  const say = deps.translator.forLocale(turn.language);
  const provider = budgetedProvider(deps.provider, turn.organizationId, deps.budget);
  const result = await runProposal(
    (call) =>
      provider.complete({
        model: deps.model,
        credential: deps.credential,
        prompt: call.prompt,
        output: call.output,
        budget: call.budget,
        trace: call.trace,
      }),
    {
      moduleInstructions: turn.moduleInstructions,
      usage: turn.usage,
      request: turn.message,
      depth: turn.depth,
      ...(turn.sources ? { sources: turn.sources } : {}),
      ...(turn.alreadyProposed ? { alreadyProposed: turn.alreadyProposed } : {}),
      budget: turn.callBudget,
      correlationId: turn.correlationId,
    },
  ).catch(async (error: unknown) => {
    // An over-budget or failed call still leaves what the person said in the conversation.
    await deps.db
      .insert(coreAgentMessages)
      .values({ conversationId, role: "user", content: turn.message });
    throw error;
  });

  if (result.status === "refused") {
    const text = say(result.messageKey);
    await deps.db.insert(coreAgentMessages).values([
      { conversationId, role: "user", content: say(REDACTED_MESSAGE_KEY), redacted: true },
      { conversationId, role: "assistant", content: text },
    ]);
    await touch(deps.db, conversationId);
    return { conversationId, reply: { kind: "refused", text } };
  }
  await deps.db.insert(coreAgentMessages).values([
    { conversationId, role: "user", content: turn.message },
    {
      conversationId,
      role: "assistant",
      content: result.output.items.map((item) => item.title).join("\n"),
      proposal: result.output,
    },
  ]);
  await touch(deps.db, conversationId);
  return {
    conversationId,
    reply: { kind: "proposal", output: result.output, depth: result.depth },
  };
}

async function touch(db: Database, conversationId: string): Promise<void> {
  await db
    .update(coreAgentConversations)
    .set({ updatedAt: new Date() })
    .where(eq(coreAgentConversations.id, conversationId));
}
