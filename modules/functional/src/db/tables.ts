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
