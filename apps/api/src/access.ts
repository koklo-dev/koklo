import {
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  members,
  projects,
} from "@koklo/db";
import { type EventRuntime, type OperationCall, performOperation } from "@koklo/events";
import {
  type AccessPath,
  type AccessPolicy,
  type AnyOperation,
  Forbidden,
  type Actor as KitActor,
  type OperationOutput,
  type RoleRef,
} from "@koklo/kit";
import { and, eq } from "drizzle-orm";

/**
 * `can(actor, permission, resource)` (ADR 0006): the union of the roles the actor holds on the scopes containing the
 * resource (the organization, its space, the project, and the spaces a project is shared with), each limited to the
 * modules enabled where it applies. The three doors ask it before running an operation (KO-003, KO-004, KO-005).
 */
export type AccessResource =
  | { readonly type: "organization"; readonly id: string }
  | { readonly type: "space"; readonly id: string }
  | { readonly type: "project"; readonly id: string };

type Grant = { readonly scope: string; readonly scopeId: string; readonly role: string };
type SpaceFacts = { readonly template: string; readonly modules: ReadonlySet<string> };

/** What the actor's access in one organization depends on, read in a few queries. */
interface Facts {
  readonly grants: readonly Grant[];
  readonly spaces: ReadonlyMap<string, SpaceFacts>;
  /** Project id → the spaces it is shared with. */
  readonly projectShares: ReadonlyMap<string, readonly string[]>;
}

/** Where a resource sits: its space (none for the organization itself) and its project. */
export interface ResourceLocation {
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
}

export interface Access {
  can(actor: KitActor, permission: string, resource: AccessResource): Promise<boolean>;
  /** Where a resource sits (its organization, space and project); undefined when it does not exist. */
  whereIs(resource: AccessResource): Promise<ResourceLocation | undefined>;
  /** Throws `Forbidden` when `can` says no. */
  authorize(actor: KitActor, permission: string, resource: AccessResource): Promise<void>;
  /** The projects of the organization the actor may read (`project.read`). */
  visibleProjectIds(actor: KitActor, organizationId: string): Promise<ReadonlySet<string>>;
  /** The projects of the organization on which the actor holds a permission (`team.members`: the agency's roles). */
  projectIdsWith(
    actor: KitActor,
    organizationId: string,
    permission: string,
  ): Promise<ReadonlySet<string>>;
  /**
   * The members of the resource's organization who hold a permission on it, among `among` when given: every member
   * is checked from the grants, spaces and shares read once (never one `can` per member). Nobody for a resource that
   * does not exist; someone who left the organization is never listed.
   */
  holding(
    permission: string,
    resource: AccessResource,
    among?: readonly string[],
  ): Promise<readonly string[]>;
  /** The spaces of the organization the actor may read (`space.read`); shared resources are not counted. */
  accessibleSpaceIds(actor: KitActor, organizationId: string): Promise<ReadonlySet<string>>;
  /**
   * The name keys of the roles that give a permission (`kit.role.owner`…), organization roles first: what a refusal
   * tells the caller, so a person or an agent knows whom to ask (KO-004).
   */
  holdersOf(permission: string): readonly string[];
}

const intersect = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  new Set([...a].filter((value) => b.has(value)));

async function loadSpaces(db: Database, organizationId: string) {
  const [spaceRows, moduleRows] = await Promise.all([
    db
      .select({ id: coreSpaces.id, template: coreSpaces.template })
      .from(coreSpaces)
      .where(eq(coreSpaces.organizationId, organizationId)),
    db
      .select({ spaceId: coreSpaceModules.spaceId, moduleId: coreSpaceModules.moduleId })
      .from(coreSpaceModules)
      .where(eq(coreSpaceModules.organizationId, organizationId)),
  ]);
  const spaces = new Map<string, { template: string; modules: Set<string> }>();
  for (const row of spaceRows) spaces.set(row.id, { template: row.template, modules: new Set() });
  for (const row of moduleRows) spaces.get(row.spaceId)?.modules.add(row.moduleId);
  return spaces;
}

/** Project id → the spaces it is shared with. */
async function loadShares(
  db: Database,
  organizationId: string,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const rows = await db
    .select({ projectId: coreShares.resourceId, spaceId: coreShares.toSpaceId })
    .from(coreShares)
    .where(
      and(eq(coreShares.organizationId, organizationId), eq(coreShares.resourceKind, "project")),
    );
  const projectShares = new Map<string, string[]>();
  for (const share of rows) {
    projectShares.set(share.projectId, [
      ...(projectShares.get(share.projectId) ?? []),
      share.spaceId,
    ]);
  }
  return projectShares;
}

