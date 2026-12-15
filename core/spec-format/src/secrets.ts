import { escapePointerSegment } from "./pointer.ts";

/**
 * Detector of secret values (TK-115, B724): the spec never contains a secret, only the name of a variable and
 * its use. Shared by the API and the worker. Pure; it returns pointers, never the value found.
 */
export const SECRET_VALUE_CODE = "SECRET_VALUE";
export const SECRET_REFUSAL_MESSAGE =
  "Une valeur de secret ne peut pas entrer dans la spec : gardez seulement le nom de la variable.";

/** A replaced value (`${VAR}`, `<…>`, `***`) is not a secret. */
const NOT_A_PLACEHOLDER = "(?!\\$\\{|<|\\*{3})";
/** Value assigned with `=`: six characters at least, apart from a replaced value. */
const ASSIGNED = `\\s*=\\s*["']?${NOT_A_PLACEHOLDER}[^\\s"',;]{6}`;
/** Repetitions followed by another pattern are bounded: a hostile text is read in linear time. */
const NAME_PART = "[A-Z0-9_]{0,80}";
const SECRET_NAME = "(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY|DSN)";
const URL_SCHEME = "[a-z][a-z0-9+.-]{0,30}";
const URL_PART = "[^\\s/:@]{0,256}";
const URL_PASSWORD = "[^\\s/@]{1,512}";

/** Keys recognizable by their prefix, with a minimum length; never in the middle of a word (`task-…`). */
const PREFIXED_KEYS: readonly string[] = [
  "sk-[A-Za-z0-9_-]{16,}",
  "(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}",
  "gh[pousr]_[A-Za-z0-9]{20,}",
  "github_pat_[A-Za-z0-9_]{22,}",
  "glpat-[A-Za-z0-9_-]{16,}",
  "xox[baprs]-[A-Za-z0-9-]{10,}",
  "(?:AKIA|ASIA)[0-9A-Z]{16}",
  "AIza[0-9A-Za-z_-]{30,}",
  "SG\\.[A-Za-z0-9_-]{16,}\\.[A-Za-z0-9_-]{16,}",
  "whsec_[A-Za-z0-9]{16,}",
  "xkeysib-[A-Za-z0-9-]{20,}",
  "eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}",
];

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/,
  new RegExp(`(?<![A-Za-z0-9_-])(?:${PREFIXED_KEYS.join("|")})`),
  /\bbearer\s+[A-Za-z0-9._~+/-]{20}/i,
  new RegExp(`\\b${URL_SCHEME}://${URL_PART}:${NOT_A_PLACEHOLDER}${URL_PASSWORD}@`, "i"),
  new RegExp(`\\b${NAME_PART}${SECRET_NAME}${NAME_PART}${ASSIGNED}`),
  new RegExp(`\\b(?:mot de passe|password|secret|token)${ASSIGNED}`, "i"),
];

const holdsSecret = (text: string): boolean =>
  SECRET_PATTERNS.some((pattern) => pattern.test(text));

function collect(value: unknown, pointer: string, found: Set<string>): void {
  if (typeof value === "string") {
    if (holdsSecret(value)) found.add(pointer);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    // A faulty key names its object: the pointer does not copy it.
    if (holdsSecret(key)) found.add(pointer);
    else collect(child, `${pointer}/${escapePointerSegment(key)}`, found);
  }
}

/** JSON pointers of the texts (values and keys, at any depth) that carry a secret value. */
export function findSecretPaths(value: unknown): string[] {
  const found = new Set<string>();
  collect(value, "", found);
  return [...found];
}
