import { type JSONSchema7, jsonSchema, type ToolSet, tool } from "ai";

/**
 * Operations as AI SDK tools (ADR 0011, KO-005). The AI SDK lives only in `@koklo/llm`: a caller (the API's Koklo
 * agent) describes its operations with plain data and one execute callback, and gets back a tool set ready for the
 * SDK's `generateText` or `streamText`. Nothing here knows the registry, the permissions or the pipeline: the callback
 * does, and whatever it returns is the tool's result.
 */

/** A JSON schema of type `object`: tools take objects. */
export type OperationToolInputSchema = { readonly type: "object" } & Readonly<
  Record<string, unknown>
>;

/** One operation as a model sees it, without any AI SDK type. */
export interface OperationToolDescriptor {
  /** The tool's name, unique in the set, e.g. `tickets_move`. */
  readonly name: string;
  /** The operation it stands for, e.g. `tickets.move`. */
  readonly operationId: string;
  /** What the model reads to choose the tool: the operation's summary. */
  readonly description: string;
  readonly inputSchema: OperationToolInputSchema;
  /** Kept as the tool's metadata, e.g. `read`, `write` or `irreversible`. */
  readonly effect: string;
}

/** A call the model made, as the execute callback receives it. */
export interface OperationToolCall {
  readonly name: string;
  readonly operationId: string;
  /** The arguments, as the model sent them (checked by the operation, not here). */
  readonly input: unknown;
}

export type ExecuteOperationTool = (call: OperationToolCall) => Promise<unknown>;

/** A tool set for the AI SDK; callers hand it to the conversation as is, without importing the SDK. */
export type LlmToolSet = ToolSet;

/** One AI SDK tool per descriptor, every call going through `execute`. */
export function operationToolsOf(
  descriptors: readonly OperationToolDescriptor[],
  execute: ExecuteOperationTool,
): LlmToolSet {
  const tools: ToolSet = {};
  for (const { name, operationId, description, inputSchema, effect } of descriptors) {
    if (Object.hasOwn(tools, name)) throw new Error(`Two operation tools are named ${name}.`);
    tools[name] = tool<unknown, unknown, Record<string, never>>({
      description,
      inputSchema: jsonSchema<unknown>(structuredClone(inputSchema) as JSONSchema7),
      metadata: { operationId, effect },
      execute: (input) => execute({ name, operationId, input }),
    });
  }
  return tools;
}
