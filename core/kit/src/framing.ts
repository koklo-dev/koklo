import { z } from "zod";
import type { OperationContext } from "./context.ts";
import { DELIVERABLE_UNITS } from "./deliverables.ts";
import { defineOperation, type Operation, type OperationRunArgs } from "./operation.ts";
import type { ReviewableDeliverable } from "./review.ts";

/**
 * The Framing folder (KO-402, KO-1302): each deliverable of a version is to do, in progress, frozen or set aside. A module
 * whose deliverable is framed there declares `framing` in its definition, with the read that says where its deliverable
 * stands for a version: whether it holds anything, how many items, how many still to review, whether Koklo is writing it,
 * and what it holds counted in words (`6 tables · 31 champs`). The folder, the freeze and the Versions page ask the
 * declared modules only, through the operations pipeline, so a deliverable is framed without Framing or Versions
 * changing. `defineDeliverable` makes this read for the engine's deliverables.
 */
export const FRAMING_STATE_OPERATION_NAME = "framingState";

export interface FramingParticipation {
  /** The deliverable of the framing folder the module writes (`data`). */
  readonly deliverable: ReviewableDeliverable;
  /** The module's own read operation, made with `defineFramingState`. */
  readonly state: string;
  /**
   * The item kinds it plans in versions, and where each item opens in the module's `app` (`/tables/{group}/{key}`, the
   * group `-` for an item in none, KO-1306): the Versions page lists them among a version's elements (KO-602), without
   * importing the module.
   */
  readonly items?: readonly { readonly kind: string; readonly open: string }[];
  /** The app its items open in; the module's id by default. */
  readonly app?: string;
}

export const framingStateInput = z.object({
  projectId: z.uuid(),
  /** `0.1.0` or `v0.1.0`: the version the folder shows. */
  version: z.string().trim().max(32),
});

/** A count of what a deliverable holds, in one of the Kit's words: `{ unit: "table", count: 6 }`. */
export const deliverableMeasure = z.object({
  unit: z.enum(DELIVERABLE_UNITS),
  count: z.number().int().min(0),
});
export type DeliverableMeasure = z.output<typeof deliverableMeasure>;

export const framingStateOutput = z.object({
  /** The version read (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** It holds something for the version (an item, or a group before any item): the folder says `en cours`. */
  started: z.boolean(),
  /** Its items planned for the version: freezing needs at least one, setting aside needs none. */
  items: z.number().int().min(0),
  /** Of them, what Koklo proposed and nobody reviewed yet: freezing is refused while there are. */
  toReview: z.number().int().min(0),
  /** Koklo is writing it now: freezing and setting aside are refused until it is done. */
  writing: z.boolean(),
  /** What it holds for the version, counted (`6 tables`, `31 champs`), in the order to say them. */
  measures: z.array(deliverableMeasure),
});

export type FramingStateInput = z.output<typeof framingStateInput>;
export type FramingState = z.output<typeof framingStateOutput>;

export interface FramingStateDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  /** Usually `<module>.read`. */
  readonly permission: string;
  readonly summary?: string;
  run(
    args: OperationRunArgs<FramingStateInput, OperationContext>,
  ): Promise<z.input<typeof framingStateOutput>>;
}

/** The `<module>.framingState` operation: a read with the shared input and output, so the Framing folder can call it. */
export function defineFramingState<const ModuleId extends string>(
  definition: FramingStateDefinition<ModuleId>,
): Operation<
  `${ModuleId}.${typeof FRAMING_STATE_OPERATION_NAME}`,
  typeof framingStateInput,
  typeof framingStateOutput
> {
  return defineOperation({
    id: `${definition.module}.${FRAMING_STATE_OPERATION_NAME}` as const,
    summary:
      definition.summary ??
      `Says where the ${definition.module} deliverable stands for one version of a project: whether it holds anything, how many items, how many still to review, whether Koklo is writing it, and what it holds counted.`,
    permission: definition.permission,
    input: framingStateInput,
    output: framingStateOutput,
    effect: "read",
    run: definition.run,
  });
}

interface DeclaredOperation {
  readonly id: string;
  readonly effect: string;
  readonly input: unknown;
  readonly output: unknown;
}

/** A module's `framing` names its own read, made with `defineFramingState`. */
export function framingIssues(module: {
  readonly id: string;
  readonly framing?: { readonly state: string } | undefined;
  readonly operations: readonly DeclaredOperation[];
}): string[] {
  const { framing } = module;
  if (framing === undefined) return [];
  const op = module.operations.find((item) => item.id === framing.state);
  if (op === undefined) {
    return [
      `Module ${module.id} takes part in the framing with ${framing.state}, which is not one of its operations.`,
    ];
  }
  if (op.effect === "read" && op.input === framingStateInput && op.output === framingStateOutput) {
    return [];
  }
  return [
    `Operation ${op.id} says where the deliverable stands for the framing: declare it with defineFramingState({ module, permission, run }).`,
  ];
}

/** Two enabled modules cannot both answer for one deliverable of the folder. */
export function framingDuplicateIssues(
  modules: readonly { readonly id: string; readonly framing?: { readonly deliverable: string } }[],
): string[] {
  const seen = new Map<string, string>();
  const issues: string[] = [];
  for (const module of modules) {
    const deliverable = module.framing?.deliverable;
    if (deliverable === undefined) continue;
    const first = seen.get(deliverable);
    if (first === undefined) seen.set(deliverable, module.id);
    else
      issues.push(
        `Modules ${first} and ${module.id} both take part in the framing for the deliverable ${deliverable}.`,
      );
  }
  return issues;
}
