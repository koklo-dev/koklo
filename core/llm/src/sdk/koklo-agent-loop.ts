import { revealTrusted, type Trusted } from "@koklo/domain";
import { type LanguageModel, stepCountIs, ToolLoopAgent } from "ai";
import type { LlmToolSet } from "./operation-tools.ts";

/** Steps one turn of the agent may take (a tool call and its follow-up each count): a loop never runs away. */
export const KOKLO_AGENT_MAX_STEPS = 8;

/**
 * What one model call may write when the caller sets nothing: an answer and the arguments of a tool call fit well
 * inside it. Without it the SDK asks for the model's whole output window (64k tokens and more), which some providers
 * count against the key's per-minute limit before anything is written.
 */
export const KOKLO_AGENT_MAX_OUTPUT_TOKENS = 16_000;

/**
 * The Koklo agent loop (KO-204): the AI SDK's `ToolLoopAgent` over the tools generated from operations (KO-005).
 * The instructions are the shared frame and the module's, already written by Koklo; the person's words reach the agent
 * as messages, never as instructions. Streaming and stopping belong to the conversation (KO-206).
 *
 * This loop does NOT run the pasted-key guard (ADR 0012): it only builds the agent. KO-206, which owns the entry of a
 * conversation turn, must call `guardAgainstPastedKey` on the person's message before `generate`/`stream`, and store
 * a refused message redacted, exactly as `runKokloTurn` does for the proposal run.
 */
export function createKokloAgent(options: {
  readonly model: LanguageModel;
  readonly instructions: Trusted;
  readonly tools: LlmToolSet;
  readonly maxSteps?: number;
  /** A ceiling on what one model call may write, for the sessions that must stay cheap (a client's, KO-308). */
  readonly maxOutputTokens?: number;
}): ToolLoopAgent<never, LlmToolSet> {
  return new ToolLoopAgent<never, LlmToolSet>({
    model: options.model,
    instructions: revealTrusted(options.instructions),
    tools: options.tools,
    stopWhen: stepCountIs(options.maxSteps ?? KOKLO_AGENT_MAX_STEPS),
    maxOutputTokens: options.maxOutputTokens ?? KOKLO_AGENT_MAX_OUTPUT_TOKENS,
  });
}
