import type { AnyModule, AvailabilityStep } from "@koklo/kit";

/** Whether an event (`idea.published`) has happened in the project. */
export type Happened = (event: string) => boolean;

/**
 * The step a module's apps still wait for: the first of its `availableWhen` steps whose event has not happened
 * (KO-012). `undefined` means the apps are available: no condition, every step done, or no host information.
 */
export function pendingStep(
  module: AnyModule,
  happened: Happened | undefined,
): AvailabilityStep | undefined {
  if (!happened) return undefined;
  return module.availableWhen?.after.find((step) => !happened(step.event));
}
