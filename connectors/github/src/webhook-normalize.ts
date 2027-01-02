import {
  type CheckWebhook,
  INSTALLATION_WEBHOOK_ACTIONS,
  type InstallationWebhook,
  type InstallationWebhookAction,
  type NormalizedWebhook,
  type OtherWebhook,
  type PullRequestReviewWebhook,
  type PullRequestWebhook,
  type PushWebhook,
  WEBHOOK_EVENTS,
  WEBHOOK_REVIEW_STATES,
  type WebhookAccount,
  type WebhookActor,
  type WebhookEventName,
  type WebhookRepository,
  type WebhookReviewState,
} from "@koklo/domain";

const EVENT_NAME_MAX = 64;
/** Maximum length of `ref`: it enters the worker's queue key `push:<repository>:<ref>`. */
const REF_MAX = 255;
const BRANCH_PREFIX = "refs/heads/";
/** Longest title, name or login kept from a pull request or a check (GitHub's own limits are lower or close). */
const TEXT_MAX = 256;
/** At most this many pull requests linked to one check are kept. */
const LINKED_PULLS_MAX = 20;
const SHA_PATTERN = /^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/;

export type InvalidWebhookPayloadReason = "unsupported_event" | "malformed_payload";

/** Ignored event or invalid payload; the message repeats no value of the payload. */
export class InvalidWebhookPayloadError extends Error {
  readonly code = "invalid_payload" as const;
  readonly reason: InvalidWebhookPayloadReason;
  readonly event: string;

  constructor(reason: InvalidWebhookPayloadReason, event: string) {
    super(
      reason === "unsupported_event"
        ? "Unsupported webhook event"
        : "Malformed webhook payload for the declared event",
    );
    this.name = "InvalidWebhookPayloadError";
    this.reason = reason;
    this.event = event.slice(0, EVENT_NAME_MAX);
  }
}

type Rec = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function field(source: Rec, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

function child(source: Rec, key: string): Rec | undefined {
  const value = field(source, key);
  return isRecord(value) ? value : undefined;
}

/** Strictly positive safe integer returned as a string, otherwise `undefined`. */
function idOf(value: unknown): string | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? String(value)
    : undefined;
}

function boolOf(source: Rec, key: string): boolean | undefined {
  const value = field(source, key);
  return typeof value === "boolean" ? value : undefined;
}

