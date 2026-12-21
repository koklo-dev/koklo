import {
  type AgentToolResult,
  CONFIRMATION_CARD_ACTIONS,
  type ConfirmationCard,
} from "@koklo/contract/agent";
import {
  isKitError,
  isProposalOperation,
  type RequestPreferences,
  type Translator,
} from "@koklo/kit";
import { type LlmToolSet, type OperationToolDescriptor, operationToolsOf } from "@koklo/llm";
import { logger } from "../logger.ts";
import {
  ConfirmationPending,
  KOKLO_AGENT_ID,
  type OperationInvoker,
  type OperationSession,
} from "../operations/invoke.ts";
import type { OperationRegistry, RegisteredOperation } from "../operations/registry.ts";
import { operationInputOf, toolInputOf } from "../operations/tool-input.ts";
import type { PreferencesResolver } from "../preferences.ts";
import { isNestedAgentOperation } from "./operations.ts";

/**
 * The Koklo agent's door (ADR 0005, KO-005): every operation of the registry is a tool, named like its MCP tool
 * (`tickets.move` → `tickets_move`), described by the operation's summary, with the same input schema. Nothing else
 * becomes a tool: a module gives the agent an operation, never a tool of its own. Every call goes through the shared
 * pipeline with door `agent`, for the person talking to Koklo and with that person's permissions, never more.
 *
 * The AI SDK stays in `@koklo/llm` (ADR 0011): this door hands it plain descriptors of the operations and one execute
 * callback, and gets back the tool set the conversation gives the model.
 *
 * One exception, on purpose (KO-208): a module's `<module>.propose` is not a tool. It runs a model, and the Koklo agent
 * is one already: offering it would nest a model run inside another (twice the cost, a loop in the making). The agent
 * proposes in its own conversation, and calls the module's normal operations to do what a card would. The screen and
 * MCP serve it; the invoker refuses it on the `agent` door.
 *
 * An irreversible operation does not run: the call stores a confirmation request (the same gate as MCP's, KO-004) and
 * returns a confirmation card that the conversation shows. Once the person approves it, the agent's next identical call
 * runs the operation, once.
 */

/** The person talking to Koklo, as the conversation knows them (from their session on the screen). */
export interface KokloAgentPerson {
  readonly userId: string;
  /** The active organization; null for someone who has none yet. */
  readonly organizationId: string | null;
  /** What the person's browser says (`requestPreferencesOf`), for what she has not set (KO-022). */
  readonly request: RequestPreferences | null;
  /** The browser session the person is chatting from; the only one her picks of an organization change. */
  readonly sessionId?: string;
  /** The only space the person's token reaches, when the conversation was started over MCP with a limited token. */
  readonly onlySpaceId?: string;
  /**
   * The only operations that become tools, when the person is a client of the agency (KO-308): the ones her role holds
   * on her project. The server sets it from her standing; the model and the screen never do.
   */
  readonly onlyOperations?: ReadonlySet<string>;
  /**
   * The only project a client's tools work on: the conversation's. The model never names a project (the schema it sees has
   * no `projectId`) and a call that names another is refused. Set by the server with `onlyOperations`.
   */
  readonly onlyProjectId?: string;
  /** The conversation this person is talking in: the confirmations it asks for belong to it alone. */
  readonly conversationId?: string;
}

/**
 * The Koklo agent acts for its person: an `agent` actor, so every log entry says "Léa, through her agent", in her
 * language and time zone, read at each call so that a change applies at once (KO-022).
 */
export async function kokloAgentSessionOf(
  person: KokloAgentPerson,
  preferences: PreferencesResolver,
): Promise<OperationSession> {
  const { userId, organizationId } = person;
  return {
    actor: { kind: "agent", userId, agentId: KOKLO_AGENT_ID },
    organizationId,
    ...(await preferences({ userId, organizationId }, person.request)),
    ...(person.sessionId ? { sessionId: person.sessionId } : {}),
    ...(person.onlySpaceId ? { onlySpaceId: person.onlySpaceId } : {}),
    ...(person.conversationId ? { conversationId: person.conversationId } : {}),
  };
}

export interface KokloAgentToolsOptions {
  readonly registry: OperationRegistry;
  readonly invoker: OperationInvoker;
  /** For the messages the model reads, in the person's language. */
  readonly translator: Translator;
  /** The person's language and time zone, as on the other doors (KO-022). */
  readonly preferences: PreferencesResolver;
}

/** The Koklo agent's tools for one person; the same names and schemas for everyone (ADR 0005). */
export type KokloAgentTools = (person: KokloAgentPerson) => LlmToolSet;

const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null));

