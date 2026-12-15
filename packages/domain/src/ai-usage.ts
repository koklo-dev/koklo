/** AI uses of the product: closed list; a caller gives a use, never a provider (TK-95). */
export const AI_USAGES = [
  "idea_space",
  "spec_deliverables",
  "baseline_summary",
  "ticket_breakdown",
] as const;

export type AiUsage = (typeof AI_USAGES)[number];

/** Exact case, without going through the prototype. */
export const isAiUsage = (value: unknown): value is AiUsage =>
  (AI_USAGES as readonly unknown[]).includes(value);
