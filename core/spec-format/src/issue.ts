import type { IssueCode } from "./codes.ts";
import type { Issue } from "./types.ts";

type StructCode = Extract<IssueCode, `STRUCT_${string}`>;

export function structIssue(
  code: StructCode,
  path: string,
  message: string,
  pointer = "",
  entityId?: string,
): Issue {
  const issue: Issue = { rule: "structure", code, severity: "error", path, pointer, message };
  if (entityId !== undefined) issue.entityId = entityId;
  return issue;
}

/** Emits a rule issue: rule 7 is a warning, rules 4 and 5 are errors. */
export function ruleIssue(
  rule: 4 | 5 | 7,
  code: IssueCode,
  path: string,
  pointer: string,
  entityId: string | undefined,
  message: string,
): Issue {
  const issue: Issue = {
    rule,
    code,
    severity: rule === 7 ? "warning" : "error",
    path,
    pointer,
    message,
  };
  if (entityId !== undefined) issue.entityId = entityId;
  return issue;
}

/** Lexicographic comparison in UTF-16 code units (independent of the locale). */
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Total and stable sort: path, pointer, code, message (UTF-16 code units). */
export function sortIssues(issues: readonly Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) =>
      compare(a.path, b.path) ||
      compare(a.pointer, b.pointer) ||
      compare(a.code, b.code) ||
      compare(a.message, b.message),
  );
}