function cardOf(entry: RegisteredOperation, input: unknown, pending: ConfirmationPending) {
  const card: ConfirmationCard = {
    type: "confirmation",
    confirmationId: pending.confirmationId,
    operationId: entry.operation.id,
    summary: entry.operation.summary,
    input: asJson(input),
    status: "pending",
    expiresAt: pending.expiresAt.toISOString(),
    messageKey: "kit.confirmation.card",
    ...CONFIRMATION_CARD_ACTIONS,
  };
  return card;
}

/**
 * A call that did not give an output, as the model reads it. Anything but a confirmation or a Kit error is logged here
 * and reaches the model as a generic error, without details.
 */
function notDone(
  error: unknown,
  entry: RegisteredOperation,
  input: unknown,
  t: ReturnType<Translator["forLocale"]>,
): AgentToolResult {
  if (error instanceof ConfirmationPending) {
    return {
      status: "confirmation",
      card: cardOf(entry, input, error),
      message: t(error.messageKey),
    };
  }
  if (isKitError(error)) {
    return {
      status: "error",
      error: { code: error.code, key: error.messageKey, params: { ...error.params } },
      message: t(error.messageKey, error.params),
      summary: entry.operation.summary,
    };
  }
  logger.error(
    { operation: entry.operation.id, door: "agent", error: String(error) },
    "operation failed",
  );
  const key = "kit.error.unexpected";
  return {
    status: "error",
    error: { code: "INTERNAL", key, params: {} },
    message: t(key),
    summary: entry.operation.summary,
  };
}

/** The tools of the Koklo agent, generated from the registry and nothing else. */
export function kokloAgentToolsOf({
  registry,
  invoker,
  translator,
  preferences,
}: KokloAgentToolsOptions): KokloAgentTools {
  const described = new Map(
    registry.operations
      .filter(
        (entry) =>
          !isProposalOperation(entry.operation) && !isNestedAgentOperation(entry.operation),
      )
      .map((entry) => [entry.tool, { entry, input: toolInputOf(entry.operation) }]),
  );
  const descriptors: OperationToolDescriptor[] = [...described.values()].map(
    ({ entry, input }) => ({
      name: entry.tool,
      operationId: entry.operation.id,
      description: entry.operation.summary,
      inputSchema: input.schema,
      effect: entry.operation.effect,
    }),
  );
  return (person) => {
    const { onlyOperations, onlyProjectId } = person;
    const allowed = onlyOperations
      ? descriptors.filter((descriptor) => onlyOperations.has(descriptor.operationId))
      : descriptors;
    return operationToolsOf(
      onlyProjectId ? allowed.map(withoutProject) : allowed,
      async (call): Promise<AgentToolResult> => {
        const found = described.get(call.name);
        if (!found || (onlyOperations && !onlyOperations.has(found.entry.operation.id))) {
          throw new Error(`Unknown Koklo agent tool ${call.name}.`);
        }
        const { entry, input } = found;
        const session = await kokloAgentSessionOf(person, preferences);
        const t = translator.forLocale(session.locale);
        const pinned =
          onlyProjectId && hasProject(input.schema)
            ? pinnedTo(onlyProjectId, call.input)
            : undefined;
        if (pinned === null) {
          // The call names another project than the conversation's: it does not exist for her.
          const key = "kit.error.notFound";
          return {
            status: "error",
            error: { code: "NOT_FOUND", key, params: {} },
            message: t(key),
            summary: entry.operation.summary,
          };
        }
        const operationInput = operationInputOf(input, pinned ?? call.input);
        try {
          const output = await invoker.invoke("agent", entry.operation.id, operationInput, session);
          // Dates and other values become JSON, as on the other doors.
          return { status: "done", output: asJson(output), summary: entry.operation.summary };
        } catch (error) {
          return notDone(error, entry, operationInput, t);
        }
      },
    );
  };
}

const hasProject = (schema: object): boolean => {
  const { properties } = schema as { properties?: unknown };
  return typeof properties === "object" && properties !== null && "projectId" in properties;
};

/** The descriptor as a client's model sees it: the project is the conversation's, so the schema does not ask for it. */
function withoutProject(descriptor: OperationToolDescriptor): OperationToolDescriptor {
  const schema = descriptor.inputSchema as {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  if (!schema.properties || !hasProject(schema)) return descriptor;
  const { projectId: _project, ...properties } = schema.properties;
  return {
    ...descriptor,
    inputSchema: {
      ...schema,
      properties,
      required: (schema.required ?? []).filter((name) => name !== "projectId"),
    } as unknown as OperationToolDescriptor["inputSchema"],
  };
}

/**
 * The arguments of a client's call with the conversation's project in place of whatever the model wrote: null when
 * the model named a different project, which is refused.
 */
function pinnedTo(projectId: string, args: unknown): Record<string, unknown> | null {
  const given = typeof args === "object" && args !== null ? (args as Record<string, unknown>) : {};
  if (given.projectId !== undefined && given.projectId !== projectId) return null;
  return { ...given, projectId };
}
