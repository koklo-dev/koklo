import { coreShares, type Database, members, organizations, projects, users } from "@koklo/db";
import { isProposalOperation, NotFound } from "@koklo/kit";
import { and, asc, eq } from "drizzle-orm";
import type { Access } from "../access.ts";
import { clientSpacesOf } from "../operations/client-desktop.ts";
import { type OperationRegistry, OWN_PERMISSION } from "../operations/registry.ts";
import { isNestedAgentOperation } from "./operations.ts";

/**
 * What Koklo knows of a person who is a client of the agency (KO-308): the names it speaks of and the operations her
 * role holds on her project. It is read from the same facts as her desktop (`clientSpacesOf`), never from what she says.
 */
export interface ClientStanding {
  readonly agency: string;
  readonly project: string;
  /** The person at the agency who shared the project with her; null when that person left. */
  readonly contact: string | null;
  /** The operations that become her tools: the ones her role holds on this project, from the modules she sees. */
  readonly operations: ReadonlySet<string>;
}

export interface ClientStandingScope {
  readonly organizationId: string;
  readonly userId: string;
  readonly onlySpaceId?: string | null | undefined;
}

export type ClientStandingOf = (
  scope: ClientStandingScope,
  projectId: string,
) => Promise<ClientStanding | null>;

export interface ClientStandingOptions {
  readonly db: Database;
  readonly access: Access;
  /** Read at each call: the registry is built after the turns that use this. */
  readonly registry: () => OperationRegistry;
}

/**
 * The operations a client's Koklo may call: those of the modules that give her a view of their own (`apps[].client`),
 * that she holds the permission of on her project. The platform's own operations (tokens, search, the bell, sync,
 * activity, the team...) are never among them, nor are proposals and the calls that start a model run.
 */
export function clientStandingOf(options: ClientStandingOptions): ClientStandingOf {
  const { db, access } = options;
  return async (scope, projectId) => {
    const actor = { kind: "person", userId: scope.userId } as const;
    const reached = new Set(await access.accessibleSpaceIds(actor, scope.organizationId));
    const limited = scope.onlySpaceId
      ? new Set(reached.has(scope.onlySpaceId) ? [scope.onlySpaceId] : [])
      : reached;
    const { organizationGrant, spaces } = await clientSpacesOf(
      { db, access },
      actor,
      scope.organizationId,
      limited,
    );
    // The team's side is decided by what she holds, never by what she reaches: a role on the organization, or a space
    // that is not a client's. A person who holds neither and reaches nothing (unshared, removed, or a token whose space is
    // gone) is no one's Koklo: she never falls back to the team's.
    if (organizationGrant) return null;
    if (spaces.length === 0) {
      throw new NotFound({ message: `project ${projectId} not found` });
    }
    if (!spaces.every((space) => space.template === "client")) return null;
    const resource = { type: "project", id: projectId } as const;
    // A project that is not hers is not found, as on every other door; she never falls back to the team's Koklo.
    if (!(await access.can(actor, "project.read", resource))) {
      throw new NotFound({ message: `project ${projectId} not found` });
    }
    const registry = options.registry();
    const withClientView = new Set(
      registry.modules.filter((module) => module.apps?.some((app) => app.client)).map((m) => m.id),
    );
    const operations = new Set<string>();
    for (const entry of registry.operations) {
      const { operation } = entry;
      if (
        entry.platform ||
        !withClientView.has(entry.ownerId) ||
        operation.permission === OWN_PERMISSION ||
        isProposalOperation(operation) ||
        isNestedAgentOperation(operation)
      ) {
        continue;
      }
      if (await access.can(actor, operation.permission, resource)) operations.add(operation.id);
    }
    const [[organization], [project], [share]] = await Promise.all([
      db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, scope.organizationId)),
      db
        .select({ name: projects.name })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.organizationId, scope.organizationId))),
      db
        .select({ by: coreShares.createdBy })
        .from(coreShares)
        .where(
          and(
            eq(coreShares.organizationId, scope.organizationId),
            eq(coreShares.resourceKind, "project"),
            eq(coreShares.resourceId, projectId),
          ),
        )
        .orderBy(asc(coreShares.createdAt))
        .limit(1),
    ]);
    // The contact is a person who is still in the organization: whoever left is no one to name.
    const [contact] = share?.by
      ? await db
          .select({ name: users.name })
          .from(users)
          .innerJoin(
            members,
            and(eq(members.userId, users.id), eq(members.organizationId, scope.organizationId)),
          )
          .where(eq(users.id, share.by))
      : [];
    return {
      agency: organization?.name ?? "",
      project: project?.name ?? "",
      contact: contact?.name ?? null,
      operations,
    };
  };
}
