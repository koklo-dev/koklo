import { randomUUID } from "node:crypto";
import type { KokloContext, KokloMessage } from "@koklo/contract";
import {
  coreAgentConfirmations,
  coreAgentConversations,
  coreAgentMessages,
  type Database,
  projects,
} from "@koklo/db";
import { type AiUsage, type LlmProvider, type LlmProviderId, llmCredential } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import { Invalid, NotFound, RateLimited, type Translator } from "@koklo/kit";
import {
  AiCapReachedError,
  AiNotConfiguredError,
  AiProviderRouter,
  assertWithinBudget,
  type CredentialLookup,
  cappedRouting,
  contextBlockOf,
  generateKokloTurn,
  guardAgainstPastedKey,
  KOKLO_CLIENT_FRAME,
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
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Limits } from "../limits/config.ts";
import { secondsToNextMonth } from "../limits/operation-limits.ts";
import type { RateLimitStore } from "../limits/rate-limit-store.ts";
import { logger } from "../logger.ts";
import type { ClientStanding, ClientStandingOf } from "./client-standing.ts";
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
  /** An agent token limited to one space: the turn and Koklo's own tools reach that space only (KO-004). */
  readonly onlySpaceId?: string | null | undefined;
}

/** What a client of the agency may write to Koklo in one message, and how much of the conversation Koklo rereads (KO-308). */
export const CLIENT_MESSAGE_MAX_LENGTH = 1000;
export const CLIENT_HISTORY_MESSAGES = 12;
/** Her turns stay short and cheap: a few steps, brief answers. */
export const CLIENT_TURN_LIMITS = { maxSteps: 4, maxOutputTokens: 700 } as const;

/** Streams one person may have open at the same time on this process; a third waits for one to end. */
export const CONCURRENT_STREAMS_PER_PERSON = 2;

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
  /**
   * Who is a client of the agency and what her Koklo may do (KO-308); read at each turn like the tools. Without it, every
   * person talks to the team's Koklo.
   */
  readonly standing?: (() => ClientStandingOf) | undefined;
  /** The clients' own share of messages, and the counters it lives in. */
  readonly clientMessages?:
    | (() => {
        readonly store: RateLimitStore;
        readonly limits: Pick<Limits, "clientMessages" | "clientMessagesDaily">;
      })
    | undefined;
}

export interface TurnInput {
  readonly projectId: string;
  readonly conversationId?: string | undefined;
  readonly message: string;
  readonly context?: KokloContext | undefined;
  /** The same message sent again after its answer failed: kept once if it is already the conversation's last. */
  readonly retry?: boolean | undefined;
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

type UiPart = KokloUiMessage["parts"][number];

const textOfParts = (parts: readonly unknown[]): string =>
  parts
    .flatMap((part) => {
      const item = part as { type?: string; text?: string };
      return item.type === "text" && typeof item.text === "string" ? [item.text] : [];
    })
    .join("");

/** Every string a value holds, with the names of its fields, the way a labelled secret (`api_key: …`) reads. */
function textOfValue(value: unknown, depth = 0): string {
  if (typeof value === "string") return value;
  if (depth > 12 || value === null || typeof value !== "object") return "";
  if (Array.isArray(value)) return value.map((item) => textOfValue(item, depth + 1)).join("\n");
  return Object.entries(value)
    .map(([name, item]) => `${name}: ${textOfValue(item, depth + 1)}`)
    .join("\n");
}

/** Does this value, a tool's input or output, a context field or a stored part, hold what looks like an AI key? */
const holdsKey = (value: unknown): boolean => guardAgainstPastedKey(textOfValue(value)).refused;

/**
 * The parts with every one that holds an AI key removed (ADR 0012): a text becomes the removal notice, a tool call
 * keeps its name and loses its input and output. Used before storing an answer and before replaying a history.
 */
function redactedParts(parts: readonly UiPart[], say: (key: string) => string): UiPart[] {
  return parts.map((part) => {
    if (!holdsKey(part)) return part;
    if (part.type === "text") return { ...part, text: say(REDACTED_MESSAGE_KEY) };
    if (part.type.startsWith("tool-") || part.type === "dynamic-tool") {
      return {
        ...part,
        state: "output-available",
        input: {},
        output: {
          status: "error",
          error: { code: "REDACTED", key: REDACTED_MESSAGE_KEY, params: {} },
          message: say(REDACTED_MESSAGE_KEY),
        },
      } as UiPart;
    }
    return { type: "text", text: say(REDACTED_MESSAGE_KEY) } as UiPart;
  });
}

/** What the person says about where they are, without the fields that hold an AI key. */
function cleanContext(context: KokloContext | undefined): KokloContext | undefined {
  if (!context) return context;
  const { page, version, ...rest } = context;
  return {
    ...rest,
    ...(page !== undefined && !holdsKey(page) ? { page } : {}),
    ...(version !== undefined && !holdsKey(version) ? { version } : {}),
  };
}

interface StoredCard {
  readonly confirmationId: string;
  readonly expiresAt?: string;
  status: string;
}

/** The confirmation card a stored tool part holds, if it does (the object itself, to be updated in place). */
function cardOf(part: unknown): StoredCard[] {
  const card = (part as { output?: { status?: string; card?: StoredCard } }).output;
  return card?.status === "confirmation" && typeof card.card?.confirmationId === "string"
    ? [card.card]
    : [];
}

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

