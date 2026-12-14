import { type AnyOperation, z } from "@koklo/kit";

/** A JSON schema of type `object`: what both agent doors (MCP and the Koklo agent) give a model as a tool's input. */
export type ToolInputSchema = { readonly type: "object" } & Record<string, unknown>;

export interface ToolInput {
  readonly schema: ToolInputSchema;
  /** True when the operation's input is not an object: the tool takes it as `{ input }`. */
  readonly wrapped: boolean;
}

/**
 * The JSON schema of what a caller sends to an operation's tool (zod 4's `toJSONSchema`, input side), as an object:
 * tools take objects. MCP (KO-004) and the Koklo agent (KO-005) derive their tools from it, so both describe an
 * operation the same way.
 */
export function toolInputOf(operation: AnyOperation): ToolInput {
  const { $schema: _dialect, ...json } = z.toJSONSchema(operation.input, {
    io: "input",
    unrepresentable: "any",
  }) as Record<string, unknown>;
  if (json.type === "object") return { schema: json as ToolInputSchema, wrapped: false };
  return {
    schema: { type: "object", properties: { input: json }, required: ["input"] },
    wrapped: true,
  };
}

/** The operation's input from a tool's arguments: unwrapped when the tool took it as `{ input }`. */
export function operationInputOf(tool: ToolInput, args: unknown): unknown {
  if (!tool.wrapped) return args ?? {};
  return typeof args === "object" && args !== null
    ? (args as { input?: unknown }).input
    : undefined;
}
