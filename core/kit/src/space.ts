/**
 * Space templates and roles (ADR 0006). A space is created from a template, which sets the roles people can hold in
 * it and the modules enabled by default. Roles never list permissions one by one: they hold patterns, so a module
 * installed later (with `tickets.write`) is covered by the Developer role without touching the template.
 */
import { KitManifestError } from "./errors.ts";
import { duplicates, isKebabCase } from "./naming.ts";

/** Where a role is granted: the whole organization, one space, or one project. */
export const GRANT_SCOPES = ["organization", "space", "project"] as const;
export type GrantScope = (typeof GRANT_SCOPES)[number];

export interface RoleDefinition {
  /** kebab-case, unique within its template, e.g. `developer`. */
  readonly id: string;
  /** Message key of the role's name, e.g. `kit.role.developer`. */
  readonly name: string;
  /**
   * Permission patterns the role gives: `*` (everything), `*.read` (that action in every module), `module.*` (every
   * permission of a module) or an exact permission such as `versions.sign`.
   */
  readonly permissions: readonly string[];
  /** Patterns taken back from `permissions`, e.g. `organization.*` for a role held inside a space. */
  readonly except?: readonly string[];
}

export interface SpaceTemplateDefinition {
  /** kebab-case, English, e.g. `product`, `client`. */
  readonly id: string;
  /** Message key of the template's name, shown as the name of a space that has none of its own. */
  readonly name: string;
  readonly roles: readonly RoleDefinition[];
  /** Ids of the modules enabled when a space is created from this template. */
  readonly defaultModules: readonly string[];
}

export type SpaceTemplate<Definition extends SpaceTemplateDefinition = SpaceTemplateDefinition> =
  Definition & { readonly kind: "spaceTemplate" };

/** Declares a space template. Templates are checked together by `spaceTemplateIssues` at startup. */
export function defineSpaceTemplate<const Definition extends SpaceTemplateDefinition>(
  definition: Definition,
): SpaceTemplate<Definition> {
  return Object.freeze({ ...definition, kind: "spaceTemplate" as const });
}

const PATTERN = /^(?:\*|[a-z][a-z0-9-]*)\.(?:\*|[a-z][a-zA-Z0-9]*)$/;

/** True when `pattern` (see `RoleDefinition.permissions`) covers `permission`. */
export function permissionMatches(pattern: string, permission: string): boolean {
  if (pattern === "*") return true;
  const [patternOwner, patternAction] = splitPermission(pattern);
  const [owner, action] = splitPermission(permission);
  return (
    (patternOwner === "*" || patternOwner === owner) &&
    (patternAction === "*" || patternAction === action)
  );
}

/** `tickets.write` → `["tickets", "write"]`. */
export function splitPermission(permission: string): readonly [owner: string, action: string] {
  const dot = permission.indexOf(".");
  return dot === -1 ? [permission, ""] : [permission.slice(0, dot), permission.slice(dot + 1)];
}

/**
 * The permissions among `known` that the role gives, in the order of `known`, minus `withheld` (the permissions modules
 * declare `clientOnly`, for a role outside the client template).
 */
export function permissionsOfRole(
  role: RoleDefinition,
  known: readonly string[],
  withheld: readonly string[] = [],
): string[] {
  const covered = (patterns: readonly string[], permission: string) =>
    patterns.some((pattern) => permissionMatches(pattern, permission));
  return known.filter(
    (permission) =>
      !withheld.includes(permission) &&
      covered(role.permissions, permission) &&
      !covered(role.except ?? [], permission),
  );
}

function roleIssues(owner: string, role: RoleDefinition): string[] {
  const patterns = [...role.permissions, ...(role.except ?? [])];
  return [
    ...(isKebabCase(role.id) ? [] : [`${owner}: role id ${role.id} must be kebab-case.`]),
    ...(role.name.length > 0 ? [] : [`${owner}: role ${role.id} needs a name message key.`]),
    ...patterns
      .filter((pattern) => pattern !== "*" && !PATTERN.test(pattern))
      .map(
        (pattern) =>
          `${owner}: role ${role.id} has permission pattern ${pattern}, expected *, *.action, module.* or module.action.`,
      ),
  ];
}

/** Readable issues of a set of templates (and of the organization's roles); empty when they are valid. */
export function spaceTemplateIssues(
  templates: readonly SpaceTemplate[],
  organizationRoles: readonly RoleDefinition[] = [],
): string[] {
  return [
    ...duplicates(templates.map((template) => template.id)).map(
      (id) => `Space template ${id} is declared more than once.`,
    ),
    ...roleListIssues("Organization roles", organizationRoles),
    ...templates.flatMap((template) => {
      const owner = `Space template ${template.id}`;
      return [
        ...(isKebabCase(template.id)
          ? []
          : [`Space template id ${template.id} must be kebab-case.`]),
        ...roleListIssues(owner, template.roles),
        ...template.defaultModules
          .filter((id) => !isKebabCase(id))
          .map((id) => `${owner}: default module ${id} must be kebab-case.`),
      ];
    }),
  ];
}

function roleListIssues(owner: string, roles: readonly RoleDefinition[]): string[] {
  return [
    ...duplicates(roles.map((role) => role.id)).map(
      (id) => `${owner} declares role ${id} more than once.`,
    ),
    ...roles.flatMap((role) => roleIssues(owner, role)),
  ];
}

/** Throws a `KitManifestError` listing every issue of the templates. */
export function validateSpaceTemplates(
  templates: readonly SpaceTemplate[],
  organizationRoles: readonly RoleDefinition[] = [],
): void {
  const issues = spaceTemplateIssues(templates, organizationRoles);
  if (issues.length > 0) throw new KitManifestError(issues);
}
