import type { Severity } from "./catalog-types.ts";

export const VERDICTS = ["PASS", "FAIL", "UNVERIFIED"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_REASONS = [
  "gate-passed",
  "gate-failed",
  "gate-not-run",
  "evidence-provided",
  "evidence-missing",
  "evidence-incomplete",
] as const;
export type VerdictReason = (typeof VERDICT_REASONS)[number];

export const EVIDENCE_ERROR_CODES = ["evidence.invalid-shape"] as const;
export type EvidenceErrorCode = (typeof EVIDENCE_ERROR_CODES)[number];

/** Evidence for an `evidence` rule: `references` = pointers (file, URL, id), at least one. */
export interface EvidenceItem {
  readonly ruleId: string;
  readonly references: readonly string[];
}

/** Result of a gate run elsewhere (CI): this package runs nothing. */
export interface GateResult {
  readonly ruleId: string;
  readonly status: "pass" | "fail";
}

/** Evidence artefact, `unknown` input of `validateEvidence` (JSON already read). */
export interface EvidenceArtifact {
  readonly evidence?: readonly EvidenceItem[];
  readonly gates?: readonly GateResult[];
}

export interface RuleVerdict {
  readonly ruleId: string;
  readonly severity: Severity;
  readonly kind: "gate" | "evidence";
  readonly verdict: Verdict;
  readonly reason: VerdictReason;
}

export interface EvidenceReport {
  /** One verdict per `gate` or `evidence` rule of the resolution, sorted by ruleId. */
  readonly verdicts: readonly RuleVerdict[];
  /** Ids proven but absent from the resolution (unknown or out of scope), sorted, unique. */
  readonly unknownRuleIds: readonly string[];
  /** FAIL if a blocking rule is FAIL, otherwise UNVERIFIED if a blocking rule is UNVERIFIED, otherwise PASS. */
  readonly overall: Verdict;
  /** `overall === "PASS"`; advisory rules never count. */
  readonly canPass: boolean;
}

/** Input error: never repeats the text of an evidence. */
export interface EvidenceError {
  readonly code: EvidenceErrorCode;
  readonly message: string;
  /** Path in the artefact (e.g. `evidence.0.references`). */
  readonly path?: string;
}

export type EvidenceResult =
  | { readonly ok: true; readonly value: EvidenceReport }
  | { readonly ok: false; readonly error: EvidenceError };
