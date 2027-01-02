import {
  compareVersions,
  coreOperationSpecs,
  formatVersion,
  handedToClient,
  isSigned,
  type VersionState,
} from "@koklo/contract";
import {
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  members,
  organizations,
  projects,
  projectVersions,
  users,
  versionSubmissions,
} from "@koklo/db";
import { type AnyOperation, defineOperation } from "@koklo/kit";
import { and, asc, eq, inArray, min } from "drizzle-orm";
import type { Access } from "../access.ts";
import type { ApiDeps } from "../deps.ts";
import { spacesOf } from "./context.ts";
import { type CurrentVersion, currentVersionsOf, stageOf } from "./projects.ts";

export interface ClientDesktopDeps {
  readonly api: ApiDeps;
  readonly access: Access;
}

const nothing = () => ({
  kind: "team" as const,
  agency: null,
  spaces: [],
  projects: [],
});

/**
 * The spaces a person reaches (cut to `reached`, the token's when it has one) and whether she is on the client side: she
 * holds no role on the organization and every space she reaches is a Client space. Anyone else is on the team's side.
 * The desktop and Koklo's client voice (KO-308) both ask it, so they never disagree about who is a client.
 */
export async function clientSpacesOf(
  { db, access }: { readonly db: Database; readonly access: Access },
  actor: Parameters<Access["accessibleSpaceIds"]>[0],
  organizationId: string,
  reached: ReadonlySet<string>,
) {
  const [accessible, organizationGrants] = await Promise.all([
    access.accessibleSpaceIds(actor, organizationId),
    actor.kind === "system"
      ? []
      : db
          .select({ id: coreRoleGrants.id })
          .from(coreRoleGrants)
          .where(
            and(
              eq(coreRoleGrants.organizationId, organizationId),
              eq(coreRoleGrants.userId, actor.userId),
              eq(coreRoleGrants.scope, "organization"),
            ),
          ),
  ]);
  const spaceIds = new Set([...accessible].filter((id) => reached.has(id)));
  const spaces =
    spaceIds.size === 0
      ? []
      : await db
          .select({ id: coreSpaces.id, name: coreSpaces.name, template: coreSpaces.template })
          .from(coreSpaces)
          .where(
            and(
              eq(coreSpaces.organizationId, organizationId),
              inArray(coreSpaces.id, [...spaceIds]),
            ),
          )
          .orderBy(asc(coreSpaces.createdAt), asc(coreSpaces.id));
  const clientSide =
    organizationGrants.length === 0 &&
    spaces.length > 0 &&
    spaces.every((space) => space.template === "client");
  return { clientSide, spaces, organizationGrant: organizationGrants.length > 0 };
}

/**
 * The projects with a version handed to the client (`handedToClient`, KO-507): what she reads of a version shows from
 * then on, whatever the current version is (back in framing with her changes, or the next one once she signed).
 */
async function handedProjectsOf(db: Database, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ projectId: projectVersions.projectId, state: projectVersions.state })
    .from(projectVersions)
    .innerJoin(versionSubmissions, eq(versionSubmissions.versionId, projectVersions.id))
    .where(inArray(projectVersions.projectId, [...ids]));
  return new Set(
    rows
      .filter((row) => handedToClient({ state: row.state as VersionState, submitted: true }))
      .map((row) => row.projectId),
  );
}

/**
 * The version being prepared after one she signed, for each project (KO-608): the project's current version (the lowest
 * unsigned one) when a signed version comes before it, with the last signed one and whether it is delivered.
 */
async function releasesOf(
  db: Database,
  ids: readonly string[],
): Promise<Map<string, { version: string; signed: string; live: boolean }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      projectId: projectVersions.projectId,
      major: projectVersions.major,
      minor: projectVersions.minor,
      patch: projectVersions.patch,
      state: projectVersions.state,
    })
    .from(projectVersions)
    .where(inArray(projectVersions.projectId, [...ids]));
  const releases = new Map<string, { version: string; signed: string; live: boolean }>();
  for (const id of ids) {
    const versions = rows.filter((row) => row.projectId === id).sort(compareVersions);
    const next = versions.findIndex((row) => !isSigned(row.state as VersionState));
    const signed = versions.slice(0, next === -1 ? 0 : next).at(-1);
    const current = next === -1 ? undefined : versions[next];
    if (!current || !signed) continue;
    releases.set(id, {
      version: formatVersion(current),
      signed: formatVersion(signed),
      live: signed.state === "delivered",
    });
  }
  return releases;
}

/**
 * The version she is trying, for each project (KO-1013): the lowest one in acceptance. Her desktop goes by it rather than
 * by the next version the team already frames (a change request of hers planned in v0.2.0 opens it): her trials and the
 * report to sign wait for her until Delivery sets it delivered.
 */
async function triedVersionsOf(
  db: Database,
  ids: readonly string[],
): Promise<Map<string, CurrentVersion>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(projectVersions)
    .where(
      and(inArray(projectVersions.projectId, [...ids]), eq(projectVersions.state, "acceptance")),
    );
  const tried = new Map<string, CurrentVersion>();
  for (const row of [...rows].sort(compareVersions)) {
    if (!tried.has(row.projectId)) tried.set(row.projectId, { ...row, first: false });
  }
  return tried;
}