async function loadFacts(db: Database, organizationId: string, userId: string): Promise<Facts> {
  const [membership, grants, spaces, shares] = await Promise.all([
    db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.organizationId, organizationId), eq(members.userId, userId))),
    db
      .select({
        scope: coreRoleGrants.scope,
        scopeId: coreRoleGrants.scopeId,
        role: coreRoleGrants.role,
      })
      .from(coreRoleGrants)
      .where(
        and(eq(coreRoleGrants.organizationId, organizationId), eq(coreRoleGrants.userId, userId)),
      ),
    loadSpaces(db, organizationId),
    loadShares(db, organizationId),
  ]);
  const projectShares = shares;
  // Someone who left the organization keeps no access, even if a grant was left behind.
  return { grants: membership.length > 0 ? grants : [], spaces, projectShares };
}

function spaceRole(space: SpaceFacts, role: string): RoleRef {
  return { scope: "space", template: space.template, role };
}

/** Roles held on the organization, on the resource's space or on the project itself. */
function directPaths(
  facts: Facts,
  at: ResourceLocation,
  home: SpaceFacts | undefined,
): AccessPath[] {
  return facts.grants.flatMap((grant): AccessPath[] => {
    if (grant.scope === "organization") {
      const role: RoleRef = { scope: "organization", role: grant.role };
      return [{ role, enabledModules: home?.modules ?? null }];
    }
    const reaches =
      (grant.scope === "space" && grant.scopeId === at.spaceId) ||
      (grant.scope === "project" && grant.scopeId === at.projectId);
    return home && reaches
      ? [{ role: spaceRole(home, grant.role), enabledModules: home.modules }]
      : [];
  });
}

/** Roles held on the spaces a project is shared with. */
function sharedPaths(
  facts: Facts,
  at: ResourceLocation,
  home: SpaceFacts | undefined,
): AccessPath[] {
  if (home === undefined || at.projectId === null) return [];
  return (facts.projectShares.get(at.projectId) ?? []).flatMap((target) => {
    const shared = facts.spaces.get(target);
    if (!shared) return [];
    // The data lives in the home space and is used from the target space: the module must be on in both.
    const enabledModules = intersect(home.modules, shared.modules);
    return facts.grants
      .filter((grant) => grant.scope === "space" && grant.scopeId === target)
      .map((grant) => ({ role: spaceRole(shared, grant.role), enabledModules }));
  });
}

/** Every role the actor holds that reaches the location, with the modules enabled where it applies. */
function pathsTo(facts: Facts, at: ResourceLocation): AccessPath[] {
  const home = at.spaceId === null ? undefined : facts.spaces.get(at.spaceId);
  return [...directPaths(facts, at, home), ...sharedPaths(facts, at, home)];
}

/** The platform itself (jobs) acts with every organization role, still limited to enabled modules. */
function systemPaths(policy: AccessPolicy, facts: Facts, at: ResourceLocation): AccessPath[] {
  const enabledModules =
    at.spaceId === null ? null : (facts.spaces.get(at.spaceId)?.modules ?? new Set());
  return policy.organizationRoles.map((role) => ({
    role: { scope: "organization", role: role.id },
    enabledModules,
  }));
}

async function locate(
  db: Database,
  resource: AccessResource,
): Promise<ResourceLocation | undefined> {
  if (resource.type === "organization") {
    return { organizationId: resource.id, spaceId: null, projectId: null };
  }
  if (resource.type === "space") {
    const [space] = await db
      .select({ organizationId: coreSpaces.organizationId })
      .from(coreSpaces)
      .where(eq(coreSpaces.id, resource.id));
    return space && { organizationId: space.organizationId, spaceId: resource.id, projectId: null };
  }
  const [project] = await db
    .select({ organizationId: projects.organizationId, spaceId: projects.spaceId })
    .from(projects)
    .where(eq(projects.id, resource.id));
  return project && { ...project, projectId: resource.id };
}

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** The name keys of the roles that give a permission, organization roles first. */
function roleHolders(policy: AccessPolicy): (permission: string) => readonly string[] {
  const refs: RoleRef[] = [
    ...policy.organizationRoles.map((role): RoleRef => ({ scope: "organization", role: role.id })),
    ...policy.templates.flatMap((template) =>
      template.roles.map(
        (role): RoleRef => ({ scope: "space", template: template.id, role: role.id }),
      ),
    ),
  ];
  return (permission) => [
    ...new Set(
      refs
        .filter((ref) => policy.rolePermissions(ref).includes(permission))
        .flatMap((ref) => policy.role(ref)?.name ?? []),
    ),
  ];
}

