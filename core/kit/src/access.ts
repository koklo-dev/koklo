/**
 * The access policy (ADR 0006): what a role gives, and whether a set of roles allows a permission. It is pure: the
 * platform loads the actor's grants, the spaces and the shares, turns them into access paths, and asks the policy.
 * The same answer serves the three doors (ADR 0005).
 */
import type { Connector } from "./connector.ts";
import type { AnyModule } from "./module.ts";
import {
  permissionsOfRole,
  type RoleDefinition,
  type SpaceTemplate,
  validateSpaceTemplates,
} from "./space.ts";
import {
  CLIENT_TEMPLATE_ID,
  CORE_PERMISSIONS,
  ORGANIZATION_ROLES,
  SHIPPED_SPACE_TEMPLATES,
} from "./space-templates.ts";

/** A role of the organization, or a role of a space template. */
export type RoleRef =
  | { readonly scope: "organization"; readonly role: string }
  | { readonly scope: "space"; readonly template: string; readonly role: string };

/**
 * One way the actor reaches a resource: a role held on a scope that contains it (or on a space it is shared with),
 * and the modules enabled where that role applies. `null` means no module limit (an organization-wide resource).
 */
export interface AccessPath {
  readonly role: RoleRef;
  readonly enabledModules: ReadonlySet<string> | null;
}

export interface AccessPolicyOptions {
  /** The modules installed on this instance. */
  readonly modules: readonly AnyModule[];
  readonly connectors?: readonly Connector[];
  readonly templates?: readonly SpaceTemplate[];
  readonly organizationRoles?: readonly RoleDefinition[];
  readonly corePermissions?: readonly string[];
}

export interface AccessPolicy {
  /** Every known permission: core, modules, connectors. */
  readonly permissions: readonly string[];
  readonly templates: readonly SpaceTemplate[];
  readonly organizationRoles: readonly RoleDefinition[];
  template(id: string): SpaceTemplate | undefined;
  role(ref: RoleRef): RoleDefinition | undefined;
  /** The permissions a role gives (empty for an unknown role), e.g. to show "what each role can do". */
  rolePermissions(ref: RoleRef): readonly string[];
  /** The module that owns a permission; undefined for the core's and connectors' permissions. */
  moduleOf(permission: string): string | undefined;
  /** True when one of the paths gives the permission, and its module is enabled where that path applies. */
  allows(permission: string, paths: readonly AccessPath[]): boolean;
}

function roleKey(ref: RoleRef): string {
  return ref.scope === "organization" ? `organization:${ref.role}` : `${ref.template}:${ref.role}`;
}

function rolesByKey(
  organizationRoles: readonly RoleDefinition[],
  templates: readonly SpaceTemplate[],
): Map<string, RoleDefinition> {
  const roles = new Map<string, RoleDefinition>();
  for (const role of organizationRoles)
    roles.set(roleKey({ scope: "organization", role: role.id }), role);
  for (const template of templates) {
    for (const role of template.roles) {
      roles.set(roleKey({ scope: "space", template: template.id, role: role.id }), role);
    }
  }
  return roles;
}

export function createAccessPolicy(options: AccessPolicyOptions): AccessPolicy {
  const templates = options.templates ?? SHIPPED_SPACE_TEMPLATES;
  const organizationRoles = options.organizationRoles ?? ORGANIZATION_ROLES;
  validateSpaceTemplates(templates, organizationRoles);
  const owners = new Map<string, string>();
  for (const module of options.modules) {
    for (const permission of module.permissions) owners.set(permission, module.id);
  }
  const permissions = [
    ...new Set([
      ...(options.corePermissions ?? CORE_PERMISSIONS),
      ...options.modules.flatMap((module) => module.permissions),
      ...(options.connectors ?? []).flatMap((connector) => connector.permissions),
    ]),
  ];
  const roles = rolesByKey(organizationRoles, templates);
  // The client's own verbs (`clientOnly`): no role outside the client template holds them, whatever its patterns say.
  const clientOnly = options.modules.flatMap((module) => module.clientOnly ?? []);
  const granted = new Map(
    [...roles].map(([key, role]) => [
      key,
      new Set(
        permissionsOfRole(
          role,
          permissions,
          key.startsWith(`${CLIENT_TEMPLATE_ID}:`) ? [] : clientOnly,
        ),
      ),
    ]),
  );
  const empty: ReadonlySet<string> = new Set();
  const given = (ref: RoleRef) => granted.get(roleKey(ref)) ?? empty;
  return {
    permissions,
    templates,
    organizationRoles,
    template: (id) => templates.find((template) => template.id === id),
    role: (ref) => roles.get(roleKey(ref)),
    rolePermissions: (ref) => [...given(ref)],
    moduleOf: (permission) => owners.get(permission),
    allows(permission, paths) {
      const module = owners.get(permission);
      return paths.some(
        (path) =>
          given(path.role).has(permission) &&
          (module === undefined || path.enabledModules === null || path.enabledModules.has(module)),
      );
    },
  };
}
