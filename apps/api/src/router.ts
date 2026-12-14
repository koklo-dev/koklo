import { contract, type Role } from "@koklo/contract";
import {
  githubInstallations,
  members,
  organizations,
  projectSync,
  projects,
  specChanges,
  specEntities,
  syncConflicts,
  verifications,
} from "@koklo/db";
import { productSpace } from "@koklo/kit";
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
import { createAccess } from "./access.ts";
import type { Actor, ApiDeps } from "./deps.ts";
import { createStateSigner } from "./github-app.ts";
import {
  InvalidCredentialError,
  listCredentials,
  removeCredential,
  setCredential,
} from "./llm-credentials.ts";
import { accessPolicyOf, installedModules } from "./modules.ts";
import { listNotifications, markRead } from "./notifications.ts";
import { MANAGER_ROLES, SPEC_WRITE_ROLES, STAFF_ROLES } from "./roles.ts";
import { searchModules } from "./search.ts";
import { defaultSpaceOf } from "./spaces.ts";

type Context = { deps: ApiDeps; actor: Actor | undefined; authSecret: string };
type Member = Actor & { organizationId: string; role: Role };

const os = implement(contract).$context<Context>();

const accessPolicy = accessPolicyOf();

const authed = os.use(({ context, next }) => {
  if (!context.actor) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { actor: context.actor } });
});

/** Membre d'une organisation, avec un rôle d'équipe (le client aura sa propre vue, à l'état commité). */
const member = authed.use(({ context, next }) => {
  const { actor } = context;
  if (!actor.organizationId || !actor.role) {
    throw new ORPCError("FORBIDDEN", { message: "Créez ou rejoignez une organisation." });
  }
  if (!STAFF_ROLES.includes(actor.role)) throw new ORPCError("FORBIDDEN");
  return next({ context: { actor: actor as Member } });
});

/** Anyone in an organization, the client included: her own bell, her own search. */
const inOrganization = authed.use(({ context, next }) => {
  const { actor } = context;
  if (!actor.organizationId) {
    throw new ORPCError("FORBIDDEN", { message: "Créez ou rejoignez une organisation." });
  }
  return next({ context: { actor: { ...actor, organizationId: actor.organizationId } } });
});

function requireRole(actor: Member, roles: readonly Role[]) {
  if (!roles.includes(actor.role)) {
    throw new ORPCError("FORBIDDEN", {
      message: roles === MANAGER_ROLES ? "Réservé au propriétaire et aux admins." : undefined,
    });
  }
}

/** Le projet, s'il appartient à l'organisation active ; sinon introuvable (on ne dit pas qu'il existe ailleurs). */
async function projectOf(deps: ApiDeps, actor: Member, projectId: string) {
  const [project] = await deps.db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.organizationId, actor.organizationId)));
  if (!project) throw new ORPCError("NOT_FOUND", { message: "Projet introuvable." });
  return project;
}

const projectView = (row: typeof projects.$inferSelect) => ({
  id: row.id,
  name: row.name,
  repoOwner: row.repoOwner,
  repoName: row.repoName,
  branch: row.branch,
});

