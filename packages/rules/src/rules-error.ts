/** Typed errors of the composition (TK-71 batch B). The batch's functions never throw. */
export const RULES_ERROR_CODES = [
  "layer.invalid-shape",
  "layer.invalid-level",
  "layer.duplicate-level",
  "layer.collision",
  "layer.invalid-pattern",
  "waiver.missing-expires",
  "waiver.invalid-expires",
  "resolve.invalid-role",
  "resolve.invalid-path",
  "resolve.invalid-now",
  "resolve.unknown-profile",
] as const;
export type RulesErrorCode = (typeof RULES_ERROR_CODES)[number];

export interface RulesError {
  readonly code: RulesErrorCode;
  readonly message: string;
  /** Path in the document (e.g. `waivers.0.expires`), absent if not applicable. */
  readonly path?: string;
}

export type RulesResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RulesError };

/** Composition error; `path` is omitted (never `undefined`) to stay serializable. */
export const rulesError = (code: RulesErrorCode, message: string, path?: string): RulesError =>
  path === undefined || path === "" ? { code, message } : { code, message, path };
