import { contract } from "@koklo/contract";
import { projectSync, projects, specChanges, specEntities, syncConflicts } from "@koklo/db";
import {
  ConflictNotFoundError,
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  readSyncStatus,
  resolveConflict,
  VersionConflictError,
  type WriteInput,
  writeEntity,
} from "@koklo/sync";
import { implement, ORPCError } from "@orpc/server";
import { and, asc, desc, eq, inArray, isNull, max } from "drizzle-orm";
import type { Actor, ApiDeps } from "./deps.ts";

type Context = { deps: ApiDeps; actor: Actor | undefined };

const os = implement(contract).$context<Context>();

const authed = os.use(({ context, next }) => {
  if (!context.actor) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { actor: context.actor } });
});

async function projectOf(deps: ApiDeps, projectId: string) {
  const [project] = await deps.db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw new ORPCError("NOT_FOUND", { message: "Projet introuvable." });
  return project;
}

async function write(context: Context & { actor: Actor }, input: WriteInput, errors: WriteErrors) {
  const { deps } = context;
  if (!deps.codecs.has(input.kind))
    throw errors.INVALID({ message: `Genre inconnu : ${input.kind}` });
  try {
    const result = await writeEntity(deps.db, deps.codecs, input);
    await deps.requestSync(input.projectId);
    return { key: result.key, version: result.version, changeId: result.changeId };
  } catch (error) {
    if (error instanceof VersionConflictError)
      throw errors.VERSION_CONFLICT({ data: error.current });
    if (error instanceof EntityNotFoundError) throw errors.NOT_FOUND();
    if (error instanceof EntityExistsError) throw errors.ALREADY_EXISTS();
    if (error instanceof InvalidEntityError) throw errors.INVALID({ message: error.message });
    throw error;
  }
}

type WriteErrors = {
  VERSION_CONFLICT: (options: {
    data: { version: number; data: Record<string, unknown> | null };
  }) => Error;
  NOT_FOUND: () => Error;
  ALREADY_EXISTS: () => Error;
  INVALID: (options: { message: string }) => Error;
};

export const router = os.router({
  projects: {
    list: authed.projects.list.handler(async ({ context }) => {
      const rows = await context.deps.db.select().from(projects).orderBy(asc(projects.createdAt));
      return rows.map(({ id, name, repoOwner, repoName, branch }) => ({
        id,
        name,
        repoOwner,
        repoName,
        branch,
      }));
    }),
    create: authed.projects.create.handler(async ({ context, input }) => {
      const [row] = await context.deps.db
        .insert(projects)
        .values({ ...input, organizationId: "default" })
        .returning();
      if (!row) throw new ORPCError("INTERNAL_SERVER_ERROR");
      await context.deps.db.insert(projectSync).values({ projectId: row.id }).onConflictDoNothing();
      await context.deps.requestSync(row.id, { immediate: true });
      return {
        id: row.id,
        name: row.name,
        repoOwner: row.repoOwner,
        repoName: row.repoName,
        branch: row.branch,
      };
    }),
  },
  spec: {
    list: authed.spec.list.handler(async ({ context, input }) => {
      const { db } = context.deps;
      await projectOf(context.deps, input.projectId);
      // Le numéro de la dernière modification est lu AVANT les éléments : le flux SSE reprendra à partir de lui,
      // donc rien de ce qui arrive entre les deux lectures n'est perdu (au pire reçu deux fois, ce qui est sans effet).
      const [last] = await db
        .select({ id: max(specChanges.id) })
        .from(specChanges)
        .where(eq(specChanges.projectId, input.projectId));
      const rows = await db
        .select()
        .from(specEntities)
        .where(
          and(
            eq(specEntities.projectId, input.projectId),
            eq(specEntities.kind, input.kind),
            isNull(specEntities.deletedAt),
          ),
        )
        .orderBy(asc(specEntities.key));
      const open =
        rows.length === 0
          ? []
          : await db
              .selectDistinct({ entityId: specChanges.entityId, sync: specChanges.sync })
              .from(specChanges)
              .where(
                and(
                  inArray(
                    specChanges.entityId,
                    rows.map((row) => row.id),
                  ),
                  inArray(specChanges.sync, ["pending", "conflict"]),
                ),
              );
      const stateOf = new Map<string, "pending" | "conflict">();
      for (const row of open) {
        if (row.sync === "conflict" || !stateOf.has(row.entityId))
          stateOf.set(row.entityId, row.sync as "pending" | "conflict");
      }
      return {
        lastChangeId: last?.id ?? 0,
        items: rows.map((row) => ({
          key: row.key,
          kind: row.kind,
          version: row.version,
          data: row.data,
          sync: stateOf.get(row.id) ?? "synced",
          updatedAt: row.updatedAt.toISOString(),
        })),
      };
    }),
    create: authed.spec.create.handler(({ context, input, errors }) =>
      write(
        context,
        {
          op: "create",
          projectId: input.projectId,
          kind: input.kind,
          data: input.data,
          author: context.actor,
        },
        errors,
      ),
    ),
    update: authed.spec.update.handler(({ context, input, errors }) =>
      write(
        context,
        {
          op: "update",
          projectId: input.projectId,
          kind: input.kind,
          key: input.key,
          baseVersion: input.baseVersion,
          data: input.data,
          author: context.actor,
        },
        errors,
      ),
    ),
    delete: authed.spec.delete.handler(({ context, input, errors }) =>
      write(
        context,
        {
          op: "delete",
          projectId: input.projectId,
          kind: input.kind,
          key: input.key,
          baseVersion: input.baseVersion,
          author: context.actor,
        },
        errors,
      ),
    ),
  },
  sync: {
    status: authed.sync.status.handler(async ({ context, input }) => {
      const project = await projectOf(context.deps, input.projectId);
      const {
        type: _type,
        projectId: _id,
        ...status
      } = await readSyncStatus(context.deps.db, input.projectId);
      return {
        ...status,
        repo: { owner: project.repoOwner, name: project.repoName, branch: project.branch },
      };
    }),
    retry: authed.sync.retry.handler(async ({ context, input }) => {
      await projectOf(context.deps, input.projectId);
      return { queued: await context.deps.requestSync(input.projectId, { immediate: true }) };
    }),
  },
  conflicts: {
    list: authed.conflicts.list.handler(async ({ context, input }) => {
      const rows = await context.deps.db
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
    }),
    resolve: authed.conflicts.resolve.handler(async ({ context, input, errors }) => {
      try {
        await resolveConflict(context.deps.db, { ...input, author: context.actor });
      } catch (error) {
        if (error instanceof ConflictNotFoundError) throw errors.NOT_FOUND();
        throw error;
      }
      await context.deps.requestSync(input.projectId, { immediate: true });
      return { ok: true as const };
    }),
  },
});

export type Router = typeof router;
