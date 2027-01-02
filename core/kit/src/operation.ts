import { z } from "zod";
import type { Actor, MessageRef, OperationContext } from "./context.ts";
import { Forbidden, Invalid } from "./errors.ts";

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
  /** What the operation's `prepare` returned, when it has one (never set for an operation without). */
  readonly prepared?: unknown;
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
  /**
   * Work that must not hold the write's transaction (a slow call to a provider): it runs BEFORE the transaction opens,
   * with a read-only context, and its result reaches `run` as `prepared`. A write that waits on the network would
   * keep a pooled database connection for as long as the network takes.
   */
  prepare?(args: OperationRunArgs<z.output<Input>>): Promise<unknown>;
  /**
   * The activity log entry of a `write` or `irreversible` operation: a message key of the module and its parameters,
   * rendered in each reader's language (KO-024). Names and titles typed by people stay parameters. Returns null when
   * the call changed nothing and so says nothing (a refused key is not "saved").
   */
  log?(args: OperationLogArgs<z.output<Input>, z.output<Output>>): MessageRef | null;
  /**
   * For an operation called again and again by one person (an autosave): a log entry is not added when the same actor
   * already has one for the same operation, project and message in the last `logWindowMinutes` minutes. The writes
   * themselves are all kept (the spec's change log has them).
   */
  readonly logWindowMinutes?: number;
  /**
   * Koklo writes part of what this operation changes (KO-702, `design.proposeSystem`): its `prepare` may call
   * `askKoklo`. The platform hands Koklo's agent to it on the screen and MCP doors only. On Koklo's own door the
   * conversation is a model run already, so the agent proposes in its own words and passes them in the input; asking
   * Koklo there fails with `kit.error.agentNested` instead of nesting one run in another (ADR 0005).
   */
  readonly asksKoklo?: boolean;
  /**
   * A gesture that stays human whatever the role (KO-911): signing a version, freezing a deliverable, minting or
   * approving a token or a confirmation, reading a secret's value. An agent acting for its person is refused it on every
   * door (`kit.error.humanOnly`) and the MCP door does not list it; only the person, in Koklo, does it.
   */
  readonly humanOnly?: boolean;
}

export interface OperationLogArgs<Input, Output> {
  readonly input: Input;
  readonly output: Output;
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

/** The operation is a human gesture (KO-911): no agent runs it, whatever its person's role. */
export const isHumanOnly = (operation: AnyOperation): boolean => operation.humanOnly === true;

/**
 * Refuses a human-only operation to an agent acting for its person, whatever the person's role (KO-911), with
 * `kit.error.humanOnly`. A person, an app of the platform and the platform itself go on.
 */
export function refuseHumanOnly(operation: AnyOperation, actor: Actor): void {
  if (!isHumanOnly(operation) || actor.kind !== "agent") return;
  throw new Forbidden({
    key: "kit.error.humanOnly",
    message: `${operation.id} is human-only: no agent runs it`,
  });
}

/** Parses a caller's input the way every door does: malformed input becomes `Invalid`. */
export async function parseOperationInput<Op extends AnyOperation>(
  operation: Op,
  rawInput: OperationInput<Op>,
): Promise<z.output<Op["input"]>> {
  const parsed = await operation.input.safeParseAsync(rawInput);
  if (!parsed.success) {
    throw new Invalid({
      key: "kit.error.invalidInput",
      // Which fields were refused, by path (`client.email`), never their values: a screen puts each under its field.
      params: {
        fields: [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(","),
      },
      message: `Invalid input for ${operation.id}: ${z.prettifyError(parsed.error)}`,
      cause: parsed.error,
    });
  }
  return parsed.data as z.output<Op["input"]>;
}

/** Runs an operation on an already parsed input, then parses its output. */
export async function runParsedOperation<Op extends AnyOperation>(
  operation: Op,
  input: z.output<Op["input"]>,
  ctx: OperationContext,
  prepared?: unknown,
): Promise<OperationOutput<Op>> {
  const output = await operation.run({ input, ctx, prepared });
  return (await operation.output.parseAsync(output)) as OperationOutput<Op>;
}

/**
 * Runs an operation the way every door does: parse the input (malformed input becomes `Invalid`), run, parse the
 * output. Permission checks, scoping and the activity log are the platform's job (KO-003, KO-007); this is the shared
 * core, also handy in module tests.
 */
export async function runOperation<Op extends AnyOperation>(
  operation: Op,
  rawInput: OperationInput<Op>,
  ctx: OperationContext,
): Promise<OperationOutput<Op>> {
  return runParsedOperation(operation, await parseOperationInput(operation, rawInput), ctx);
}

/**
 * The activity log message of a write: the one the module gives, or the Kit's generic "Action in {module}" for an
 * operation that gives none (startup validation refuses that for modules).
 */
export function activityMessageOf<Op extends AnyOperation>(
  operation: Op,
  input: z.output<Op["input"]>,
  output: OperationOutput<Op>,
): MessageRef {
  const own = operation.log?.({ input, output });
  if (own) return own;
  return { key: "kit.message.missing", params: { module: operation.id.split(".")[0] ?? "" } };
}
