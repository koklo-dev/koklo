/**
 * Normalized webhook payloads (provider-neutral). What the provider sends is reduced to what
 * the consumers read: no commit, author, email, message or sender appears in it,
 * so the stored payload carries no personal commit data.
 */

/** Actions of the `installation` event that are taken into account. */
export const INSTALLATION_WEBHOOK_ACTIONS = Object.freeze([
  "created",
  "deleted",
  "suspend",
  "unsuspend",
  "new_permissions_accepted",
] as const);

export type InstallationWebhookAction = (typeof INSTALLATION_WEBHOOK_ACTIONS)[number];

/** Owner account of an installation. */
export type WebhookAccount = {
  readonly externalId: string;
  readonly login: string;
  readonly kind: "user" | "organization";
};

export type PushWebhook = {
  readonly event: "push";
  readonly deliveryId: string;
  readonly installationId: string;
  readonly repositoryId: string;
  readonly ref: string;
  /** Name of the branch (after `refs/heads/`), `null` for a tag or another reference. */
  readonly branch: string | null;
  readonly before: string;
  readonly after: string;
  readonly created: boolean;
  readonly deleted: boolean;
  readonly forced: boolean;
};

export type InstallationWebhook = {
  readonly event: "installation";
  readonly deliveryId: string;
  readonly action: InstallationWebhookAction;
  readonly installationId: string;
  readonly account: WebhookAccount;
};

/** Minimal envelope of the other events: no body as long as no consumer reads it. */
export type OtherWebhook = {
  readonly event:
    | "pull_request"
    | "pull_request_review"
    | "check_suite"
    | "check_run"
    | "workflow_run"
    | "deployment_status";
  readonly deliveryId: string;
  readonly action: string | null;
  readonly installationId: string | null;
  readonly repositoryId: string | null;
};

export type NormalizedWebhook = PushWebhook | InstallationWebhook | OtherWebhook;

/** Payload of a queue job: the identifier of the delivery row, nothing else. */
export type WebhookDeliveryJob = { readonly deliveryId: string };

export const WEBHOOK_DELIVERY_QUEUE = "webhook-delivery";
export const WEBHOOK_PURGE_QUEUE = "webhook-purge";

/**
 * Serialization key of a delivery: one installation at a time, one push at a time per
 * repository and per reference (two pushes of the same branch do not run in parallel).
 */
export function webhookDeliverySingletonKey(webhook: PushWebhook | InstallationWebhook): string {
  return webhook.event === "installation"
    ? installationDeliveryKey(webhook.installationId)
    : pushDeliveryKey(webhook.repositoryId, webhook.ref);
}

/** Serialization keys from only the fields that compose them (reconciliation of a stored delivery). */
export const installationDeliveryKey = (installationId: string): string =>
  `installation:${installationId}`;
export const pushDeliveryKey = (repositoryId: string, ref: string): string =>
  `push:${repositoryId}:${ref}`;

/** Error codes of a failed delivery (closed list). */
export const WEBHOOK_DELIVERY_ERROR_CODES = Object.freeze([
  "invalid_payload",
  "unknown_installation",
  "unknown_repo",
  "repo_not_found",
  "provider_unavailable",
  "provider_auth_expired",
  "provider_rate_limited",
  "spec_too_large",
  "internal",
] as const);

export type WebhookDeliveryErrorCode = (typeof WEBHOOK_DELIVERY_ERROR_CODES)[number];

/** Retention of deliveries, in days. */
export const WEBHOOK_RETENTION_DAYS_DEFAULT = 30;
export const WEBHOOK_RETENTION_DAYS_MIN = 1;
export const WEBHOOK_RETENTION_DAYS_MAX = 365;

/** Maximum size of an accepted webhook body (5 MiB). */
export const WEBHOOK_MAX_BODY_BYTES = 5 * 1024 * 1024;
