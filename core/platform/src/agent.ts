/**
 * What the Koklo agent's tools return (ADR 0005, KO-005), as its conversation reads them. Every tool is an operation
 * of the registry; its result is one of three things: the operation's output, a confirmation card for an irreversible
 * operation (nothing has happened yet), or a refusal with a message key. The conversation shows a card for the second
 * one, whose buttons call `agents.approveConfirmation` or `agents.denyConfirmation` on the screen door, as the person.
 */
import { z } from "zod";

/** The operations a confirmation card's buttons call, on the screen door, as the person (never as their agent). */
export const CONFIRMATION_CARD_ACTIONS = {
  approve: "agents.approveConfirmation",
  deny: "agents.denyConfirmation",
} as const;

/** An irreversible operation the Koklo agent asked for, waiting for its person's decision in the conversation. */
export const ConfirmationCard = z.object({
  type: z.literal("confirmation"),
  /** The request in `core_agent_confirmations`: the buttons send it as `confirmationId`. */
  confirmationId: z.uuid(),
  /** The operation that would run, e.g. `example.seal`. */
  operationId: z.string(),
  /** The operation's sentence, in English, as agents read it; the screen shows its own label for the operation. */
  summary: z.string(),
  /** Exactly what would be done: the agent's call, shown to the person as data. */
  input: z.unknown(),
  /**
   * Where the request stands. A call returns it `pending`; the server reads the current one when a conversation is
   * loaded, so a card keeps its decision after a reload. `expired`: nobody decided before `expiresAt`.
   */
  status: z.enum(["pending", "approved", "denied", "done", "failed", "expired"]),
  /** ISO 8601: when the request lapses if nobody decides. */
  expiresAt: z.iso.datetime({ offset: true }),
  /** The card's sentence, translated by the screen in the reader's language (ADR 0007). */
  messageKey: z.literal("kit.confirmation.card"),
  approve: z.literal(CONFIRMATION_CARD_ACTIONS.approve),
  deny: z.literal(CONFIRMATION_CARD_ACTIONS.deny),
});
export type ConfirmationCard = z.infer<typeof ConfirmationCard>;

/** A refusal, as on the other doors: the Kit error's code, message key and parameters. */
export const AgentToolError = z.object({
  code: z.string(),
  key: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type AgentToolError = z.infer<typeof AgentToolError>;

/**
 * The result of one Koklo agent tool call. `message` is for the model, in the person's language: what happened and
 * what to do next (wait for the person, ask someone else).
 */
export const AgentToolResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done"), output: z.unknown(), summary: z.string().optional() }),
  z.object({ status: z.literal("confirmation"), card: ConfirmationCard, message: z.string() }),
  z.object({
    status: z.literal("error"),
    error: AgentToolError,
    message: z.string(),
    summary: z.string().optional(),
  }),
]);
export type AgentToolResult = z.infer<typeof AgentToolResult>;

/** The card to show for a tool result, if it is a confirmation request; undefined for anything else. */
export function confirmationCardOf(result: unknown): ConfirmationCard | undefined {
  const parsed = AgentToolResult.safeParse(result);
  return parsed.success && parsed.data.status === "confirmation" ? parsed.data.card : undefined;
}
