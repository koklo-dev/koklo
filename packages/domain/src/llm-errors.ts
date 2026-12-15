import { LlmProviderError } from "./llm-provider-errors.ts";

/** Errors of untrusted data marking (TK-50a) and of the LLM port (TK-50b). None carries content or a key. */

/** Origin outside the closed list `UNTRUSTED_ORIGINS`. */
export class InvalidUntrustedOriginError extends Error {
  /** The possible argument is ignored: the faulty value is never repeated. */
  constructor(_ignored?: unknown) {
    super("Origine de donnée non fiable inconnue");
    this.name = "InvalidUntrustedOriginError";
  }
}

/** A trusted instruction receives no interpolation. */
export class TrustedInterpolationError extends Error {
  constructor() {
    super("Une consigne de confiance n'accepte aucune interpolation");
    this.name = "TrustedInterpolationError";
  }
}

/** The nonce given by the caller is unusable (too short or outside the alphabet). */
export class InvalidPromptNonceError extends Error {
  constructor() {
    super("Nonce de cadrage de prompt invalide");
    this.name = "InvalidPromptNonceError";
  }
}

/** A data item contains the nonce or a delimiter sequence: never silent escaping. */
export class UntrustedDelimiterCollisionError extends Error {
  /** Rank (from 1) of the faulty data item; never its content. */
  readonly index: number;
  constructor(index: number) {
    super(`La donnée ${index} contient un délimiteur de bloc`);
    this.name = "UntrustedDelimiterCollisionError";
    this.index = index;
  }
}

/** Closed reasons of an invalid output (TK-50c); the reason never repeats free text. */
export const LLM_INVALID_OUTPUT_REASONS = ["shape", "not-synchronous"] as const;
export type LlmInvalidOutputReason = (typeof LLM_INVALID_OUTPUT_REASONS)[number];

/** The model output did not pass the caller's validation; `reason` does not repeat the output. */
export class LlmInvalidOutputError extends LlmProviderError {
  readonly reason: LlmInvalidOutputReason;
  /** Any reason outside the closed list is brought back to `shape` (never free text). */
  constructor(reason: string) {
    super({ operation: "validate" }, "Sortie du modèle invalide");
    this.name = "LlmInvalidOutputError";
    this.reason = (LLM_INVALID_OUTPUT_REASONS as readonly string[]).includes(reason)
      ? (reason as LlmInvalidOutputReason)
      : "shape";
  }
}

export const INVALID_LLM_CREDENTIAL_REASONS = [
  "not-a-string",
  "empty",
  "too-long",
  "control-characters",
] as const;
export type InvalidLlmCredentialReason = (typeof INVALID_LLM_CREDENTIAL_REASONS)[number];

/** Unusable key; never repeats the given value. */
export class InvalidLlmCredentialError extends Error {
  readonly reason: InvalidLlmCredentialReason;
  constructor(reason: InvalidLlmCredentialReason) {
    super("Clé de fournisseur LLM invalide");
    this.name = "InvalidLlmCredentialError";
    this.reason = reason;
  }
}

export const INVALID_LLM_REQUEST_REASONS = [
  "model",
  "credential",
  "prompt",
  "output",
  "temperature",
  "signal",
  "trace",
  "baseUrl",
] as const;
export type InvalidLlmRequestReason = (typeof INVALID_LLM_REQUEST_REASONS)[number];

/** Malformed request (programming error of the caller); repeats no content. */
export class InvalidLlmRequestError extends Error {
  readonly reason: InvalidLlmRequestReason;
  constructor(reason: InvalidLlmRequestReason) {
    super(`Requête LLM invalide : ${reason}`);
    this.name = "InvalidLlmRequestError";
    this.reason = reason;
  }
}

export const INVALID_LLM_BUDGET_FIELDS = [
  "budget",
  "maxOutputTokens",
  "timeoutMs",
  "maxPromptChars",
  "maxCostMicroUsd",
] as const;
export type InvalidLlmBudgetField = (typeof INVALID_LLM_BUDGET_FIELDS)[number];

/** Missing budget or a field that is not a strictly positive integer. */
export class InvalidLlmBudgetError extends Error {
  readonly field: InvalidLlmBudgetField;
  constructor(field: InvalidLlmBudgetField) {
    super(`Budget LLM invalide : ${field}`);
    this.name = "InvalidLlmBudgetError";
    this.field = field;
  }
}
