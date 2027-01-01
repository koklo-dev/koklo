import { deliverableMeasure, z } from "@koklo/kit";
import { FRAMING_DELIVERABLES } from "../domain/deliverables.ts";

/**
 * `framing.overview`, without its `run`: it reads the versions and their deliverables, which are core tables a module
 * does not reach, so the API implements it (`apps/api/src/operations/framing.ts`), like the versions operations.
 */
export const overviewSpec = {
  id: "framing.overview",
  summary:
    "Gives the framing of one version of a project (the current one unless `version` names another, such as 0.2.0): its eight deliverables (functional, data, architecture, technical, security, design, quality, versions), each todo, in_progress, frozen or dismissed (with who did it, when and why), the one Koklo suggests starting with, how many of Koklo's proposals are still to review (`toReview`), how many are frozen out of how many to freeze, whether the version is ready to submit to the client, and the features still to frame for it (`toFrame`).",
  permission: "framing.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    /** `0.2.0` or `v0.2.0`; the current version when left out. */
    version: z.string().trim().max(32).optional(),
  }),
  output: z.object({
    version: z.object({
      number: z.string(),
      state: z.string(),
      /** Signed by the client: its deliverables no longer change. */
      signed: z.boolean(),
    }),
    deliverables: z.array(
      z.object({
        id: z.enum(FRAMING_DELIVERABLES),
        state: z.enum(["todo", "in_progress", "frozen", "dismissed"]),
        suggested: z.boolean(),
        /**
         * What it holds for the version, counted (`6 tables · 31 champs`), as the module that writes it says (its
         * `framing` participation, KO-1302); left out for a deliverable that no module frames.
         */
        measures: z.array(deliverableMeasure).optional(),
        /** When it is frozen or set aside: who did it (null for a former member), when, and why it is set aside. */
        changed: z
          .object({ by: z.string().nullable(), at: z.string(), reason: z.string().nullable() })
          .optional(),
      }),
    ),
    frozen: z.number().int(),
    total: z.number().int(),
    submittable: z.boolean(),
    /** Whether the person may freeze and set aside (`framing.manage`). */
    canManage: z.boolean(),
    /** The first name of the project's client, to say who will validate; null when none is known. */
    client: z.string().nullable(),
    /**
     * The features Koklo proposed for the version that nobody reviewed yet (KO-504): while there are, Koklo suggests
     * the Review under the Functional spec, and freezing it is refused.
     */
    toReview: z.number().int(),
    /**
     * What the frozen Functional spec holds for the version (its groups are those of its features); null while it is not
     * frozen.
     */
    functional: z
      .object({ groups: z.number().int(), features: z.number().int(), criteria: z.number().int() })
      .nullable(),
    /**
     * The features planned for exactly this version while its Functional spec is neither frozen nor set aside, by number
     * (KO-603): what the team still frames for it, which "To decide" offers on the desktop that follows it.
     */
    toFrame: z.array(z.string()),
  }),
} as const;

export type FramingOverview = z.infer<typeof overviewSpec.output>;
