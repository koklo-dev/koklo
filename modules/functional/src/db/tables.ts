import { defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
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

/**
 * A change the client asked for on a group of the Functional spec, or on one of its features, for a version handed to
 * her, and the team's answer (KO-508): one row per request, answered once; she asks again with a new row. Like the
 * validations, the row lives in the project's space and the client side reaches it only through the module's
 * operations, which name the organization and the project in every query.
 */
export const functionalChangeRequests = defineTable(
  "functional_change_requests",
  {
    projectId: uuid(),
    /** The version she asked it on (`0.1.0`). */
    version: text(),
    /** The group's folder (`rappels`). */
    groupId: text(),
    /** The feature she asked from, by its number and its title as she read it; null for the whole group. */
    featureId: text().optional(),
    featureTitle: text().optional(),
    /** Who asked; her rows go with her when she is erased. */
    userId: person().optional(),
    /** Her words, plain text. */
    text: text(),
    /** The team's answer, who wrote it (null once erased) and when; null while unanswered. */
    answer: text().optional(),
    answeredByUserId: person().optional(),
    answeredAt: timestamp().optional(),
    /**
     * Where the answer planned the change (KO-607): the version (`0.2.0`) and the feature written for it, a planned
     * modification or a new feature; null while not planned that way.
     */
    plannedVersion: text().optional(),
    plannedFeatureId: text().optional(),
    /**
     * Where she asked it (KO-1007): on the Functional spec handed to her (`validation`), or while trying the built
     * version (`acceptance`: a return the team classified as a change request).
     */
    origin: text().default("validation"),
  },
  {
    indexes: [{ columns: ["organizationId", "projectId", "version", "groupId"] }],
    checks: [{ column: "origin", oneOf: ["validation", "acceptance"] }],
  },
);

/**
 * The client's validation of one feature of a version handed to her after a signed one (KO-608, ADR 0003): bound to the
 * feature, the version and the fingerprint of the feature's content in that version. A feature validated once and
 * unchanged since stays validated in the versions after it; a change to its content needs her validation again. Like
 * the group validations, the row lives in the project's space and the client side reaches it only through the module's
 * operations.
 */
export const functionalFeatureValidations = defineTable(
  "functional_feature_validations",
  {
    projectId: uuid(),
    /** The version she validated it in (`0.2.0`). */
    version: text(),
    /** The feature's number (`F-020`): never shown to her. */
    featureId: text(),
    /** The group it was in when she validated it (`rappels`). */
    groupId: text(),
    /** The fingerprint of the feature's content she read (`fingerprintOf`). */
    fingerprint: text(),
    /** Who validated it; null once the person was erased (the validation stays, unsigned). */
    userId: person().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "featureId"] },
      { columns: ["projectId", "version", "featureId", "fingerprint"], unique: true },
    ],
  },
);
