/**
 * Errors of the `AiProvider` engine (TK-95). None names a provider, a model or a key: the
 * text can go up as is to the client (the on-screen wording belongs to TK-98).
 */

export const AI_NOT_CONFIGURED_REASONS = ["no-credential", "eu-restricted"] as const;
export type AiNotConfiguredReason = (typeof AI_NOT_CONFIGURED_REASONS)[number];

/** No usable provider for this call (no key, or only providers excluded by euOnly). */
export class AiNotConfiguredError extends Error {
  readonly reason: AiNotConfiguredReason;
  constructor(reason: AiNotConfiguredReason) {
    super("Aucun agent IA n'est configuré pour cet appel");
    this.name = "AiNotConfiguredError";
    this.reason = reason;
  }
}

/** Monthly cap reached: the call is refused before any network call. */
export class AiCapReachedError extends Error {
  constructor() {
    super("Le plafond mensuel des actions IA est atteint");
    this.name = "AiCapReachedError";
  }
}
