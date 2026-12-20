import { randomUUID } from "node:crypto";
import type { KokloContext, KokloMessage } from "@koklo/contract";
import { coreAgentConversations, coreAgentMessages, type Database, projects } from "@koklo/db";
import { type AiUsage, type LlmProvider, type LlmProviderId, llmCredential } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import { Invalid, NotFound, type Translator } from "@koklo/kit";
import {
  AiNotConfiguredError,
  AiProviderRouter,
  assertWithinBudget,
  type CredentialLookup,
  cappedRouting,
  contextBlockOf,
  generateKokloTurn,
  guardAgainstPastedKey,
  KOKLO_CONVERSATION_FRAME,
  type KokloLanguageModel,
  type KokloTurnOutcome,
  type KokloUiMessage,
  kokloTextResponse,
  kokloTurnResponse,
  LlmCredentialResolver,
  launchCatalog,
  type MonthlyBudget,
  REDACTED_MESSAGE_KEY,
  ResolverCredentialSource,
  SdkLlmProvider,
  streamKokloTurn,
} from "@koklo/llm";
import { and, desc, eq, sql } from "drizzle-orm";
import { logEvents, pgCredentialLookup, routingStoreOf } from "./proposal-agent.ts";
import type { KokloAgentPerson, KokloAgentTools } from "./tools.ts";

/** Conversations are listed this many at a time ("Plus ancien" loads the next batch). */
export const CONVERSATIONS_PAGE = 20;

/** The response headers that tell the screen which conversation the stream belongs to, and that a message was refused. */
export const CONVERSATION_HEADER = "x-koklo-conversation";
export const REFUSED_HEADER = "x-koklo-refused";

/** The AI use a conversation counts as in the organization's routing until the settings name one of its own. */
const CONVERSATION_USAGE: AiUsage = "spec_deliverables";

/** The person talking to Koklo, in the organization the call is in. */
export interface KokloTurnScope {
  readonly organizationId: string;
  readonly userId: string;
  /** The person's interface language (KO-022). */
  readonly locale: string;
  readonly sessionId?: string | null | undefined;
}

export interface KokloTurnsOptions {
  readonly db: Database;
  readonly translator: Translator;
  /** The monthly AI budget of the instance (KO-026), checked before each turn and fed after it. */
  readonly budget: MonthlyBudget;
  readonly cipher: TokenCipher | null;
  /** The simulated AI of `KOKLO_LLM=fake` (and tests): a scripted model in place of the provider's. */
  readonly conversationModel?: (() => KokloLanguageModel) | undefined;
  /** Test only: the adapters the router builds. */
  readonly providerFor?: ((id: LlmProviderId) => LlmProvider) | undefined;
  /** The Koklo agent's tools; read at each turn, since the registry is built after the turns. */
  readonly tools: () => KokloAgentTools;
}

export interface TurnInput {
  readonly projectId: string;
  readonly conversationId?: string | undefined;
  readonly message: string;
  readonly context?: KokloContext | undefined;
}

export interface OpenedTurn {
  readonly conversationId: string;
  readonly refused: boolean;
  readonly notice: string | null;
  readonly messages: KokloMessage[];
}

/** The model of a turn and how to count what it spent. */
interface TurnModel {
  readonly model: KokloLanguageModel;
  count(usage: { readonly inputTokens: number; readonly outputTokens: number }): Promise<void>;
}

const textOfParts = (parts: readonly unknown[]): string =>
  parts
    .flatMap((part) => {
      const item = part as { type?: string; text?: string };
      return item.type === "text" && typeof item.text === "string" ? [item.text] : [];
    })
    .join("");

type StoredRow = typeof coreAgentMessages.$inferSelect;

