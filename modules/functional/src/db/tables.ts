import { defineTable, integer, json, person, text, uuid } from "@koklo/kit";
import { RUN_MODES, RUN_STATUSES, type RunGroup } from "../domain/run.ts";

/**
 * One proposal run of Koklo (KO-405): what was asked, and where it stands. The features it writes are spec elements
 * like any other; this row only drives the progress shown, the retry and Koklo's message.
 */
export const functionalRuns = defineTable(
  "functional_runs",
  {
    projectId: uuid(),
    /** Who asked; null once the person was erased. */
    userId: person().optional(),
    mode: text(),
    status: text(),
    /** The person's line of guidance, as typed. */
    instruction: text(),
    /** The published version of the idea Koklo reads. */
    ideaVersion: integer(),
    /** The person's interface language (Koklo's messages) and the project's (the spec). */
    locale: text(),
    contentLocale: text(),
    /** `RunGroup[]`, once the list of groups is known. */
    groups: json<readonly RunGroup[]>().optional(),
    /** Titles Koklo left aside. */
    leftOut: json<readonly string[]>().optional(),
    /** The questions Koklo asked, and the person's answers. */
    questions: json<readonly string[]>().optional(),
    answers: json<readonly string[]>().optional(),
    /** The message key of what stopped a failed run. */
    errorKey: text().optional(),
    /** The conversation of the person's panel Koklo writes in. */
    conversationId: uuid().optional(),
  },
  {
    indexes: [{ columns: ["organizationId", "projectId", "createdAt"] }],
    checks: [
      { column: "mode", oneOf: RUN_MODES },
      { column: "status", oneOf: RUN_STATUSES },
    ],
  },
);

/**
 * The client's validation of a group of the Functional spec, for a version handed to her (KO-507): one row per version,
 * group and person. The row lives in the project's space; the client side reaches it only through the module's
 * operations, which name the organization and the project in every query.
 */
export const functionalValidations = defineTable(
  "functional_validations",
  {
    projectId: uuid(),
    /** The version she validated it for (`0.1.0`). */
    version: text(),
    /** The group's folder (`agenda-du-salon`). */
    groupId: text(),
    /** Who validated it; null once the person was erased (the validation stays, unsigned). */
    userId: person().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "version"] },
      { columns: ["projectId", "version", "groupId", "userId"], unique: true },
    ],
  },
);