export function createAccess(db: Database, policy: AccessPolicy): Access {
  const factsOf = async (actor: KitActor, organizationId: string): Promise<Facts> =>
    actor.kind === "system"
      ? { grants: [], spaces: await loadSpaces(db, organizationId), projectShares: new Map() }
      : loadFacts(db, organizationId, actor.userId);
  const allows = (actor: KitActor, facts: Facts, permission: string, at: ResourceLocation) =>
    policy.allows(
      permission,
      actor.kind === "system" ? systemPaths(policy, facts, at) : pathsTo(facts, at),
    );

  const holdersOf = roleHolders(policy);

  const access: Access = {
    holdersOf,
    async whereIs(resource) {
      if (resource.type !== "organization" && !isUuid(resource.id)) return undefined;
      return locate(db, resource);
    },
    async can(actor, permission, resource) {
      const at = await access.whereIs(resource);
      if (!at) return false;
      return allows(actor, await factsOf(actor, at.organizationId), permission, at);
    },
    async authorize(actor, permission, resource) {
      if (await access.can(actor, permission, resource)) return;
      throw new Forbidden({ message: `${permission} refused on ${resource.type} ${resource.id}` });
    },
    visibleProjectIds: (actor, organizationId) =>
      access.projectIdsWith(actor, organizationId, "project.read"),
    async projectIdsWith(actor, organizationId, permission) {
      const [facts, rows] = await Promise.all([
        factsOf(actor, organizationId),
        db
          .select({ id: projects.id, spaceId: projects.spaceId })
          .from(projects)
          .where(eq(projects.organizationId, organizationId)),
      ]);
      const at = (row: (typeof rows)[number]) => ({
        organizationId,
        spaceId: row.spaceId,
        projectId: row.id,
      });
      return new Set(
        rows.filter((row) => allows(actor, facts, permission, at(row))).map((row) => row.id),
      );
    },
    async holding(permission, resource, among) {
      const at = await access.whereIs(resource);
      if (!at) return [];
      const wanted = among === undefined ? undefined : new Set(among);
      const [memberRows, grantRows, spaces, shares] = await Promise.all([
        db
          .select({ userId: members.userId })
          .from(members)
          .where(eq(members.organizationId, at.organizationId)),
        db
          .select({
            userId: coreRoleGrants.userId,
            scope: coreRoleGrants.scope,
            scopeId: coreRoleGrants.scopeId,
            role: coreRoleGrants.role,
          })
          .from(coreRoleGrants)
          .where(eq(coreRoleGrants.organizationId, at.organizationId)),
        loadSpaces(db, at.organizationId),
        loadShares(db, at.organizationId),
      ]);
      const grantsOf = new Map<string, Grant[]>();
      for (const { userId, ...grant } of grantRows) {
        grantsOf.set(userId, [...(grantsOf.get(userId) ?? []), grant]);
      }
      return [...new Set(memberRows.map((row) => row.userId))].filter(
        (userId) =>
          (wanted === undefined || wanted.has(userId)) &&
          policy.allows(
            permission,
            pathsTo({ grants: grantsOf.get(userId) ?? [], spaces, projectShares: shares }, at),
          ),
      );
    },
    async accessibleSpaceIds(actor, organizationId) {
      const facts = await factsOf(actor, organizationId);
      const at = (spaceId: string) => ({ organizationId, spaceId, projectId: null });
      return new Set(
        [...facts.spaces.keys()].filter((id) => allows(actor, facts, "space.read", at(id))),
      );
    },
  };
  return access;
}

/**
 * Runs an operation the way a door will (KO-003): the permission first, on the resource the call is about, then the
 * operation, which for a write commits together with its events and its activity log entry (KO-007). Nothing runs
 * when the permission is refused.
 */
export async function callOperation<Op extends AnyOperation>(
  access: Access,
  runtime: EventRuntime,
  call: OperationCall<Op>,
  resource: AccessResource,
): Promise<OperationOutput<Op>> {
  // The actor does not depend on the executor: the context is only built here to read it.
  const { actor } = call.contextFor(runtime.db);
  await access.authorize(actor, call.operation.permission, resource);
  return performOperation(runtime, call);
}