async function write(context: Context & { actor: Member }, input: WriteInput, errors: WriteErrors) {
  const { deps, actor } = context;
  requireRole(actor, SPEC_WRITE_ROLES);
  await projectOf(deps, actor, input.projectId);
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
  me: {
    get: authed.me.get.handler(async ({ context }) => {
      const { actor, deps } = context;
      const rows = await deps.db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          role: members.role,
        })
        .from(members)
        .innerJoin(organizations, eq(organizations.id, members.organizationId))
        .where(eq(members.userId, actor.id))
        .orderBy(asc(organizations.name));
      return {
        user: { id: actor.id, name: actor.name, email: actor.email, image: actor.image },
        organizations: rows.map((row) => ({ ...row, role: row.role as Role })),
        activeOrganizationId: actor.organizationId,
      };
    }),
  },
  settings: {
    llm: {
      list: member.settings.llm.list.handler(({ context }) =>
        listCredentials(context.deps.db, context.actor.organizationId),
      ),
      set: member.settings.llm.set.handler(async ({ context, input, errors }) => {
        requireRole(context.actor, MANAGER_ROLES);
        const { cipher, db, gitMode } = context.deps;
        if (!cipher) throw errors.ENCRYPTION_UNAVAILABLE();
        try {
          return await setCredential(db, cipher, {
            ...input,
            organizationId: context.actor.organizationId,
            userId: context.actor.id,
            allowInsecureBaseUrl: gitMode === "local",
          });
        } catch (error) {
          if (error instanceof InvalidCredentialError)
            throw errors.INVALID({ message: error.message });
          throw error;
        }
      }),
      remove: member.settings.llm.remove.handler(async ({ context, input }) => {
        requireRole(context.actor, MANAGER_ROLES);
        await removeCredential(context.deps.db, context.actor.organizationId, input.provider);
        return { ok: true as const };
      }),
    },
  },
  github: {
    status: member.github.status.handler(async ({ context }) => {
      const rows = await context.deps.db
        .select()
        .from(githubInstallations)
        .where(
          and(
            eq(githubInstallations.organizationId, context.actor.organizationId),
            isNull(githubInstallations.suspendedAt),
          ),
        )
        .orderBy(asc(githubInstallations.accountLogin));
      return {
        mode: context.deps.gitMode,
        configured: context.deps.github !== undefined,
        installations: rows.map((row) => ({
          installationId: row.installationId,
          accountLogin: row.accountLogin,
          accountType: row.accountType,
        })),
      };
    }),
    installUrl: member.github.installUrl.handler(async ({ context, errors }) => {
      requireRole(context.actor, MANAGER_ROLES);
      const { github, db } = context.deps;
      if (!github) throw errors.NOT_CONFIGURED();
      const claim = createStateSigner(context.authSecret).issue({
        userId: context.actor.id,
        organizationId: context.actor.organizationId,
      });
      // Usage unique : le retour de GitHub consomme cette ligne.
      await db.insert(verifications).values({
        id: claim.nonce,
        identifier: "github-install",
        value: `${claim.userId}:${claim.organizationId}`,
        expiresAt: new Date(claim.exp),
      });
      return { url: github.installUrl(claim.state) };
    }),
    repos: member.github.repos.handler(async ({ context, input, errors }) => {
      const { github } = context.deps;
      const installation = await installationOf(context.deps, context.actor, input.installationId);
      if (!installation || !github) throw errors.NOT_FOUND();
      return github.listRepos(input.installationId);
    }),
  },
  projects: {
    list: authed.projects.list.handler(async ({ context }) => {
      const { actor, deps } = context;
      if (!actor.organizationId || !actor.role) {
        throw new ORPCError("FORBIDDEN", { message: "Créez ou rejoignez une organisation." });
      }
      const rows = await deps.db
        .select()
        .from(projects)
        .where(eq(projects.organizationId, actor.organizationId))
        .orderBy(asc(projects.createdAt));
      // The team keeps its current view until routes move to `can` (KO-019); a client already sees only the
      // projects shared with her space (ADR 0006).
      if (STAFF_ROLES.includes(actor.role)) return rows.map(projectView);
      const visible = await createAccess(deps.db, accessPolicy).visibleProjectIds(
        { kind: "person", userId: actor.id },
        actor.organizationId,
      );
      return rows.filter((row) => visible.has(row.id)).map(projectView);
    }),
    create: member.projects.create.handler(async ({ context, input, errors }) => {
      const { deps, actor } = context;
      requireRole(actor, MANAGER_ROLES);
      if (deps.gitMode === "github") {
        const installation =
          input.installationId === null
            ? undefined
            : await installationOf(deps, actor, input.installationId);
        if (!installation || !deps.github) throw errors.INSTALLATION_REQUIRED();
        const repos = await deps.github.listRepos(installation.installationId);
        const repo = repos.find(
          (candidate) =>
            candidate.owner.toLowerCase() === input.repoOwner.toLowerCase() &&
            candidate.name.toLowerCase() === input.repoName.toLowerCase(),
        );
        if (!repo) throw errors.INSTALLATION_REQUIRED();
      }
      const space = await defaultSpaceOf(deps.db, actor.organizationId, productSpace);
      const [row] = await deps.db
        .insert(projects)
        .values({ ...input, organizationId: actor.organizationId, spaceId: space.id })
        .returning();
      if (!row) throw new ORPCError("INTERNAL_SERVER_ERROR");
      await deps.db.insert(projectSync).values({ projectId: row.id }).onConflictDoNothing();
      await deps.requestSync(row.id, { immediate: true });
      return projectView(row);
    }),
  },
  spec: {
    list: member.spec.list.handler(async ({ context, input }) => {
      const { db } = context.deps;
      await projectOf(context.deps, context.actor, input.projectId);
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
    create: member.spec.create.handler(({ context, input, errors }) =>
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
    update: member.spec.update.handler(({ context, input, errors }) =>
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
    delete: member.spec.delete.handler(({ context, input, errors }) =>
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
  notifications: {
    list: inOrganization.notifications.list.handler(({ context, input }) =>
      listNotifications(
        context.deps.db,
        { userId: context.actor.id, organizationId: context.actor.organizationId },
        input,
      ),
    ),
    markRead: inOrganization.notifications.markRead.handler(async ({ context, input }) => ({
      unread: await markRead(
        context.deps.db,
        { userId: context.actor.id, organizationId: context.actor.organizationId },
        input.ids,
      ),
    })),
  },
  search: {
    query: inOrganization.search.query.handler(async ({ context, input }) => ({
      groups: await searchModules(
        context.deps,
        {
          userId: context.actor.id,
          organizationId: context.actor.organizationId,
          query: input.query,
          projectId: input.projectId,
        },
        context.deps.modules ?? installedModules,
      ),
    })),
  },
  sync: {
    status: member.sync.status.handler(async ({ context, input }) => {
      const project = await projectOf(context.deps, context.actor, input.projectId);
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
    retry: member.sync.retry.handler(async ({ context, input }) => {
      await projectOf(context.deps, context.actor, input.projectId);
      return { queued: await context.deps.requestSync(input.projectId, { immediate: true }) };
    }),
  },
  conflicts: {
    list: member.conflicts.list.handler(async ({ context, input }) => {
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
    resolve: member.conflicts.resolve.handler(async ({ context, input, errors }) => {
      requireRole(context.actor, SPEC_WRITE_ROLES);
      await projectOf(context.deps, context.actor, input.projectId);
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

async function installationOf(deps: ApiDeps, actor: Member, installationId: number) {
  const [row] = await deps.db
    .select()
    .from(githubInstallations)
    .where(
      and(
        eq(githubInstallations.organizationId, actor.organizationId),
        eq(githubInstallations.installationId, installationId),
        isNull(githubInstallations.suspendedAt),
      ),
    );
  return row;
}

export type Router = typeof router;
