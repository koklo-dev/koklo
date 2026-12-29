import {
  compareVersions,
  coreOperationSpecs,
  currentVersionOf,
  FIRST_VERSION,
  formatVersion,
  PROJECT_WRITE_PERMISSION,
  projectColorOf,
  type Role,
  stageOfVersion,
  TEAM_MEMBERS_PERMISSION,
} from "@koklo/contract";
import {
  coreEvents,
  githubInstallations,
  llmCredentials,
  members,
  organizations,
  projects,
  projectVersions,
  specEntities,
  syncConflicts,
  users,
  versionFollows,
} from "@koklo/db";
import {
  type AnyOperation,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import {
  ConflictNotFoundError,
  LockedVersionError,
  readSyncStatus,
  resolveConflict,
} from "@koklo/sync";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Access } from "../access.ts";
import type { ApiDeps } from "../deps.ts";
import { kitMessage } from "../messages.ts";

/** What the core's operations ported from the hand-written routes (KO-019) reach besides the scoped `ctx.db`. */
export interface ProjectOperationsDeps {
  readonly api: ApiDeps;
  /** `can`, for the projects the caller may read. */
  readonly access: Access;
  /** The module that declares each spec kind (`entities`): its `<module>.write` permission guards the kind's conflicts. */
  readonly kindOwners?: ReadonlyMap<string, string>;
}

/** The person who calls, or for whom their agent calls: her id, name and email, as git authors and logs need them. */
export async function personOf(api: ApiDeps, ctx: OperationContext) {
  if (ctx.actor.kind === "system") throw new Forbidden({ key: "kit.error.personOnly" });
  const [person] = await api.db
    .select({ id: users.id, name: users.name, email: users.email, image: users.image })
    .from(users)
    .where(eq(users.id, ctx.actor.userId));
  if (!person) throw new NotFound({ message: `Person ${ctx.actor.userId} does not exist` });
  return person;
}

/** The project the call is about, already located in the caller's organization by the pre-call checks. */
async function projectOf(api: ApiDeps, ctx: OperationContext, projectId: string) {
  const [project] = await api.db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.organizationId, ctx.organizationId)));
  if (!project) throw new NotFound({ message: `Project ${projectId} not found` });
  return project;
}

/**
 * The current version of each project (the lowest unsigned, ADR 0003), and whether it is the project's first. With a
 * person, the version her desktop follows instead, where she picked one (KO-603).
 */
export async function currentVersionsOf(
  api: ApiDeps,
  ids: readonly string[],
  follower: string | null = null,
) {
  const [rows, follows] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          api.db
            .select()
            .from(projectVersions)
            .where(inArray(projectVersions.projectId, [...ids])),
          follower === null
            ? Promise.resolve([])
            : api.db
                .select({ versionId: versionFollows.versionId })
                .from(versionFollows)
                .where(
                  and(
                    eq(versionFollows.userId, follower),
                    inArray(versionFollows.projectId, [...ids]),
                  ),
                ),
        ]);
  const followed = new Set(follows.map((row) => row.versionId));
  return new Map(
    ids.map((id) => {
      const versions = rows.filter((row) => row.projectId === id).sort(compareVersions);
      const current = versions.find((row) => followed.has(row.id)) ?? currentVersionOf(versions);
      return [id, current && { ...current, first: current.id === versions[0]?.id }] as const;
    }),
  );
}

/** A project's current version, as its view and the client's desktop tell it. */
export type CurrentVersion = NonNullable<
  Awaited<ReturnType<typeof currentVersionsOf>> extends ReadonlyMap<string, infer V> ? V : never
>;

/**
 * The stage told for a project, from its current version. Every project has one (the database gives v0.1.0 at creation);
 * without it, the project reads as v0.1.0 in framing.
 */
export const stageOf = (version: CurrentVersion | undefined, ideaPublished: boolean) =>
  stageOfVersion(version ?? { state: "framing" }, {
    first: version?.first ?? true,
    ideaPublished,
  });

