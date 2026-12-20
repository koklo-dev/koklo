import { coreAgentConversations, coreAgentMessages, type Database, projects } from "@koklo/db";
import type { AiUsage, LlmBudget, LlmCredential, LlmProvider, Trusted } from "@koklo/domain";
import type { Translator } from "@koklo/kit";
import {
  budgetedProvider,
  type MonthlyBudget,
  type ProposalDepth,
  type ProposalOutput,
  type ProposalResult,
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
  | {
      readonly kind: "proposal";
      readonly output: ProposalOutput;
      readonly depth: ProposalDepth;
      /** Already translated, to show next to the proposal (e.g. a source left out because it held a key). */
      readonly notices: readonly string[];
    };

export class ConversationNotFoundError extends Error {
  constructor() {
    super("Conversation not found.");
    this.name = "ConversationNotFoundError";
  }
}

/** The person's own conversation, checked before any model call; someone else's is "not found", never "forbidden". */
async function ownConversation(deps: KokloConversationDeps, turn: KokloTurn): Promise<void> {
  if (turn.conversationId === undefined) return;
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
}

interface StoredMessage {
  readonly role: "user" | "assistant";
  readonly content: string;
  readonly redacted?: boolean;
  readonly proposal?: ProposalOutput;
}

/**
 * Stores the exchange in one transaction: the conversation (when this turn starts it) and its messages, inserted one
 * by one so that their `seq` follows the order given (the person's message, then Koklo's).
 */
async function store(
  deps: KokloConversationDeps,
  turn: KokloTurn,
  messages: readonly StoredMessage[],
): Promise<string> {
  return deps.db.transaction(async (tx) => {
    let conversationId = turn.conversationId;
    if (conversationId === undefined) {
      const [project] = await tx
        .select({ spaceId: projects.spaceId })
        .from(projects)
        .where(
          and(eq(projects.id, turn.projectId), eq(projects.organizationId, turn.organizationId)),
        );
      if (!project) throw new ConversationNotFoundError();
      const [row] = await tx
        .insert(coreAgentConversations)
        .values({
          organizationId: turn.organizationId,
          spaceId: project.spaceId,
          projectId: turn.projectId,
          userId: turn.userId,
        })
        .returning({ id: coreAgentConversations.id });
      conversationId = (row as { id: string }).id;
    }
    for (const message of messages) {
      await tx
        .insert(coreAgentMessages)
        .values({ ...message, conversationId, organizationId: turn.organizationId });
    }
    await tx
      .update(coreAgentConversations)
      .set({ updatedAt: new Date() })
      .where(eq(coreAgentConversations.id, conversationId));
    return conversationId;
  });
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
  await ownConversation(deps, turn);
  const say = deps.translator.forLocale(turn.language);
  const provider = budgetedProvider(deps.provider, turn.organizationId, deps.budget);
  let result: ProposalResult;
  try {
    result = await runProposal(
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
    );
  } catch (error) {
    // An over-budget or failed call still leaves what the person said in the conversation.
    await store(deps, turn, [{ role: "user", content: turn.message }]);
    throw error;
  }

  if (result.status === "refused") {
    const text = say(result.messageKey);
    const conversationId = await store(deps, turn, [
      { role: "user", content: say(REDACTED_MESSAGE_KEY), redacted: true },
      { role: "assistant", content: text },
    ]);
    return { conversationId, reply: { kind: "refused", text } };
  }
  const notices = result.notices.map((key) => say(key));
  const conversationId = await store(deps, turn, [
    { role: "user", content: turn.message },
    {
      role: "assistant",
      content: [...result.output.items.map((item) => item.title), ...notices].join("\n"),
      proposal: result.output,
    },
  ]);
  return {
    conversationId,
    reply: { kind: "proposal", output: result.output, depth: result.depth, notices },
  };
}
