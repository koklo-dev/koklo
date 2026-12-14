/**
 * Naming rules of `docs/guides/naming.md` that the manifest schema checks. Each rule returns a readable issue, or
 * undefined when the name is fine.
 */

const KEBAB_CASE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/;
const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/;

export function isKebabCase(value: string): boolean {
  return KEBAB_CASE.test(value);
}

export function kebabCaseIssue(what: string, value: string): string | undefined {
  return isKebabCase(value)
    ? undefined
    : `${what} ${value} must be kebab-case (lowercase letters, digits and dashes, e.g. google-analytics).`;
}

export function colorIssue(owner: string, value: string): string | undefined {
  return HEX_COLOR.test(value)
    ? undefined
    : `${owner} color ${value} must be a lowercase hex color like #3b82f6.`;
}

/** `tickets.move` in module `tickets`: the part after the module id, or undefined if the prefix is wrong. */
function memberName(ownerId: string, value: string): string | undefined {
  const prefix = `${ownerId}.`;
  return value.startsWith(prefix) ? value.slice(prefix.length) : undefined;
}

/** Operations, events and permissions: `<owner>.camelCase`. */
export function camelMemberIssue(
  what: string,
  ownerId: string,
  value: string,
  example: string,
): string | undefined {
  const name = memberName(ownerId, value);
  if (name === undefined) return `${what} ${value} must start with ${ownerId}.`;
  return CAMEL_CASE.test(name)
    ? undefined
    : `${what} ${value} must be ${ownerId}.<camelCase>, e.g. ${ownerId}.${example}.`;
}

/** Background jobs and subscriptions: `<owner>.kebab-name`. */
export function jobIdIssue(
  ownerId: string,
  value: string,
  what = "Job",
  example = "compare-screen",
): string | undefined {
  const name = memberName(ownerId, value);
  if (name === undefined) return `${what} ${value} must start with ${ownerId}.`;
  return isKebabCase(name)
    ? undefined
    : `${what} ${value} must be ${ownerId}.<kebab-name>, e.g. ${ownerId}.${example}.`;
}

/** Tables: `<owner_with_underscores>_name`, snake_case. */
export function tableNameIssue(moduleId: string, value: string): string | undefined {
  const prefix = `${moduleId.replaceAll("-", "_")}_`;
  if (!value.startsWith(prefix)) return `Table ${value} must start with ${prefix}.`;
  return SNAKE_CASE.test(value) ? undefined : `Table ${value} must be snake_case.`;
}

/** Returns the values that appear more than once, each once. */
export function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}
