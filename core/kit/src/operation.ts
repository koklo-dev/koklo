import { z } from "zod";
import type { OperationContext } from "./context.ts";
import { Invalid } from "./errors.ts";

/**
 * - `read`: changes nothing;
 * - `write`: changes data and leaves a log entry;
 * - `irreversible`: also requires a confirmation made by a person in Koklo, whatever the door (ADR 0005).
 */
export const OPERATION_EFFECTS = ["read", "write", "irreversible"] as const;
export type OperationEffect = (typeof OPERATION_EFFECTS)[number];

export interface OperationRunArgs<Input, Context = OperationContext> {
  /** The input, already parsed by the operation's `input` schema. */
  readonly input: Input;
  readonly ctx: Context;
}

/**
 * An operation as written by a module: `run` does not know which door (screen, MCP, agent) called it. The zod
 * schemas are kept as is so the doors derive typed routes, MCP tool schemas and agent tools from them.
 */
export interface OperationDefinition<
  Id extends string = string,
  Input extends z.ZodType = z.ZodType,
  Output extends z.ZodType = z.ZodType,
> {
  /** `module.verbNoun`, e.g. `tickets.move`. */
  readonly id: Id;
  /** One sentence, in English, shown to agents as the tool description. */
  readonly summary: string;
  /** `module.read`, `module.write` or `module.<action>`, declared by a module. */
  readonly permission: string;
  readonly input: Input;
  readonly output: Output;
  readonly effect: OperationEffect;
  // Method syntax on purpose: it keeps every concrete operation assignable to `AnyOperation`.
  run(args: OperationRunArgs<z.output<Input>>): Promise<z.input<Output>>;
}

export interface Operation<
  Id extends string = string,
  Input extends z.ZodType = z.ZodType,
  Output extends z.ZodType = z.ZodType,
> extends OperationDefinition<Id, Input, Output> {
  readonly kind: "operation";
}

export type AnyOperation = Operation<string, z.ZodType, z.ZodType>;

/** What a caller sends (before parsing): the type of a typed route's or tool's arguments. */
export type OperationInput<Op extends AnyOperation> = z.input<Op["input"]>;
/** What a caller receives (after parsing the output schema). */
export type OperationOutput<Op extends AnyOperation> = z.output<Op["output"]>;

export function defineOperation<
  const Id extends string,
  Input extends z.ZodType,
  Output extends z.ZodType,
>(definition: OperationDefinition<Id, Input, Output>): Operation<Id, Input, Output> {
  return Object.freeze({ ...definition, kind: "operation" as const });
}

/**
 * Runs an operation the way every door does: parse the input (malformed input becomes `Invalid`), run, parse the
 * output. Permission checks, scoping and the activity log are the platform's job (KO-003); this is the shared core,
 * also handy in module tests.
 */
export async function runOperation<Op extends AnyOperation>(
  operation: Op,
  rawInput: OperationInput<Op>,
  ctx: OperationContext,
): Promise<OperationOutput<Op>> {
  const parsed = await operation.input.safeParseAsync(rawInput);
  if (!parsed.success) {
    throw new Invalid({
      key: "kit.error.invalidInput",
      message: `Invalid input for ${operation.id}: ${z.prettifyError(parsed.error)}`,
      cause: parsed.error,
    });
  }
  const input = parsed.data;
  const output = await operation.run({ input, ctx });
  return (await operation.output.parseAsync(output)) as OperationOutput<Op>;
}
