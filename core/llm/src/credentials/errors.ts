export type LlmCredentialUnavailableReason =
  | "missing"
  | "invalidated"
  | "undecryptable"
  | "no-encryption-key";

/** `resolve` cannot return a key; carries neither key nor organization. */
export class LlmCredentialUnavailableError extends Error {
  readonly reason: LlmCredentialUnavailableReason;
  constructor(reason: LlmCredentialUnavailableReason) {
    super(`Clé de fournisseur LLM indisponible (${reason})`);
    this.name = "LlmCredentialUnavailableError";
    this.reason = reason;
  }
}