  /** Whether the person is a client of the agency, with what her Koklo may do; null for the team's side. */
  async function standingOf(
    scope: KokloTurnScope,
    projectId: string,
  ): Promise<ClientStanding | null> {
    return (
      (await options.standing?.()(
        {
          organizationId: scope.organizationId,
          userId: scope.userId,
          onlySpaceId: scope.onlySpaceId,
        },
        projectId,
      )) ?? null
    );
  }

  /**
   * The model of a turn. A client is never told about keys or budgets: the agency's key pays, so when it is missing or
   * the month's budget is spent she is told that Koklo cannot answer and that she can write to the team instead.
   */
  async function modelFor(
    scope: KokloTurnScope,
    standing: ClientStanding | null,
  ): Promise<TurnModel> {
    try {
      return await modelOf(scope);
    } catch (error) {
      if (!standing) throw error;
      if (error instanceof AiCapReachedError) {
        throw new RateLimited({
          key: "kit.error.kokloClientRested",
          retryAfterSeconds: secondsToNextMonth(new Date()),
          message: "Monthly AI budget of the organization reached",
          cause: error,
        });
      }
      if (error instanceof Invalid) {
        throw new Invalid({
          key: "kit.error.kokloClientUnavailable",
          message: "No AI key is usable for this organization.",
          cause: error,
        });
      }
      throw error;
    }
  }