/** What a project's view needs besides its row: whether the caller is of the agency, and how far the idea is. */
export interface ProjectFacts {
  /** The agency's roles hold `team.members`; the client side does not and is told no version, no stage. */
  readonly agency: boolean;
  /** The idea was published (`idea.published`): the first version is in framing, else still at the idea. */
  readonly ideaPublished: boolean;
  /** The agency's: the version the person's desktop follows (KO-603); the client's: the current one. */
  readonly version?: CurrentVersion | undefined;
}

/** The one version number the client side is told: the version handed to her to validate (KO-506). */
const givenToClient = (version: CurrentVersion | undefined): string | null =>
  version?.state === "with_client" ? formatVersion(version) : null;

/**
 * The project as the caller may read it. The stage is the agency's alone, and so is the version but the one handed to the
 * client to validate: a Client's call never carries the rest, whatever door it comes through (ux-rules, "Client side").
 */
export const projectView = (row: typeof projects.$inferSelect, facts: ProjectFacts) => ({
  id: row.id,
  name: row.name,
  // The agency's repository is the agency's: the client side is told none of it.
  repoOwner: facts.agency ? row.repoOwner : null,
  repoName: facts.agency ? row.repoName : null,
  branch: facts.agency ? row.branch : null,
  description: row.description,
  contentLocale: row.contentLocale,
  color: projectColorOf(row.id),
  version: facts.agency
    ? facts.version
      ? formatVersion(facts.version)
      : FIRST_VERSION
    : givenToClient(facts.version),
  stage: facts.agency ? stageOf(facts.version, facts.ideaPublished) : null,
});

/** The facts of some of the organization's projects for the caller, in three queries. */
export async function projectFactsOf(
  { api, access }: ProjectOperationsDeps,
  ctx: OperationContext,
  ids: readonly string[],
): Promise<ReadonlyMap<string, ProjectFacts>> {
  if (ids.length === 0) return new Map();
  const follower = ctx.actor.kind === "system" ? null : ctx.actor.userId;
  const [agency, published, versions, followed] = await Promise.all([
    access.projectIdsWith(ctx.actor, ctx.organizationId, TEAM_MEMBERS_PERMISSION),
    api.db
      .selectDistinct({ projectId: coreEvents.projectId })
      .from(coreEvents)
      .where(
        and(
          eq(coreEvents.organizationId, ctx.organizationId),
          eq(coreEvents.name, "idea.published"),
          inArray(coreEvents.projectId, [...ids]),
        ),
      ),
    currentVersionsOf(api, ids),
    // The agency's desktop follows the version each person picked (KO-603); the client side never does.
    currentVersionsOf(api, ids, follower),
  ]);
  const done = new Set(published.map((row) => row.projectId));
  return new Map(
    ids.map(
      (id) =>
        [
          id,
          {
            agency: agency.has(id),
            ideaPublished: done.has(id),
            version: (agency.has(id) ? followed : versions).get(id),
          },
        ] as const,
    ),
  );
}

/** One project's view for the caller. */
export async function viewOf(
  deps: ProjectOperationsDeps,
  ctx: OperationContext,
  row: typeof projects.$inferSelect,
) {
  const facts = (await projectFactsOf(deps, ctx, [row.id])).get(row.id);
  return projectView(row, facts ?? { agency: false, ideaPublished: false });
}

/** An installation of the GitHub app the organization holds and that is not suspended. */
export async function installationOf(api: ApiDeps, organizationId: string, installationId: number) {
  const [row] = await api.db
    .select()
    .from(githubInstallations)
    .where(
      and(
        eq(githubInstallations.organizationId, organizationId),
        eq(githubInstallations.installationId, installationId),
        isNull(githubInstallations.suspendedAt),
      ),
    );
  return row;
}

