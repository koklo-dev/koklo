/**
 * Roles and entry applications (TK-114d, B651, B652). A role has an entry application if it is in the `acteurs` of an
 * `app` component, or if it exchanges a message with an `app` component in a technical flow. A flow is direct when one of
 * its messages goes from a role to a `service`, `store` or `queue` component (or the reverse), `alt` blocks included; an
 * `ext` or `app` component, or an unknown target, does not make it a direct flow. Pure; shared by coverage, the takeover
 * of flows (worker) and the actors of a zone (API).
 */

/** Flow item as the file writes it: `de`/`vers` message, `alt` block (its messages), separator. */
export type FlowItemInput = {
  readonly de?: string;
  readonly vers?: string;
  readonly bloc?: string;
  readonly messages?: readonly FlowItemInput[];
};
export type RoleComponent = {
  readonly id: string;
  readonly type?: string;
  readonly acteurs?: readonly string[];
};
export type RoleFlow = { readonly id: string; readonly messages?: readonly FlowItemInput[] };

export type Exchange = { readonly de: string; readonly vers: string };

/** Component types a role should never call directly (B652). */
export const DIRECT_COMPONENT_TYPES: ReadonlySet<string> = new Set(["service", "store", "queue"]);

export const isRoleId = (id: string): boolean => id.startsWith("RL-");

/** Messages of a flow in order, `alt` blocks included; a separator carries none. */
export function exchangesOf(items: readonly FlowItemInput[] | undefined): Exchange[] {
  return (items ?? []).flatMap((item): Exchange[] => {
    if (item.bloc !== undefined) return item.bloc === "alt" ? exchangesOf(item.messages) : [];
    return typeof item.de === "string" && typeof item.vers === "string"
      ? [{ de: item.de, vers: item.vers }]
      : [];
  });
}

const typesOf = (components: readonly RoleComponent[]): Map<string, string> =>
  new Map(components.map((component) => [component.id, component.type ?? ""]));

/** The role and the component of a message that links a role to a component, otherwise `undefined`. */
export function roleSideOf(exchange: Exchange): { role: string; component: string } | undefined {
  if (isRoleId(exchange.de) && !isRoleId(exchange.vers))
    return { role: exchange.de, component: exchange.vers };
  if (isRoleId(exchange.vers) && !isRoleId(exchange.de))
    return { role: exchange.vers, component: exchange.de };
  return undefined;
}

/**
 * Entry applications of each role, in order: those that list it in `acteurs` (component order), then
 * those it exchanges with in a flow (flow order).
 */
export function entryAppsOf(
  components: readonly RoleComponent[],
  flows: readonly RoleFlow[],
): Map<string, string[]> {
  const types = typesOf(components);
  const apps = new Map<string, string[]>();
  const add = (role: string, app: string) => {
    const list = apps.get(role) ?? [];
    if (!list.includes(app)) list.push(app);
    apps.set(role, list);
  };
  for (const component of components) {
    if (component.type !== "app") continue;
    for (const role of component.acteurs ?? []) add(role, component.id);
  }
  for (const flow of flows) {
    for (const exchange of exchangesOf(flow.messages)) {
      const side = roleSideOf(exchange);
      if (side !== undefined && types.get(side.component) === "app") add(side.role, side.component);
    }
  }
  return apps;
}

/** True if a message of the flow links a role to a known `service`, `store` or `queue` component (B652). */
export function isDirectFlow(flow: RoleFlow, types: ReadonlyMap<string, string>): boolean {
  return exchangesOf(flow.messages).some((exchange) => {
    const side = roleSideOf(exchange);
    return side !== undefined && DIRECT_COMPONENT_TYPES.has(types.get(side.component) ?? "");
  });
}

/** Roles without an entry application (input order) and direct flows (flow order). */
export function roleCoverage(
  roles: readonly string[],
  components: readonly RoleComponent[],
  flows: readonly RoleFlow[],
): { rolesWithoutApp: string[]; directFlows: string[] } {
  const apps = entryAppsOf(components, flows);
  const types = typesOf(components);
  return {
    rolesWithoutApp: roles.filter((role) => (apps.get(role) ?? []).length === 0),
    directFlows: flows.filter((flow) => isDirectFlow(flow, types)).map((flow) => flow.id),
  };
}
