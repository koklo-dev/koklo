import { z } from "zod";
import type { ReviewableDeliverable } from "./review.ts";

/**
 * The client's validation of a deliverable (KO-507): once a version is handed to her, she validates what a deliverable
 * holds, part by part (the Functional spec's groups). A module that records it declares `validation` in its definition,
 * with the read operation that says how far she got for a version. The Versions page ("Chez Marie") asks the declared
 * modules only, through the operations pipeline, so no module imports another.
 */
export interface ClientValidationParticipation {
  /** The deliverable she validates (`functional`). */
  readonly deliverable: ReviewableDeliverable;
  /** The module's own read operation, input `clientValidationProgressInput`, output `clientValidationProgressOutput`. */
  readonly progress: string;
}

export const clientValidationProgressInput = z.object({
  projectId: z.uuid(),
  /** `0.1.0` or `v0.1.0`; the version handed to the client when left out. */
  version: z.string().trim().max(32).optional(),
});

export const clientValidationProgressOutput = z.object({
  /** The version counted (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** The parts she validated for the version. */
  validated: z.number().int().min(0),
  /** The parts she has to validate for the version. */
  total: z.number().int().min(0),
});

export type ClientValidationProgress = z.output<typeof clientValidationProgressOutput>;
