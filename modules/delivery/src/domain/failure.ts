/**
 * What Koklo reads in a failed run's log (KO-1106), by rules and never by a model: the last lines of the failed job, its
 * secrets masked, the lines that say why, and one sentence for the reason. GitHub already masks the repository's
 * secrets (`***`); Koklo masks what looks like one on top, since a log may print a token it built.
 */
import type { DeploymentFailure } from "../db/tables.ts";

/** The lines of the failed job Koklo reads: its last 400. */
export const LOG_LINES = 400;
/** The lines it keeps to show: at most 12. */
export const SHOWN_LINES = 12;

const SECRETS: readonly RegExp[] = [
  /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\b(AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
];
/** `password=…`, `token: …`, `Authorization: Bearer …`: the value goes. */
const ASSIGNED =
  /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|authorization)(\s*[:=]\s*)(bearer\s+|basic\s+)?("[^"]*"|'[^']*'|\S+)/gi;
/** `postgres://user:pass@host`: the password goes. */
const URL_PASSWORD = /\b([a-z][a-z0-9+.-]*:\/\/[^:/\s@]+:)([^@\s]+)(@)/gi;

/** A line with what looks like a secret replaced by `***`. */
export function maskSecrets(line: string): string {
  let masked = line;
  for (const pattern of SECRETS) masked = masked.replace(pattern, "***");
  masked = masked.replace(
    ASSIGNED,
    (_all, name: string, sep: string, scheme?: string) => `${name}${sep}${scheme ?? ""}***`,
  );
  return masked.replace(URL_PASSWORD, "$1***$3");
}

/** GitHub's timestamp at the start of each line, and its group markers. */
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z\s?/;
const NOISE = /^##\[(group|endgroup)\]/;
const SAYS_WHY =
  /\b(error|failed|failure|fatal|exception|denied|refused|not found|cannot|can't|unable|timed? ?out|ERR!|panic)\b|##\[error\]/i;

const REASONS: readonly (readonly [RegExp, string])[] = [
  [
    /secret|variable .* (is )?(not set|missing|undefined)|env(ironment)? var/i,
    "delivery.failure.secret",
  ],
  [
    /permission denied|forbidden|403|unauthori[sz]ed|401|access denied/i,
    "delivery.failure.permission",
  ],
  [/no space left|disk (is )?full|ENOSPC/i, "delivery.failure.disk"],
  [
    /ECONNREFUSED|ETIMEDOUT|timed? ?out|could not resolve|connection (refused|reset)|ENOTFOUND|502|503|504/i,
    "delivery.failure.network",
  ],
  [
    /\b(test|tests|spec|vitest|jest|playwright)\b.*\b(fail|failed|failing)\b|\b\d+ failed\b/i,
    "delivery.failure.tests",
  ],
  [/build failed|compil|tsc|error TS\d+|docker build|failed to solve/i, "delivery.failure.build"],
  [/cancel+ed/i, "delivery.failure.cancelled"],
];

/** The reason of a failure from the lines that say why: the first rule that matches, else a generic sentence. */
export function reasonOf(lines: readonly string[]): DeploymentFailure["reason"] {
  const text = lines.join("\n");
  for (const [pattern, key] of REASONS) if (pattern.test(text)) return { key };
  return { key: "delivery.failure.generic" };
}

/** What Koklo keeps of a failed job's log: its failed step, the masked lines that say why, and the reason. */
export function failureOf(log: string, job: string | null, step: string | null): DeploymentFailure {
  const lines = log
    .split(/\r?\n/)
    .slice(-LOG_LINES)
    .map((line) => line.replace(STAMP, "").trimEnd())
    .filter((line) => line.trim() !== "" && !NOISE.test(line));
  const why = lines.filter((line) => SAYS_WHY.test(line));
  const shown = (why.length > 0 ? why : lines)
    .slice(-SHOWN_LINES)
    .map((line) => maskSecrets(line.replace("##[error]", "").slice(0, 300)));
  return { job, step, lines: shown, reason: reasonOf(shown) };
}
