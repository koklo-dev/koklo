import type { z } from "zod";
import type { OperationContext } from "./context.ts";
import type { OperationRunArgs } from "./operation.ts";

/** A background job run by the worker. Its context acts for the person who queued it, or as `system`. */
export interface JobDefinition<Id extends string = string, Input extends z.ZodType = z.ZodType> {
  /** `module.name`, e.g. `tickets.compare-screen`. */
  readonly id: Id;
  readonly summary: string;
  readonly input: Input;
  /** Cron expression for recurring jobs, evaluated in UTC unless the platform plans it per person (KO-023). */
  readonly schedule?: string;
  /** How many times a failed run is retried. */
  readonly retries?: number;
  run(args: OperationRunArgs<z.output<Input>, OperationContext>): Promise<void>;
}

export interface Job<Id extends string = string, Input extends z.ZodType = z.ZodType>
  extends JobDefinition<Id, Input> {
  readonly kind: "job";
}

export type AnyJob = Job<string, z.ZodType>;

export function defineJob<const Id extends string, Input extends z.ZodType>(
  definition: JobDefinition<Id, Input>,
): Job<Id, Input> {
  return Object.freeze({ ...definition, kind: "job" as const });
}
