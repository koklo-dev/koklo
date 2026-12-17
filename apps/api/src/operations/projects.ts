import { coreOperationSpecs, type Role } from "@koklo/contract";
import {
  githubInstallations,
  llmCredentials,
  members,
  organizations,
  projectSync,
  projects,
  specEntities,
  syncConflicts,
  users,
} from "@koklo/db";
import {
  type AnyOperation,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
  productSpace,
} from "@koklo/kit";
import { ConflictNotFoundError, readSyncStatus, resolveConflict } from "@koklo/sync";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Access } from "../access.ts";
import type { ApiDeps } from "../deps.ts";
import { kitMessage } from "../messages.ts";
import { defaultSpaceOf } from "../spaces.ts";

/** What the core's operations ported from the hand-written routes (KO-019) reach besides the scoped `ctx.db`. */
export interface ProjectOperationsDeps {
  readonly api: ApiDeps;
  /** `can`, for the projects the caller may read. */
  readonly access: Access;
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

const projectView = (row: typeof projects.$inferSelect) => ({
  id: row.id,
  name: row.name,
  repoOwner: row.repoOwner,
  repoName: row.repoName,
  branch: row.branch,
});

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
      return rows.filter((row) => visible.has(row.id)).map(projectView);
    },
  });
}

/** A new project in the Product space; with the GitHub app, only a repository one of its installations reaches. */
function projectsCreate({ api }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsCreate,
    async run({ input, ctx }) {
      if (api.gitMode === "github") {
        const installation =
          input.installationId === null
            ? undefined
            : await installationOf(api, ctx.organizationId, input.installationId);
        if (!installation || !api.github) {
          throw new Invalid({ key: "kit.error.installationRequired" });
        }
        const repos = await api.github.listRepos(installation.installationId);
        const repo = repos.find(
          (candidate) =>
            candidate.owner.toLowerCase() === input.repoOwner.toLowerCase() &&
            candidate.name.toLowerCase() === input.repoName.toLowerCase(),
        );
        if (!repo) throw new Invalid({ key: "kit.error.installationRequired" });
      }
      const space = await defaultSpaceOf(api.db, ctx.organizationId, productSpace);
      // Committed before the sync is asked for, so the worker finds the project.
      const [row] = await api.db
        .insert(projects)
        .values({ ...input, organizationId: ctx.organizationId, spaceId: space.id })
        .returning();
      if (!row) throw new Error("Project not created");
      await api.db.insert(projectSync).values({ projectId: row.id }).onConflictDoNothing();
      await api.requestSync(row.id, { immediate: true });
      return projectView(row);
    },
    log: ({ output }) => kitMessage("kit.log.projectCreated", { name: output.name }),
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

function conflictsList({ api }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.conflictsList,
    async run({ input }) {
      const rows = await api.db
        .select({ conflict: syncConflicts, kind: specEntities.kind, key: specEntities.key })
        .from(syncConflicts)
        .innerJoin(specEntities, eq(specEntities.id, syncConflicts.entityId))
        .where(and(eq(syncConflicts.projectId, input.projectId), isNull(syncConflicts.resolvedAt)))
        .orderBy(desc(syncConflicts.createdAt));
      return rows.map(({ conflict, kind, key }) => ({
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
function conflictsResolve({ api }: ProjectOperationsDeps) {
  return defineOperation({
    ...coreOperationSpecs.conflictsResolve,
    async run({ input, ctx }) {
      await projectOf(api, ctx, input.projectId);
      const author = await personOf(api, ctx);
      try {
        await resolveConflict(api.db, { ...input, author });
      } catch (error) {
        if (error instanceof ConflictNotFoundError) {
          throw new NotFound({ key: "kit.error.conflictGone" });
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
    projectsCreate(deps),
    syncStatus(deps),
    syncRetry(deps),
    conflictsList(deps),
    conflictsResolve(deps),
  ];
}
