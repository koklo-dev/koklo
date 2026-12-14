/**
 * Kit errors. An operation throws them; each door turns them into its own error (oRPC code, MCP error, agent
 * tool result). The `messageKey` is translated by the reader's screen (ADR 0007): never put a sentence meant for
 * people in `message`, which is for logs only.
 */
export type KitErrorCode = "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID" | "RATE_LIMITED";

/** Parameters of a message key: values that must not be translated (names, counts, ids). */
export type MessageParams = Readonly<Record<string, string | number | boolean>>;

export interface KitErrorOptions {
  /** Message key `module.area.meaning`; defaults to the generic key of the error class. */
  readonly key?: string;
  readonly params?: MessageParams;
  /** Technical message for logs, in English. Defaults to the message key. */
  readonly message?: string;
  readonly cause?: unknown;
}

export abstract class KitError extends Error {
  abstract readonly code: KitErrorCode;
  readonly messageKey: string;
  readonly params: MessageParams;

  protected constructor(defaultKey: string, options: KitErrorOptions = {}) {
    const key = options.key ?? defaultKey;
    super(
      options.message ?? key,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.messageKey = key;
    this.params = options.params ?? {};
  }
}

/** The resource does not exist, or the actor may not know it exists (another organization, another space). */
export class NotFound extends KitError {
  readonly code = "NOT_FOUND";
  override readonly name = "NotFound";
  constructor(options?: KitErrorOptions) {
    super("kit.error.notFound", options);
  }
}

/** The actor is known but lacks the permission, or a person's confirmation is missing. */
export class Forbidden extends KitError {
  readonly code = "FORBIDDEN";
  override readonly name = "Forbidden";
  constructor(options?: KitErrorOptions) {
    super("kit.error.forbidden", options);
  }
}

/** The action clashes with the current state (already signed, edited by someone else meanwhile). */
export class Conflict extends KitError {
  readonly code = "CONFLICT";
  override readonly name = "Conflict";
  constructor(options?: KitErrorOptions) {
    super("kit.error.conflict", options);
  }
}

/** The input is well-formed but breaks a business rule (zod already rejects malformed input). */
export class Invalid extends KitError {
  readonly code = "INVALID";
  override readonly name = "Invalid";
  constructor(options?: KitErrorOptions) {
    super("kit.error.invalid", options);
  }
}

export interface RateLimitedOptions extends Omit<KitErrorOptions, "params"> {
  /** Whole seconds before a new call can pass; doors send it as `Retry-After`. */
  readonly retryAfterSeconds: number;
}

/**
 * Too many calls in a short time, or a spending ceiling reached (KO-026): nothing ran. The caller may try again after
 * `retryAfterSeconds`, also given to the message as `seconds`.
 */
export class RateLimited extends KitError {
  readonly code = "RATE_LIMITED";
  override readonly name = "RateLimited";
  readonly retryAfterSeconds: number;
  constructor(options: RateLimitedOptions) {
    const retryAfterSeconds = Math.max(1, Math.ceil(options.retryAfterSeconds));
    super("kit.error.rateLimited", { ...options, params: { seconds: retryAfterSeconds } });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isKitError(error: unknown): error is KitError {
  return error instanceof KitError;
}

/** The text of a Kit error for people, as a message to translate in the reader's language (`ctx.t`, a screen). */
export function errorMessage(error: KitError): {
  readonly key: string;
  readonly params: MessageParams;
} {
  return { key: error.messageKey, params: error.params };
}

/** A module manifest (or a set of them) is invalid: the API refuses to start and lists every issue. */
export class KitManifestError extends Error {
  override readonly name = "KitManifestError";
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid Koklo manifests:\n${issues.map((issue) => `- ${issue}`).join("\n")}`);
    this.issues = issues;
  }
}
