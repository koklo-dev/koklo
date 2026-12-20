/**
 * Refusal guard for AI keys pasted in a conversation (KO-204, decision "refuse a pasted AI key", reversible: ADR 0012).
 * A provider API key belongs in Settings, where it is encrypted and bound to the organization. In a conversation it
 * would sit in clear text in the messages, the prompts and the provider's logs. So the agent refuses it: the message
 * is never stored as written, never sent to a model, and the key is never used. This answers the question KO-206 left
 * open in sprint 1 with the cautious option.
 *
 * Detection is by known key shapes (and a labelled secret), on a normalized text so that invisible characters and
 * full-width letters do not hide a key. It cannot see every key (some providers' keys have no prefix): it is a guard
 * against the common accident, not a guarantee.
 */

export type DetectedKeyProvider = "anthropic" | "openai" | "google" | "openrouter" | "other";

interface KeyShape {
  readonly provider: DetectedKeyProvider;
  readonly pattern: RegExp;
}

// Order matters: the most specific shapes first (`sk-ant-` and `sk-or-` also match the generic `sk-`).
const KEY_SHAPES: readonly KeyShape[] = [
  { provider: "anthropic", pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/ },
  { provider: "openrouter", pattern: /\bsk-or-[A-Za-z0-9_-]{16,}/ },
  { provider: "openai", pattern: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/ },
  { provider: "google", pattern: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { provider: "other", pattern: /\b(?:gsk|xai|pplx|hf|r8)[_-][A-Za-z0-9]{20,}/ },
  {
    provider: "other",
    pattern:
      /\b(?:api[ _-]?key|secret[ _-]?key|access[ _-]?token)\b\s*(?:is|=|:)?\s*["'`]?[A-Za-z0-9_-]{24,}/i,
  },
];

// Zero-width and bidirectional marks that could be slipped inside a key.
const INVISIBLE = /[\u00AD\u061C\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

export interface KeyGuardRefusal {
  readonly refused: true;
  /** Kit message key of the answer the person reads, in their language. Never contains the key. */
  readonly messageKey: "kit.agent.aiKeyRefused";
  /** Only which provider the key looks like; never any part of the key. */
  readonly provider: DetectedKeyProvider;
}

export type KeyGuardResult = { readonly refused: false } | KeyGuardRefusal;

/** Does this message hold what looks like an AI provider key? */
export function guardAgainstPastedKey(message: string): KeyGuardResult {
  const text = message.normalize("NFKC").replace(INVISIBLE, "");
  for (const { provider, pattern } of KEY_SHAPES) {
    if (pattern.test(text))
      return { refused: true, messageKey: "kit.agent.aiKeyRefused", provider };
  }
  return { refused: false };
}

/** What is stored in place of a refused message: the fact, never the content. */
export const REDACTED_MESSAGE_KEY = "kit.agent.aiKeyRedacted" as const;
