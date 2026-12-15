/**
 * Creation of a project (TK-93, B301): the worker's pg-boss queue, states of the `project_creations` row
 * and failure codes shown on the screen. Rules shared by the API (which drops `{ creationId }` alone) and
 * the worker (which creates the spec repository). Pure, without I/O.
 */

/** The worker's pg-boss queue; the API drops `{ creationId }` alone in it, never a token or a name. */
export const PROJECT_CREATION_QUEUE = "project-creation";

/** Singleton key: a single run at a time per creation. */
export const projectCreationSingletonKey = (creationId: string): string => creationId;

export const PROJECT_CREATION_STATUSES = [
  "pending",
  "running",
  "succeeded",
  "failed",
  "skipped",
] as const;
export type ProjectCreationStatus = (typeof PROJECT_CREATION_STATUSES)[number];

/** Creation failure codes (closed list, never a raw message from the provider). */
export const PROJECT_CREATION_ERROR_CODES = [
  "no_account",
  "name_taken",
  "user_token_required",
  "auth_expired_user",
  "auth_expired_installation",
  "resource_not_accessible",
  "provider_unavailable",
  "rate_limited",
  "account_unavailable",
  "invalid_name",
  "forbidden",
  "unknown",
] as const;
export type ProjectCreationErrorCode = (typeof PROJECT_CREATION_ERROR_CODES)[number];

export const IDEA_TEMPLATE_KEYS = ["default", "empty"] as const;
export type IdeaTemplateKey = (typeof IDEA_TEMPLATE_KEYS)[number];

/** A creation that can no longer change state by itself: it is not retried, another one is opened. */
export const isSettledCreation = (status: ProjectCreationStatus): boolean =>
  status === "succeeded" || status === "failed" || status === "skipped";

/** Retrying only makes sense after a failure or an unrequested repository: never during or after a success. */
export const canRetryCreation = (status: ProjectCreationStatus): boolean =>
  status === "failed" || status === "skipped";

export type CreationStepKey = "project" | "idea" | "invitation" | "repo";
export type CreationStepState = "done" | "running" | "todo" | "error";