/** True if the string is non-empty and has no control character (including NUL, refused by jsonb). */
function isPrintable(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

function shaOf(source: Rec, key: string): string | undefined {
  const value = field(source, key);
  return typeof value === "string" && SHA_PATTERN.test(value) ? value : undefined;
}

function normalizePush(deliveryId: string, body: Rec): PushWebhook | undefined {
  const ref = field(body, "ref");
  const before = shaOf(body, "before");
  const after = shaOf(body, "after");
  const created = boolOf(body, "created");
  const deleted = boolOf(body, "deleted");
  const forced = boolOf(body, "forced");
  const repositoryId = idOf(field(child(body, "repository") ?? {}, "id"));
  const installationId = idOf(field(child(body, "installation") ?? {}, "id"));
  if (
    !isPrintable(ref) ||
    ref.length > REF_MAX ||
    before === undefined ||
    after === undefined ||
    created === undefined ||
    deleted === undefined ||
    forced === undefined ||
    repositoryId === undefined ||
    installationId === undefined
  ) {
    return undefined;
  }
  return {
    event: "push",
    deliveryId,
    installationId,
    repositoryId,
    ref,
    branch: ref.startsWith(BRANCH_PREFIX) ? ref.slice(BRANCH_PREFIX.length) : null,
    before,
    after,
    created,
    deleted,
    forced,
  };
}

function normalizeAccount(account: Rec | undefined): WebhookAccount | undefined {
  if (account === undefined) return undefined;
  const externalId = idOf(field(account, "id"));
  const login = field(account, "login");
  const type = field(account, "type");
  const kind = type === "Organization" ? "organization" : type === "User" ? "user" : undefined;
  if (externalId === undefined || !isPrintable(login) || kind === undefined) {
    return undefined;
  }
  return { externalId, login, kind };
}

function normalizeInstallation(deliveryId: string, body: Rec): InstallationWebhook | undefined {
  const action = field(body, "action");
  const installation = child(body, "installation");
  if (
    typeof action !== "string" ||
    !(INSTALLATION_WEBHOOK_ACTIONS as readonly string[]).includes(action) ||
    installation === undefined
  ) {
    return undefined;
  }
  const installationId = idOf(field(installation, "id"));
  const account = normalizeAccount(child(installation, "account"));
  if (installationId === undefined || account === undefined) return undefined;
  return {
    event: "installation",
    deliveryId,
    action: action as InstallationWebhookAction,
    installationId,
    account,
  };
}

function normalizeOther(event: OtherWebhook["event"], deliveryId: string, body: Rec): OtherWebhook {
  const action = field(body, "action");
  return {
    event,
    deliveryId,
    action: typeof action === "string" ? action : null,
    installationId: idOf(field(child(body, "installation") ?? {}, "id")) ?? null,
    repositoryId: idOf(field(child(body, "repository") ?? {}, "id")) ?? null,
  };
}

/** A printable text of at most `TEXT_MAX` characters, otherwise `undefined`. */
function textOf(source: Rec, key: string): string | undefined {
  const value = field(source, key);
  return isPrintable(value) && value.length <= TEXT_MAX ? value : undefined;
}

function envelopeOf(body: Rec) {
  const action = field(body, "action");
  return {
    action: typeof action === "string" ? action.slice(0, EVENT_NAME_MAX) : null,
    installationId: idOf(field(child(body, "installation") ?? {}, "id")) ?? null,
  };
}

function repositoryOf(body: Rec): WebhookRepository | undefined {
  const repository = child(body, "repository");
  if (repository === undefined) return undefined;
  const id = idOf(field(repository, "id"));
  const fullName = textOf(repository, "full_name");
  return id === undefined || fullName === undefined || !fullName.includes("/")
    ? undefined
    : { id, fullName };
}

/** A person, or a bot or an app: GitHub types bots `Bot`, and their logins end with `[bot]`. */
function actorOf(user: Rec | undefined): WebhookActor | undefined {
  if (user === undefined) return undefined;
  const login = textOf(user, "login");
  if (login === undefined) return undefined;
  return { login, bot: field(user, "type") === "Bot" || login.endsWith("[bot]") };
}

function positiveOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function pullOf(pull: Rec | undefined) {
  if (pull === undefined) return undefined;
  const number = positiveOf(field(pull, "number"));
  const title = textOf(pull, "title");
  const head = child(pull, "head") ?? {};
  const headBranch = textOf(head, "ref");
  const headSha = shaOf(head, "sha");
  const base = textOf(child(pull, "base") ?? {}, "ref");
  if (
    number === undefined ||
    title === undefined ||
    headBranch === undefined ||
    headSha === undefined ||
    base === undefined
  ) {
    return undefined;
  }
  return { number, title, headBranch, headSha, base };
}

function normalizePullRequest(deliveryId: string, body: Rec): PullRequestWebhook | undefined {
  const repository = repositoryOf(body);
  const pull = child(body, "pull_request");
  const facts = pullOf(pull);
  const state = field(pull ?? {}, "state");
  if (repository === undefined || facts === undefined || (state !== "open" && state !== "closed")) {
    return undefined;
  }
  return {
    event: "pull_request",
    deliveryId,
    ...envelopeOf(body),
    repository,
    pullRequest: {
      ...facts,
      state,
      merged: boolOf(pull ?? {}, "merged") === true,
      author: actorOf(child(pull ?? {}, "user")) ?? null,
    },
  };
}

function normalizeReview(deliveryId: string, body: Rec): PullRequestReviewWebhook | undefined {
  const repository = repositoryOf(body);
  const facts = pullOf(child(body, "pull_request"));
  const review = child(body, "review");
  const state =
    typeof field(review ?? {}, "state") === "string"
      ? String(field(review ?? {}, "state")).toLowerCase()
      : undefined;
  const reviewer = actorOf(child(review ?? {}, "user"));
  if (
    repository === undefined ||
    facts === undefined ||
    reviewer === undefined ||
    !(WEBHOOK_REVIEW_STATES as readonly string[]).includes(state ?? "")
  ) {
    return undefined;
  }
  // A review left through a GitHub App is an app's, whoever installed it.
  const viaApp = child(review ?? {}, "performed_via_github_app") !== undefined;
  return {
    event: "pull_request_review",
    deliveryId,
    ...envelopeOf(body),
    repository,
    pullRequest: { number: facts.number, title: facts.title, headBranch: facts.headBranch },
    review: {
      state: state as WebhookReviewState,
      reviewer: viaApp ? { ...reviewer, bot: true } : reviewer,
      commitSha: shaOf(review ?? {}, "commit_id") ?? null,
    },
  };
}

function normalizeCheck(
  event: CheckWebhook["event"],
  deliveryId: string,
  body: Rec,
): CheckWebhook | undefined {
  const repository = repositoryOf(body);
  const check = child(body, event);
  if (repository === undefined || check === undefined) return undefined;
  const app = child(check, "app") ?? {};
  const appName = textOf(app, "slug") ?? textOf(app, "name") ?? null;
  // A suite has no name of its own: it is its app's.
  const name = event === "check_run" ? textOf(check, "name") : (textOf(app, "name") ?? appName);
  const headSha = shaOf(check, "head_sha");
  const status = textOf(check, "status");
  const conclusion = field(check, "conclusion");
  if (name === undefined || name === null || headSha === undefined || status === undefined) {
    return undefined;
  }
  const pulls = field(check, "pull_requests");
  const pullRequests = Array.isArray(pulls)
    ? pulls
        .flatMap((pull: unknown) => {
          const number = isRecord(pull) ? positiveOf(field(pull, "number")) : undefined;
          return number === undefined ? [] : [number];
        })
        .slice(0, LINKED_PULLS_MAX)
    : [];
  return {
    event,
    deliveryId,
    ...envelopeOf(body),
    repository,
    check: {
      name,
      headSha,
      status,
      conclusion: isPrintable(conclusion) && conclusion.length <= TEXT_MAX ? conclusion : null,
      app: appName,
    },
    pullRequests,
  };
}

/**
 * Reduces a GitHub webhook payload to the contract's fields (`NormalizedWebhook`), without any
 * personal data beyond a GitHub login (the author or reviewer of a pull request, KO-907). Throws `InvalidWebhookPayloadError` for an unhandled event or an invalid
 * shape. The received payload is never modified.
 */
export function normalizeWebhook(
  event: string,
  deliveryId: string,
  payload: unknown,
): NormalizedWebhook {
  if (!(WEBHOOK_EVENTS as readonly string[]).includes(event)) {
    throw new InvalidWebhookPayloadError("unsupported_event", event);
  }
  const name = event as WebhookEventName;
  const fail = (): never => {
    throw new InvalidWebhookPayloadError("malformed_payload", event);
  };
  if (deliveryId === "" || !isRecord(payload)) return fail();
  if (name === "push") return normalizePush(deliveryId, payload) ?? fail();
  if (name === "installation") return normalizeInstallation(deliveryId, payload) ?? fail();
  if (name === "pull_request") return normalizePullRequest(deliveryId, payload) ?? fail();
  if (name === "pull_request_review") return normalizeReview(deliveryId, payload) ?? fail();
  if (name === "check_run" || name === "check_suite") {
    return normalizeCheck(name, deliveryId, payload) ?? fail();
  }
  return normalizeOther(name, deliveryId, payload);
}