/**
 * What a person on the client side has on her desktop (KO-306): her Client spaces, what is enabled in each, and the projects
 * shared with them. It is read through `access`, so it holds nothing she could not read through another operation, and
 * it never names anyone of the agency but the person who shared the project with her space. Anyone who holds a role on
 * the organization or a space that is not a Client space is on the team's side: she is told so and given nothing. A token limited to a space
 * reaches that space only.
 */
function desktopGet({ api, access }: ClientDesktopDeps) {
  return defineOperation({
    ...coreOperationSpecs.desktopGet,
    async run({ ctx }) {
      if (ctx.actor.kind === "system") return nothing();
      const { organizationId } = ctx;
      const { clientSide, spaces } = await clientSpacesOf(
        { db: api.db, access },
        ctx.actor,
        organizationId,
        await spacesOf(ctx),
      );
      if (!clientSide) return nothing();

      const ids = spaces.map((space) => space.id);
      const [moduleRows, shares, visible, [organization]] = await Promise.all([
        api.db
          .select({ spaceId: coreSpaceModules.spaceId, moduleId: coreSpaceModules.moduleId })
          .from(coreSpaceModules)
          .where(
            and(
              eq(coreSpaceModules.organizationId, organizationId),
              inArray(coreSpaceModules.spaceId, ids),
            ),
          ),
        api.db
          .select({
            projectId: coreShares.resourceId,
            spaceId: coreShares.toSpaceId,
            by: coreShares.createdBy,
            at: coreShares.createdAt,
          })
          .from(coreShares)
          .where(
            and(
              eq(coreShares.organizationId, organizationId),
              eq(coreShares.resourceKind, "project"),
              inArray(coreShares.toSpaceId, ids),
            ),
          )
          .orderBy(asc(coreShares.createdAt)),
        access.visibleProjectIds(ctx.actor, organizationId),
        api.db
          .select({ name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, organizationId)),
      ]);
      // Only what is shared with her spaces and that she may read; the first share gives the space and names the contact.
      const shown = new Map<string, { spaceId: string; by: string | null }>();
      for (const share of shares) {
        if (visible.has(share.projectId) && !shown.has(share.projectId)) {
          shown.set(share.projectId, { spaceId: share.spaceId, by: share.by });
        }
      }
      const sharers = [...new Set([...shown.values()].flatMap((entry) => entry.by ?? []))];
      const projectIds = [...shown.keys()];
      const [rows, published, people] = await Promise.all([
        projectIds.length === 0
          ? []
          : api.db
              .select({ id: projects.id })
              .from(projects)
              .where(
                and(eq(projects.organizationId, organizationId), inArray(projects.id, projectIds)),
              )
              .orderBy(asc(projects.createdAt)),
        projectIds.length === 0
          ? []
          : api.db
              .select({ projectId: coreEvents.projectId, at: min(coreEvents.occurredAt) })
              .from(coreEvents)
              .where(
                and(
                  eq(coreEvents.organizationId, organizationId),
                  eq(coreEvents.name, "idea.published"),
                  inArray(coreEvents.projectId, projectIds),
                ),
              )
              .groupBy(coreEvents.projectId),
        // The contact is a person who is still in the organization: whoever left is no one to call.
        sharers.length === 0
          ? []
          : api.db
              .select({ id: users.id, name: users.name })
              .from(users)
              .innerJoin(
                members,
                and(eq(members.userId, users.id), eq(members.organizationId, organizationId)),
              )
              .where(inArray(users.id, sharers)),
      ]);
      const [current, tried, handed, releases] = await Promise.all([
        currentVersionsOf(
          api,
          rows.map((row) => row.id),
        ),
        triedVersionsOf(
          api.db,
          rows.map((row) => row.id),
        ),
        handedProjectsOf(
          api.db,
          rows.map((row) => row.id),
        ),
        releasesOf(
          api.db,
          rows.map((row) => row.id),
        ),
      ]);
      const versions = new Map(
        rows.map((row) => [row.id, tried.get(row.id) ?? current.get(row.id)]),
      );
      const publishedAt = new Map(published.map((row) => [row.projectId, row.at]));
      const nameOf = new Map(people.map((person) => [person.id, person.name]));
      return {
        kind: "client" as const,
        agency: organization?.name ?? null,
        spaces: spaces.map((space) => ({
          id: space.id,
          name: space.name,
          modules: moduleRows
            .filter((row) => row.spaceId === space.id)
            .map((row) => row.moduleId)
            .sort(),
        })),
        projects: rows.map((row) => {
          const at = publishedAt.get(row.id) ?? null;
          const share = shown.get(row.id);
          const contact = share?.by ? nameOf.get(share.by) : undefined;
          return {
            id: row.id,
            spaceId: share?.spaceId ?? "",
            stage: stageOf(versions.get(row.id), at !== null),
            versionHanded: handed.has(row.id),
            accepted: (versions.get(row.id)?.acceptedAt ?? null) !== null,
            release: releases.get(row.id) ?? null,
            ideaPublishedAt: at?.toISOString() ?? null,
            contact: contact ? { name: contact } : null,
          };
        }),
      };
    },
  });
}

export function clientDesktopOperations(deps: ClientDesktopDeps): readonly AnyOperation[] {
  return [desktopGet(deps)];
}