function viewOf(row: StoredRow): KokloMessage {
  const parts = Array.isArray(row.parts)
    ? (row.parts as unknown[])
    : [{ type: "text", text: row.content }];
  return {
    id: row.id,
    role: row.role,
    text: row.content,
    parts,
    redacted: row.redacted,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `2026-03-04T10:00:00.123Z|<id>`: where a batch of conversations stopped. */
const cursorOf = (updatedAt: Date, id: string) => `${updatedAt.toISOString()}|${id}`;

function parseCursor(raw: string | undefined): { at: string; id: string } | undefined {
  if (raw === undefined) return undefined;
  const [at, id] = raw.split("|");
  if (!at || !id || Number.isNaN(Date.parse(at)) || !/^[0-9a-f-]{36}$/.test(id)) {
    throw new Invalid({ key: "kit.error.invalidInput", message: "The cursor is not valid" });
  }
  return { at, id };
}

/**
 * The turns of the person's conversation with Koklo (KO-206), shared by the operations that serve it on every door and
 * by the streaming route: the person's own conversation (someone else's is "not found"), the pasted-key refusal of
 * ADR 0012 before any model, the organization's budget and key, then Koklo's loop over the person's tools.
 */
export function createKokloTurns(options: KokloTurnsOptions) {
  const { db, translator } = options;

  async function ownConversation(scope: KokloTurnScope, projectId: string, id: string) {
    const [own] = await db
      .select()
      .from(coreAgentConversations)
      .where(
        and(
          eq(coreAgentConversations.id, id),
          eq(coreAgentConversations.organizationId, scope.organizationId),
          eq(coreAgentConversations.projectId, projectId),
          eq(coreAgentConversations.userId, scope.userId),
        ),
      );
    if (!own) throw new NotFound({ message: "Conversation not found" });
    return own;
  }

  /** The model and key of the organization for this turn, within its budget, or the reason there is none. */
  async function modelOf(scope: KokloTurnScope): Promise<TurnModel> {
    if (options.conversationModel) {
      await assertWithinBudget(options.budget, scope.organizationId);
      return { model: options.conversationModel(), count: async () => undefined };
    }
    const router = new AiProviderRouter({
      routing: cappedRouting(routingStoreOf(db), options.budget.capMicroUsd),
      credentials: new ResolverCredentialSource(
        new LlmCredentialResolver(
          pgCredentialLookup(db) satisfies CredentialLookup,
          options.cipher,
        ),
      ),
      meter: options.budget.meter,
      catalog: launchCatalog(),
      events: logEvents,
      // Only the model is built here: the adapter is never asked to complete.
      providerFor: (id) => options.providerFor?.(id) ?? new SdkLlmProvider(id),
    });
    try {
      const target = await router.open({
        organizationId: scope.organizationId,
        userId: scope.userId,
        usage: CONVERSATION_USAGE,
        euOnly: false,
      });
      const provider =
        options.providerFor?.(target.provider) ?? new SdkLlmProvider(target.provider);
      if (!(provider instanceof SdkLlmProvider)) {
        throw new Error("The conversation needs the SDK adapter of the provider.");
      }
      return {
        model: await provider.languageModel(target),
        count: (usage) => target.count(usage),
      };
    } catch (error) {
      if (error instanceof AiNotConfiguredError) {
        throw new Invalid({
          key: "kit.error.agentUnavailable",
          message: "No AI key is usable for this organization.",
          cause: error,
        });
      }
      throw error;
    }
  }

  async function insertMessages(
    scope: KokloTurnScope,
    input: TurnInput,
    messages: readonly {
      role: "user" | "assistant";
      content: string;
      redacted?: boolean;
      parts?: unknown;
    }[],
    title?: string,
  ): Promise<string> {
    return db.transaction(async (tx) => {
      let conversationId = input.conversationId;
      if (conversationId === undefined) {
        const [project] = await tx
          .select({ spaceId: projects.spaceId })
          .from(projects)
          .where(
            and(
              eq(projects.id, input.projectId),
              eq(projects.organizationId, scope.organizationId),
            ),
          );
        if (!project) throw new NotFound({ message: "Project not found" });
        const [row] = await tx
          .insert(coreAgentConversations)
          .values({
            organizationId: scope.organizationId,
            spaceId: project.spaceId,
            projectId: input.projectId,
            userId: scope.userId,
            title: title ?? titleOf(input.message),
            context: input.context ?? null,
          })
          .returning({ id: coreAgentConversations.id });
        conversationId = (row as { id: string }).id;
      }
      for (const message of messages) {
        await tx
          .insert(coreAgentMessages)
          .values({ ...message, conversationId, organizationId: scope.organizationId });
      }
      await tx
        .update(coreAgentConversations)
        .set({ updatedAt: new Date(), ...(input.context ? { context: input.context } : {}) })
        .where(eq(coreAgentConversations.id, conversationId));
      return conversationId;
    });
  }

  /** What a conversation is called in the list: its first words; a refused message never gives its words. */
  function titleOf(message: string): string {
    return message.replace(/\s+/g, " ").trim().slice(0, 80);
  }

  async function messagesOf(conversationId: string): Promise<KokloMessage[]> {
    const rows = await db
      .select()
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, conversationId))
      .orderBy(coreAgentMessages.seq);
    return rows.map(viewOf);
  }

  /** The tools the stored parts may still mention: a part of a tool that no longer exists is dropped. */
  function historyOf(messages: readonly KokloMessage[], toolNames: ReadonlySet<string>) {
    return messages.map((message): KokloUiMessage => {
      const parts = message.parts.filter((part) => {
        const type = (part as { type?: string }).type ?? "";
        return !type.startsWith("tool-") || toolNames.has(type.slice("tool-".length));
      });
      return {
        id: message.id,
        role: message.role,
        parts: (parts.length > 0
          ? parts
          : [{ type: "text", text: message.text }]) as KokloUiMessage["parts"],
      };
    });
  }

  function personOf(scope: KokloTurnScope): KokloAgentPerson {
    return {
      userId: scope.userId,
      organizationId: scope.organizationId,
      request: null,
      ...(scope.sessionId ? { sessionId: scope.sessionId } : {}),
    };
  }

  /** The conversation as the model reads it: its history, with where the person is placed before their message. */
  async function modelInput(
    scope: KokloTurnScope,
    input: TurnInput & { readonly conversationId: string },
    tools: ReturnType<KokloAgentTools>,
  ): Promise<KokloUiMessage[]> {
    const stored = await messagesOf(input.conversationId);
    const history = historyOf(stored, new Set(Object.keys(tools)));
    const block = contextBlockOf({
      projectId: input.projectId,
      language: scope.locale,
      app: input.context?.app,
      route: input.context?.route,
      page: input.context?.page,
      version: input.context?.version,
    });
    const context: KokloUiMessage = {
      id: randomUUID(),
      role: "user",
      parts: [{ type: "text", text: block }],
    };
    return [...history.slice(0, -1), context, ...history.slice(-1)];
  }

  async function storeAnswer(
    scope: KokloTurnScope,
    input: TurnInput & { readonly conversationId: string },
    outcome: KokloTurnOutcome,
    turn: TurnModel,
  ): Promise<void> {
    const { parts } = outcome.message;
    const text = textOfParts(parts);
    if (text === "" && parts.every((part) => part.type === "step-start" || part.type === "text")) {
      return;
    }
    await insertMessages(scope, input, [
      { role: "assistant", content: text, parts: JSON.parse(JSON.stringify(parts)) as unknown },
    ]);
    await turn.count(outcome.usage);
  }

  return {
    /**
     * The first half of every turn, with no model run: the person's conversation (checked), the key guard (a message
     * holding an AI key is stored removed and answered, never sent anywhere), the organization's budget and key, and
     * the person's message stored.
     */
    async open(scope: KokloTurnScope, input: TurnInput): Promise<OpenedTurn> {
      if (input.conversationId !== undefined) {
        await ownConversation(scope, input.projectId, input.conversationId);
      }
      const say = translator.forLocale(scope.locale);
      const guarded = guardAgainstPastedKey(input.message);
      if (guarded.refused) {
        const notice = say(guarded.messageKey);
        const conversationId = await insertMessages(
          scope,
          input,
          [
            { role: "user", content: say(REDACTED_MESSAGE_KEY), redacted: true },
            { role: "assistant", content: notice },
          ],
          say(REDACTED_MESSAGE_KEY),
        );
        return {
          conversationId,
          refused: true,
          notice,
          messages: await messagesOf(conversationId),
        };
      }
      // Over budget or without a key: refused before the message is kept, so nothing half-done is left in the list.
      await modelOf(scope);
      const conversationId = await insertMessages(scope, input, [
        { role: "user", content: input.message },
      ]);
      return {
        conversationId,
        refused: false,
        notice: null,
        messages: await messagesOf(conversationId),
      };
    },

    /** Koklo's answer streamed in the UI message protocol, stored once it is complete or stopped. */
    async stream(
      scope: KokloTurnScope,
      input: TurnInput & { readonly conversationId: string },
      signal: AbortSignal,
    ): Promise<Response> {
      await ownConversation(scope, input.projectId, input.conversationId);
      const turn = await modelOf(scope);
      const tools = options.tools()(personOf(scope));
      const stream = await streamKokloTurn({
        model: turn.model,
        instructions: KOKLO_CONVERSATION_FRAME,
        tools,
        messages: await modelInput(scope, input, tools),
        abortSignal: signal,
        onFinish: (outcome) => storeAnswer(scope, input, outcome, turn),
      });
      return kokloTurnResponse(stream, {
        headers: { [CONVERSATION_HEADER]: input.conversationId },
      });
    },

    /** Koklo's own sentence for a refused message, as the one-message stream the screen reads. */
    refusalResponse(conversationId: string, notice: string): Response {
      return kokloTextResponse(notice, {
        headers: { [CONVERSATION_HEADER]: conversationId, [REFUSED_HEADER]: "1" },
      });
    },

    /** The whole answer, for callers that do not stream (`koklo.ask`). */
    async ask(
      scope: KokloTurnScope,
      input: TurnInput & { readonly conversationId: string },
    ): Promise<{ text: string; confirmations: unknown[] }> {
      const turn = await modelOf(scope);
      const tools = options.tools()(personOf(scope));
      const outcome = await generateKokloTurn({
        model: turn.model,
        instructions: KOKLO_CONVERSATION_FRAME,
        tools,
        messages: await modelInput(scope, input, tools),
        onFinish: (done) => storeAnswer(scope, input, done, turn),
      });
      const confirmations = outcome.message.parts.flatMap((part) => {
        const output = (part as { output?: { status?: string; card?: unknown } }).output;
        return output?.status === "confirmation" ? [output.card] : [];
      });
      return { text: textOfParts(outcome.message.parts), confirmations };
    },

    async listMessages(scope: KokloTurnScope, projectId: string, conversationId: string) {
      await ownConversation(scope, projectId, conversationId);
      return messagesOf(conversationId);
    },

    async listConversations(
      scope: KokloTurnScope,
      input: { projectId: string; before?: string | undefined; limit: number },
    ) {
      const cursor = parseCursor(input.before);
      const at = sql`date_trunc('milliseconds', ${coreAgentConversations.updatedAt})`;
      const rows = await db
        .select()
        .from(coreAgentConversations)
        .where(
          and(
            eq(coreAgentConversations.organizationId, scope.organizationId),
            eq(coreAgentConversations.projectId, input.projectId),
            eq(coreAgentConversations.userId, scope.userId),
            cursor
              ? sql`(${at}, ${coreAgentConversations.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(at), desc(coreAgentConversations.id))
        .limit(input.limit + 1);
      const page = rows.slice(0, input.limit);
      const last = page.at(-1);
      return {
        conversations: page.map((row) => ({
          id: row.id,
          title: row.title ?? "",
          context: (row.context as KokloContext | null) ?? null,
          updatedAt: row.updatedAt.toISOString(),
        })),
        nextBefore: rows.length > input.limit && last ? cursorOf(last.updatedAt, last.id) : null,
      };
    },
  };
}

export type KokloTurns = ReturnType<typeof createKokloTurns>;