  /** A client's own share of messages (KO-308): too long, or too many in a short time or in a day. */
  async function checkClientShare(scope: KokloTurnScope, message: string): Promise<void> {
    if (message.length > CLIENT_MESSAGE_MAX_LENGTH) {
      throw new Invalid({
        key: "kit.error.kokloClientTooLong",
        message: "The message is too long",
      });
    }
    const shares = options.clientMessages?.();
    if (!shares) return;
    const who = `${scope.organizationId}:${scope.userId}`;
    for (const [name, rule] of [
      ["burst", shares.limits.clientMessages],
      ["day", shares.limits.clientMessagesDaily],
    ] as const) {
      const hit = await shares.store.hit(`koklo-client:${name}:${who}`, rule);
      if (!hit.allowed) {
        throw new RateLimited({
          key: "kit.error.kokloClientBusy",
          retryAfterSeconds: hit.retryAfterSeconds,
          message: "Too many messages from a client to Koklo",
        });
      }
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
            context: cleanContext(input.context) ?? null,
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
        .set({
          updatedAt: new Date(),
          ...(input.context ? { context: cleanContext(input.context) ?? null } : {}),
        })
        .where(eq(coreAgentConversations.id, conversationId));
      return conversationId;
    });
  }

  /** Is the person's message the last one stored in the conversation, as written? Then a retry does not add it again. */
  async function lastUserMessageIs(conversationId: string, message: string): Promise<boolean> {
    const [last] = await db
      .select({ role: coreAgentMessages.role, content: coreAgentMessages.content })
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, conversationId))
      .orderBy(desc(coreAgentMessages.seq))
      .limit(1);
    return last?.role === "user" && last.content === message.trim();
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
    return withDecisions(rows.map(viewOf));
  }

  /** A confirmation card is stored as it was asked (pending): the thread shows where the request stands now. */
  async function withDecisions(messages: KokloMessage[]): Promise<KokloMessage[]> {
    const cards = messages.flatMap((message) => message.parts.flatMap(cardOf));
    if (cards.length === 0) return messages;
    const rows = await db
      .select({ id: coreAgentConfirmations.id, status: coreAgentConfirmations.status })
      .from(coreAgentConfirmations)
      .where(
        inArray(
          coreAgentConfirmations.id,
          cards.map((card) => card.confirmationId),
        ),
      );
    const status = new Map(rows.map((row) => [row.id, row.status]));
    const now = Date.now();
    for (const card of cards) {
      const current = status.get(card.confirmationId);
      if (current === undefined) continue;
      card.status =
        current === "pending" && Date.parse(card.expiresAt ?? "") < now ? "expired" : current;
    }
    return messages;
  }

  /** The tools the stored parts may still mention: a part of a tool that no longer exists is dropped. */
  function historyOf(
    messages: readonly KokloMessage[],
    toolNames: ReadonlySet<string>,
    say: (key: string) => string,
  ) {
    return messages.map((message): KokloUiMessage => {
      const parts = redactedParts(
        message.parts.filter((part) => {
          const type = (part as { type?: string }).type ?? "";
          return !type.startsWith("tool-") || toolNames.has(type.slice("tool-".length));
        }) as UiPart[],
        say,
      );
      return {
        id: message.id,
        role: message.role,
        parts: (parts.length > 0
          ? parts
          : [{ type: "text", text: message.text }]) as KokloUiMessage["parts"],
      };
    });
  }

  function personOf(scope: KokloTurnScope, standing: ClientStanding | null): KokloAgentPerson {
    return {
      ...(standing ? { onlyOperations: standing.operations } : {}),
      userId: scope.userId,
      organizationId: scope.organizationId,
      request: null,
      ...(scope.sessionId ? { sessionId: scope.sessionId } : {}),
      ...(scope.onlySpaceId ? { onlySpaceId: scope.onlySpaceId } : {}),
    };
  }

  /** The conversation as the model reads it: its history, with where the person is placed before their message. */
  async function modelInput(
    scope: KokloTurnScope,
    input: TurnInput & { readonly conversationId: string },
    tools: ReturnType<KokloAgentTools>,
    standing: ClientStanding | null,
  ): Promise<KokloUiMessage[]> {
    const stored = await messagesOf(input.conversationId);
    const all = historyOf(stored, new Set(Object.keys(tools)), translator.forLocale(scope.locale));
    // A client's Koklo rereads only the end of the conversation: her share of the agency's key stays small.
    const history = standing ? all.slice(-CLIENT_HISTORY_MESSAGES) : all;
    const context = cleanContext(input.context);
    const block = contextBlockOf({
      projectId: input.projectId,
      language: scope.locale,
      app: context?.app,
      route: context?.route,
      page: context?.page,
      version: context?.version,
      ...(standing
        ? {
            client: {
              agency: standing.agency,
              project: standing.project,
              contact: standing.contact ?? undefined,
            },
          }
        : {}),
    });
    const placed: KokloUiMessage = {
      id: randomUUID(),
      role: "user",
      parts: [{ type: "text", text: block }],
    };
    return [...history.slice(0, -1), placed, ...history.slice(-1)];
  }

  /**
   * Stores the answer, apart from metering (`countStep` ran as each step finished). A part that holds an AI key, a
   * tool's output included, is stored removed (ADR 0012).
   */
  async function storeAnswer(
    scope: KokloTurnScope,
    input: TurnInput & { readonly conversationId: string },
    outcome: KokloTurnOutcome,
  ): Promise<void> {
    const parts = redactedParts(outcome.message.parts, translator.forLocale(scope.locale));
    const text = textOfParts(parts);
    if (text === "" && parts.every((part) => part.type === "step-start" || part.type === "text")) {
      return;
    }
    await insertMessages(scope, input, [
      { role: "assistant", content: text, parts: JSON.parse(JSON.stringify(parts)) as unknown },
    ]);
  }

  /** Meters one finished step; a failure to record it is logged and never breaks the answer. */
  function countStep(turn: TurnModel) {
    return async (usage: { readonly inputTokens: number; readonly outputTokens: number }) => {
      try {
        await turn.count(usage);
      } catch (error) {
        logger.error({ error: String(error) }, "The tokens of a Koklo turn could not be counted");
      }
    };
  }

  const running = new Map<string, number>();

  /** One of the person's stream slots, released once, whatever way the stream ends. */
  function takeStreamSlot(scope: KokloTurnScope): () => void {
    const key = `${scope.organizationId}:${scope.userId}`;
    const now = running.get(key) ?? 0;
    if (now >= CONCURRENT_STREAMS_PER_PERSON) {
      throw new RateLimited({
        retryAfterSeconds: 5,
        message: "Too many answers from Koklo at the same time",
      });
    }
    running.set(key, now + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (running.get(key) ?? 1) - 1;
      if (left <= 0) running.delete(key);
      else running.set(key, left);
    };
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
      const standing = await standingOf(scope, input.projectId);
      if (standing) await checkClientShare(scope, input.message);
      // Over budget or without a key: refused before the message is kept, so nothing half-done is left in the list.
      await modelFor(scope, standing);
      const again =
        input.retry === true &&
        input.conversationId !== undefined &&
        (await lastUserMessageIs(input.conversationId, input.message));
      const conversationId = await insertMessages(
        scope,
        input,
        again ? [] : [{ role: "user", content: input.message }],
      );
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
      const standing = await standingOf(scope, input.projectId);
      const turn = await modelFor(scope, standing);
      const release = takeStreamSlot(scope);
      try {
        const tools = options.tools()(personOf(scope, standing));
        signal.addEventListener("abort", release, { once: true });
        const stream = await streamKokloTurn({
          model: turn.model,
          instructions: standing ? KOKLO_CLIENT_FRAME : KOKLO_CONVERSATION_FRAME,
          tools,
          messages: await modelInput(scope, input, tools, standing),
          ...(standing ? { limits: CLIENT_TURN_LIMITS } : {}),
          abortSignal: signal,
          onStepUsage: countStep(turn),
          onFinish: async (outcome) => {
            try {
              await storeAnswer(scope, input, outcome);
            } finally {
              release();
            }
          },
        });
        return kokloTurnResponse(stream, {
          headers: { [CONVERSATION_HEADER]: input.conversationId },
        });
      } catch (error) {
        release();
        throw error;
      }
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
      const standing = await standingOf(scope, input.projectId);
      const turn = await modelFor(scope, standing);
      const tools = options.tools()(personOf(scope, standing));
      const outcome = await generateKokloTurn({
        model: turn.model,
        instructions: standing ? KOKLO_CLIENT_FRAME : KOKLO_CONVERSATION_FRAME,
        tools,
        messages: await modelInput(scope, input, tools, standing),
        ...(standing ? { limits: CLIENT_TURN_LIMITS } : {}),
        onStepUsage: countStep(turn),
        onFinish: (done) => storeAnswer(scope, input, done),
      });
      const parts = redactedParts(outcome.message.parts, translator.forLocale(scope.locale));
      const confirmations = parts.flatMap((part) => {
        const output = (part as { output?: { status?: string; card?: unknown } }).output;
        return output?.status === "confirmation" ? [output.card] : [];
      });
      return { text: textOfParts(parts), confirmations };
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
