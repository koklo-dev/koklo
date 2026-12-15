import { sortIssues } from "./issue.ts";
import { parseSpecFiles } from "./parse/files.ts";
import { buildIndex } from "./rules/index.ts";
import { checkRule4 } from "./rules/rule4.ts";
import { checkRule5 } from "./rules/rule5.ts";
import { checkRule7 } from "./rules/rule7.ts";
import { checkRule8 } from "./rules/rule8-architecture.ts";
import type { Issue, ParsedSpec, SpecFile, ValidationReport } from "./types.ts";

export function buildReport(issues: readonly Issue[]): ValidationReport {
  const sorted = sortIssues(issues);
  const error = sorted.filter((i) => i.severity === "error").length;
  return { ok: error === 0, counts: { error, warning: sorted.length - error }, issues: sorted };
}

/** Rules 4 (architecture references included), 5 and 7 on already parsed entities. Pure, does not mutate the input. */
export function validateSpec(spec: ParsedSpec): ValidationReport {
  const index = buildIndex(spec);
  return buildReport([
    ...checkRule4(spec, index),
    ...checkRule5(spec, index),
    ...checkRule7(spec, index),
    ...checkRule8(spec, index),
  ]);
}

/** Parses then validates: full report, structure included. */
export function checkSpec(files: readonly SpecFile[]): ValidationReport {
  const { spec, issues } = parseSpecFiles(files);
  return buildReport([...issues, ...validateSpec(spec).issues]);
}
