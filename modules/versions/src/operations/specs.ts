import { DELIVERABLES, REVIEWABLE_DELIVERABLES, z } from "@koklo/kit";
import { VERSION_STATES, VERSION_STEPS } from "../domain/page.ts";
import { message } from "../messages.ts";

/**
 * The Versions module's operations (KO-506), without their `run`: they read and write the versions, their deliverables
 * and their submissions, core tables a module does not reach, so the API implements them
 * (`apps/api/src/operations/versions.ts`), like `framing.overview`.
 */

const VersionNumber = z.string().trim().max(32);

const input = z.object({
  projectId: z.uuid(),
  /** `0.1.0` or `v0.1.0`; the current version when left out. */
  version: VersionNumber.optional(),
});

/** The deliverables of the version's content: the framing folder's, Versions aside. */
const ContentDeliverable = z.enum(DELIVERABLES).exclude(["versions"]);

/**
 * A part of what the client receives, with its counts. Only parts with content are given: the Functional spec now; the
 * screens (sprints 7 and 8) and the agency's summaries (sprint 13) join with their deliverables.
 */
const Part = z.object({
  id: z.enum(["functional"]),
  groups: z.number().int(),
  features: z.number().int(),
});

/**
 * How far the client got with a part: KO-507 records her validations per group and fills `validated`; until then it is
 * 0 out of the groups she will validate.
 */
const Progress = z.object({
  part: z.enum(["functional"]),
  validated: z.number().int(),
  total: z.number().int(),
});

/**
 * A change the client asked for on the version (KO-508), as the deliverable that records it gives it: the part (and
 * item) it is about, her words, when, who asked, and the team's answer. `answerWith` is the operation that answers it
 * (the deliverable's own, `functional.answerChange`), null when the person may not answer or it was answered.
 */
const ChangeRequest = z.object({
  id: z.string(),
  deliverable: z.enum(REVIEWABLE_DELIVERABLES),
  /** The group it is about, by its title, and the feature she asked from, if any. */
  part: z.string(),
  item: z.string().nullable(),
  text: z.string(),
  at: z.string(),
  /** Who asked (a display name); null for a former member. */
  author: z.string().nullable(),
  answer: z.object({ text: z.string(), at: z.string(), by: z.string().nullable() }).nullable(),
  answerWith: z.string().nullable(),
});

export const getSpec = {
  id: "versions.get",
  summary:
    "Gives one version of a project (the current one unless `version` names another, such as 0.2.0): its title, goal and state, the project's other versions, its five steps (framing, validation, construction, acceptance, delivery) with the current one, its content (each deliverable with its state and counts), what the client will receive, whether it can be submitted to the client and what keeps it from it (`blockers`), the client who validates, and once submitted who submitted it, when, the note sent, whether the client may be reminded today, how far the client got, and the changes she asked for with the team's answers (`changes`, each with the operation that answers it).",
  permission: "versions.read",
  effect: "read",
  input,
  output: z.object({
    version: z.object({
      number: z.string(),
      title: z.string(),
      goal: z.string(),
      state: z.enum(VERSION_STATES),
    }),
    /** Every version of the project by number, for the window's sidebar; only the current one has its page for now. */
    versions: z.array(
      z.object({ number: z.string(), state: z.enum(VERSION_STATES), current: z.boolean() }),
    ),
    steps: z.array(
      z.object({ id: z.enum(VERSION_STEPS), state: z.enum(["done", "current", "todo"]) }),
    ),
    /** The framing's count: deliverables frozen out of those to freeze, and when the last one was frozen. */
    framing: z.object({
      frozen: z.number().int(),
      total: z.number().int(),
      frozenAt: z.string().nullable(),
    }),
    contents: z.array(
      z.object({
        deliverable: ContentDeliverable,
        state: z.enum(["todo", "in_progress", "frozen", "dismissed"]),
        /** What the frozen Functional spec holds; null for any other deliverable, or while it is not frozen. */
        counts: z
          .object({
            groups: z.number().int(),
            features: z.number().int(),
            criteria: z.number().int(),
          })
          .nullable(),
      }),
    ),
    /** What the client will receive: only the parts with content. */
    receives: z.array(Part),
    /** Why it cannot be submitted (`submitted`: it already was); empty when it can. */
    blockers: z.array(z.enum(["submitted", "notFrozen", "toReview", "reviewHidden", "noClient"])),
    /** Koklo's proposals still waiting in the Review for the version. */
    toReview: z.number().int(),
    /** The client account that validates (an arrived Client); null when the project has none. */
    client: z
      .object({ name: z.string(), firstName: z.string(), company: z.string().nullable() })
      .nullable(),
    /** The version as handed to the client; null before. */
    submission: z
      .object({
        at: z.string(),
        /** Who submitted it; null for a former member. */
        by: z.string().nullable(),
        note: z.string(),
        remindedAt: z.string().nullable(),
        /** False when an email already went to the client today: "Relancer" is refused until tomorrow. */
        remindable: z.boolean(),
      })
      .nullable(),
    progress: z.array(Progress),
    changes: z.array(ChangeRequest),
    /** Whether the person may submit and remind (`versions.manage`). */
    canManage: z.boolean(),
  }),
} as const;

export type VersionPage = z.infer<typeof getSpec.output>;

/** The note to the client, kept as typed (paragraphs included), at most a few lines. */
const Note = z
  .string()
  .max(2000)
  .transform((value) => value.replace(/[^\P{Cc}\n]+/gu, "").trim());

const submitted = z.object({
  /** `0.1.0`. */
  version: z.string(),
  state: z.enum(VERSION_STATES),
  /** When it was submitted, or the reminder sent (ISO instant). */
  at: z.string(),
});

export type VersionSent = z.infer<typeof submitted>;

export const submitSpec = {
  id: "versions.submit",
  summary:
    "Submits a version to the project's client to validate (the current one unless `version` names another): it moves to with_client and the client gets one email with the note and a link to her project. Refused while the Functional spec is not frozen for the version, while Koklo's proposals wait in the Review, when the project has no client account, or when it was already submitted.",
  permission: "versions.manage",
  effect: "irreversible",
  input: input.extend({ note: Note.default("") }),
  output: submitted,
  log: ({ output }: { output: VersionSent }) =>
    message("versions.log.submitted", { version: output.version }),
} as const;

export const remindSpec = {
  id: "versions.remind",
  summary:
    "Sends the client the email of a version waiting for her validation again (the current one unless `version` names another). Once a day at most, the submission's own email counted.",
  permission: "versions.manage",
  effect: "irreversible",
  input,
  output: submitted,
  log: ({ output }: { output: VersionSent }) =>
    message("versions.log.reminded", { version: output.version }),
} as const;