/** Who is signed in (the screen asks it first, before any organization exists). */
function meGet({ api, access }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.meGet,
    async run({ ctx }) {
      const person = await personOf(api, ctx);
      const [saved] = await api.db
        .select({
          locale: users.locale,
          timeZone: users.timeZone,
          timeZoneAutomatic: users.timeZoneAutomatic,
          formatRegion: users.formatRegion,
        })
        .from(users)
        .where(eq(users.id, person.id));
      const rows = await api.db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          logo: organizations.logo,
          logoColor: organizations.logoColor,
          role: members.role,
          lastOpenedAt: members.lastOpenedAt,
          joinedAt: members.createdAt,
        })
        .from(members)
        .innerJoin(organizations, eq(organizations.id, members.organizationId))
        .where(eq(members.userId, person.id))
        .orderBy(asc(organizations.name));
      const counts = await Promise.all(
        rows.map(async (row) => (await access.visibleProjectIds(ctx.actor, row.id)).size),
      );
      const withKey = new Set(
        (
          await api.db
            .select({ organizationId: llmCredentials.organizationId })
            .from(llmCredentials)
            .where(
              and(
                inArray(
                  llmCredentials.organizationId,
                  rows.map((row) => row.id),
                ),
                isNull(llmCredentials.invalidatedAt),
              ),
            )
        ).map((row) => row.organizationId),
      );
      return {
        user: person,
        organizations: rows.map((row, index) => ({
          ...row,
          hasAiKey: withKey.has(row.id),
          role: row.role as Role,
          lastOpenedAt: row.lastOpenedAt?.toISOString() ?? null,
          joinedAt: row.joinedAt.toISOString(),
          projectCount: counts[index] ?? 0,
        })),
        // An empty organization id: someone who has none yet (`me.get` runs without one).
        activeOrganizationId: ctx.organizationId === "" ? null : ctx.organizationId,
        // Saved values only: what the request detected is never shown as confirmed (KO-110).
        preferences: {
          locale: saved?.locale ?? null,
          timeZone: saved?.timeZone ?? null,
          timeZoneAutomatic: saved?.timeZoneAutomatic ?? true,
          formatRegion: saved?.formatRegion ?? null,
        },
      };
    },
  });
}

/** The organization's projects the caller may read (`project.read`): all of them for its Owner and Admin. */
function projectsList({ api, access }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsList,
    async run({ ctx }) {
      const [rows, visible] = await Promise.all([
        api.db
          .select()
          .from(projects)
          .where(eq(projects.organizationId, ctx.organizationId))
          .orderBy(asc(projects.createdAt)),
        access.visibleProjectIds(ctx.actor, ctx.organizationId),
      ]);
      const shown = rows.filter((row) => visible.has(row.id));
      const facts = await projectFactsOf(
        { api, access },
        ctx,
        shown.map((row) => row.id),
      );
      return shown.map((row) =>
        projectView(row, facts.get(row.id) ?? { agency: false, ideaPublished: false }),
      );
    },
  });
}

/** One project the caller may read (`project.read`, checked on it before the call): the screen's Project info reads it. */
function projectsGet(deps: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsGet,
    async run({ input, ctx }) {
      return viewOf(deps, ctx, await projectOf(deps.api, ctx, input.projectId));
    },
  });
}

/**
 * Renames a project and rewrites its sentence (Owner and Admin, `project.manage`). Only what is given changes; the
 * repository keeps its name and the files of the spec are not touched: the project's name in Koklo is the database's.
 */
function projectsUpdate(deps: ProjectOperationsDeps) {
  // The log line is written from the input and the output alone; a rename keeps the name the project had (the same
  // input object goes to `run` and to `log`).
  const before = new WeakMap<object, string>();
  return defineOperation({
    ...coreOperationSpecs.projectsUpdate,
    async run({ input, ctx }) {
      if (input.name !== undefined) {
        const [current] = await deps.api.db
          .select({ name: projects.name })
          .from(projects)
          .where(
            and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
          );
        if (current) before.set(input, current.name);
      }
      const [row] = await deps.api.db
        .update(projects)
        .set({
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.description === undefined ? {} : { description: input.description }),
        })
        .where(
          and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
        )
        .returning();
      if (!row) throw new NotFound({ message: `Project ${input.projectId} not found` });
      return viewOf(deps, ctx, row);
    },
    log: ({ input, output }) => {
      const old = before.get(input);
      return old !== undefined && old !== output.name
        ? kitMessage("kit.log.projectRenamed", { old, name: output.name })
        : kitMessage("kit.log.projectUpdated", { name: output.name });
    },
  });
}

