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

/**
 * The repository a pull request or check event is about: its id and its full name (`acme/portail`), the way a project
 * names its repository. The owner's login is the only account name it carries.
 */
export type WebhookRepository = {
  readonly id: string;
  readonly fullName: string;
};

/**
 * Who acted on GitHub, by login only: a person, or a bot or an app (`dependabot[bot]`, a GitHub App), whose approval is
 * not a human review (KO-907).
 */
export type WebhookActor = {
  readonly login: string;
  readonly bot: boolean;
};

/** A pull request as the tickets read it (KO-907): no body, no commit message, no author beyond the login. */
export type WebhookPullRequest = {
  readonly number: number;
  readonly title: string;
  readonly headBranch: string;
  readonly headSha: string;
  readonly base: string;
  readonly state: "open" | "closed";
  readonly merged: boolean;
  readonly author: WebhookActor | null;
};

export type PullRequestWebhook = {
  readonly event: "pull_request";
  readonly deliveryId: string;
  readonly action: string | null;
  readonly installationId: string | null;
  readonly repository: WebhookRepository;
  readonly pullRequest: WebhookPullRequest;
};

/** Review states GitHub sends, lower case. */
export const WEBHOOK_REVIEW_STATES = Object.freeze([
  "approved",
  "changes_requested",
  "commented",
  "dismissed",
] as const);

export type WebhookReviewState = (typeof WEBHOOK_REVIEW_STATES)[number];

export type PullRequestReviewWebhook = {
  readonly event: "pull_request_review";
  readonly deliveryId: string;
  readonly action: string | null;
  readonly installationId: string | null;
  readonly repository: WebhookRepository;
  readonly pullRequest: Pick<WebhookPullRequest, "number" | "title" | "headBranch">;
  readonly review: {
    readonly state: WebhookReviewState;
    readonly reviewer: WebhookActor;
    /** The commit reviewed; null when GitHub does not say. */
    readonly commitSha: string | null;
  };
};

/**
 * A check run, or a check suite named by its app, on a head commit (KO-907): its name, status and conclusion, and the
 * numbers of the pull requests of the same repository GitHub links it to.
 */
export type CheckWebhook = {
  readonly event: "check_run" | "check_suite";
  readonly deliveryId: string;
  readonly action: string | null;
  readonly installationId: string | null;
  readonly repository: WebhookRepository;
  readonly check: {
    readonly name: string;
    readonly headSha: string;
    /** `queued`, `in_progress`, `completed`… as GitHub says it. */
    readonly status: string;
    /** `success`, `failure`, `neutral`, `skipped`…; null until completed. */
    readonly conclusion: string | null;
    /** The app that runs it (`github-actions`, `koklo`); null when GitHub does not say. */
    readonly app: string | null;
  };
  readonly pullRequests: readonly number[];
};

/** Minimal envelope of the other events: no body as long as no consumer reads it. */
export type OtherWebhook = {
  readonly event: "workflow_run" | "deployment_status";
  readonly deliveryId: string;
  readonly action: string | null;
  readonly installationId: string | null;
  readonly repositoryId: string | null;
};

export type NormalizedWebhook =
  | PushWebhook
  | InstallationWebhook
  | PullRequestWebhook
  | PullRequestReviewWebhook
  | CheckWebhook
  | OtherWebhook;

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
