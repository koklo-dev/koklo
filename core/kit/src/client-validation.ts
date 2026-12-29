import { z } from "zod";
import type { ReviewableDeliverable } from "./review.ts";

/**
 * The client's validation of a deliverable (KO-507): once a version is handed to her, she validates what a deliverable
 * holds, part by part (the Functional spec's groups), or asks for a change on a part, which the team answers (KO-508). A
 * module that records it declares `validation` in its definition, with the read operation that says how far she got for
 * a version and, when she can ask for changes, the read that lists them and the operation that answers one. The
 * Versions page ("Chez Marie") asks the declared modules only, through the operations pipeline, so no module imports
 * another.
 */
export interface ClientValidationParticipation {
  /** The deliverable she validates (`functional`). */
  readonly deliverable: ReviewableDeliverable;
  /** The module's own read operation, input `clientValidationProgressInput`, output `clientValidationProgressOutput`. */
  readonly progress: string;
  /** The read of her change requests for a version (KO-508), input `clientChangesInput`, output `clientChangesOutput`. */
  readonly changes?: string;
  /** The team's answer to one of them (KO-508), input `clientChangeAnswerInput`; it tells her, so it is irreversible. */
  readonly answerChange?: string;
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

/** The longest change request or answer, in characters: a few paragraphs, not a document. */
export const MAX_CLIENT_CHANGE_LENGTH = 2000;

export const clientChangesInput = clientValidationProgressInput;

/** One change the client asked for, as both sides read it: her words and the team's answer, names only, no address. */
export const clientChange = z.object({
  id: z.uuid(),
  /** The part it is about (a group of the Functional spec), by its id and title. */
  part: z.object({ id: z.string(), title: z.string() }),
  /** The item of the part she asked from (a feature), by its title as she read it; null when about the whole part. */
  item: z.string().nullable(),
  text: z.string(),
  at: z.string(),
  /** Who asked (a display name); null for a former member or a person with no name. */
  author: z.string().nullable(),
  /** Asked by the caller. */
  mine: z.boolean(),
  answer: z
    .object({
      text: z.string(),
      at: z.string(),
      /** Who answered (a display name); null for a former member or a person with no name. */
      by: z.string().nullable(),
    })
    .nullable(),
  /** The version the team planned the change in with its answer (`0.2.0`, KO-607); null when not planned that way. */
  plannedIn: z.string().nullable(),
});

export type ClientChange = z.output<typeof clientChange>;

export const clientChangesOutput = z.object({
  /** The version read (`0.1.0`); null when none was handed to the client. */
  version: z.string().nullable(),
  /** Oldest first. */
  changes: z.array(clientChange),
  /** The caller may answer them (the team). */
  canAnswer: z.boolean(),
});

export type ClientChanges = z.output<typeof clientChangesOutput>;

export const clientChangeAnswerInput = z.object({
  projectId: z.uuid(),
  id: z.uuid(),
  text: z.string().max(MAX_CLIENT_CHANGE_LENGTH),
  /**
   * Plans the change with the answer (KO-607): in `version` (`0.2.0`, an unsigned version above the one she asked on),
   * as a modification of `item` (an element of the part, such as `F-020`; the one she asked from when left out), or as a
   * new element of the part when she asked about the whole part and no item is given.
   */
  planIn: z
    .object({
      version: z.string().trim().max(32),
      item: z.string().trim().min(1).max(80).optional(),
    })
    .optional(),
});