function syncStatus({ api }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.syncStatus,
    async run({ input, ctx }) {
      const project = await projectOf(api, ctx, input.projectId);
      const {
        type: _type,
        projectId: _id,
        ...status
      } = await readSyncStatus(api.db, input.projectId);
      return {
        ...status,
        repo: { owner: project.repoOwner, name: project.repoName, branch: project.branch },
      };
    },
  });
}

/** The "Retry" button after a failure: the sync runs now. */
function syncRetry({ api }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.syncRetry,
    async run({ input, ctx }) {
      await projectOf(api, ctx, input.projectId);
      return { queued: await api.requestSync(input.projectId, { immediate: true }) };
    },
    log: () => kitMessage("kit.log.syncRetried"),
  });
}

function conflictsList({ api, kindOwners }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.conflictsList,
    async run({ input, ctx }) {
      const rows = await api.db
        .select({ conflict: syncConflicts, kind: specEntities.kind, key: specEntities.key })
        .from(syncConflicts)
        .innerJoin(specEntities, eq(specEntities.id, syncConflicts.entityId))
        .where(and(eq(syncConflicts.projectId, input.projectId), isNull(syncConflicts.resolvedAt)))
        .orderBy(desc(syncConflicts.createdAt));
      // A conflict shows the item's values: only people who may write the owning module see it (a kind nobody
      // declares needs the project's write permission).
      const allowed = new Map<string, boolean>();
      for (const kind of new Set(rows.map((row) => row.kind))) {
        const owner = kindOwners?.get(kind);
        allowed.set(kind, await ctx.can(owner ? `${owner}.write` : PROJECT_WRITE_PERMISSION));
      }
      const visible = rows.filter(({ kind }) => allowed.get(kind));
      return visible.map(({ conflict, kind, key }) => ({
        id: conflict.id,
        kind,
        key,
        fields: conflict.fields,
        ours: conflict.ours,
        theirs: conflict.theirs,
        theirsSha: conflict.theirsSha,
        createdAt: conflict.createdAt.toISOString(),
      }));
    },
  });
}

/** Keeps Koklo's value or git's; the sync then runs at once. */
function conflictsResolve({ api, kindOwners }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.conflictsResolve,
    async run({ input, ctx }) {
      await projectOf(api, ctx, input.projectId);
      const author = await personOf(api, ctx);
      try {
        // Its kinds are declared only while `functional` is previewed.
        const functional = kindOwners?.has("functional.feature") === true;
        await resolveConflict(api.db, { ...input, author, functional });
      } catch (error) {
        if (error instanceof ConflictNotFoundError) {
          throw new NotFound({ key: "kit.error.conflictGone" });
        }
        if (error instanceof LockedVersionError) {
          throw new Invalid({
            key: error.signed ? "functional.error.signed" : "functional.error.frozen",
            params: { version: error.version },
          });
        }
        throw error;
      }
      await api.requestSync(input.projectId, { immediate: true });
      return { ok: true as const };
    },
    log: ({ input }) => kitMessage("kit.log.conflictResolved", { choice: input.choice }),
  });
}

/**
 * The core's operations that replaced the hand-written routes (KO-019): who is signed in, the organization's
 * projects, their sync with git and its conflicts. They read core tables, through the API's database, after the
 * pre-call checks located the project in the caller's organization and checked the permission there. Writes to the
 * spec and to projects commit on their own, before the sync is asked for, as the routes did.
 */
export function projectOperations(deps: ProjectOperationsDeps): readonly AnyOperation[] {
  return [
    meGet(deps),
    projectsList(deps),
    projectsGet(deps),
    projectsUpdate(deps),
    syncStatus(deps),
    syncRetry(deps),
    conflictsList(deps),
    conflictsResolve(deps),
  ];
}
