import { type LanguageModel, stepCountIs, ToolLoopAgent } from "ai";
import type { LlmToolSet } from "./operation-tools.ts";

/** Steps one turn of the agent may take (a tool call and its follow-up each count): a loop never runs away. */
export const KOKLO_AGENT_MAX_STEPS = 8;

/**
 * The Koklo agent loop (KO-204): the AI SDK's `ToolLoopAgent` over the tools generated from operations (KO-005).
 * The instructions are the shared frame and the module's, already written by Koklo; the person's words reach the agent
 * as messages, never as instructions. Streaming and stopping belong to the conversation (KO-206).
 */
export function createKokloAgent(options: {
  readonly model: LanguageModel;
  readonly instructions: string;
  readonly tools: LlmToolSet;
  readonly maxSteps?: number;
}): ToolLoopAgent<never, LlmToolSet> {
  return new ToolLoopAgent({
    model: options.model,
    instructions: options.instructions,
    tools: options.tools,
    stopWhen: stepCountIs(options.maxSteps ?? KOKLO_AGENT_MAX_STEPS),
  }) as unknown as ToolLoopAgent<never, LlmToolSet>;
}
