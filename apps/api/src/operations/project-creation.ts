import { coreOperationSpecs, type RepositoryChoice, type Role } from "@koklo/contract";
import {
  coreRoleGrants,
  githubInstallations,
  members,
  organizations,
  projectCreations,
  projectSync,
  projects,
  users,
} from "@koklo/db";
import { projectSlugOf } from "@koklo/github";
import {
  type AnyOperation,
  defineOperation,
  Invalid,
  interfaceLanguage,
  NotFound,
  type OperationContext,
  productSpace,
} from "@koklo/kit";
import { readCreation } from "@koklo/sync";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import { kitMessage } from "../messages.ts";
import { defaultSpaceOf } from "../spaces.ts";
import { personOf, projectView } from "./projects.ts";

/** Where the API hands a project's creation to the worker: pg-boss in the API, a list in tests (KO-106). */
export interface CreationQueue {
  send(job: { readonly projectId: string }): Promise<void>;
}

/** How many numbered names are tried (`portail`, `portail-2`...) before the project gets a random suffix. */
const NAME_ATTEMPTS = 50;

type RepositoryTarget = {
  readonly repoOwner: string;
  readonly repoOwnerKind: "organization" | "user";
  readonly repoName: string;
  readonly branch: string;
  readonly specPath: string | null;
  readonly installationId: number | null;
};

/** Whether a repository is already the spec of a project (of any organization: two projects never share one). */
async function isLinked(api: ApiDeps, owner: string, name: string): Promise<boolean> {
  const [row] = await api.db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        sql`lower(${projects.repoOwner}) = ${owner.toLowerCase()}`,
        sql`lower(${projects.repoName}) = ${name.toLowerCase()}`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** The installation of the GitHub app that holds the new repository: the one asked for, else the organization's first. */
async function installationFor(
  api: ApiDeps,
  organizationId: string,
  installationId: number | null,
) {
  const rows = await api.db
    .select()
    .from(githubInstallations)
    .where(
      and(
        eq(githubInstallations.organizationId, organizationId),
        isNull(githubInstallations.suspendedAt),
        ...(installationId === null
          ? []
          : [eq(githubInstallations.installationId, installationId)]),
      ),
    )
    .orderBy(asc(githubInstallations.createdAt))
    .limit(1);
  const [installation] = rows;
  if (!installation) throw new Invalid({ key: "kit.error.installationRequired" });
  return installation;
}

/** A repository name nobody uses yet under `owner`: the project's slug, then `-2`, `-3`... Reads the database only. */
async function freeRepositoryName(api: ApiDeps, owner: string, projectName: string) {
  const slug = projectSlugOf(projectName);
  for (let attempt = 1; attempt <= NAME_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 1 ? slug : `${slug.slice(0, 90)}-${attempt}`;
    if (!(await isLinked(api, owner, candidate))) return candidate;
  }
  return `${slug.slice(0, 80)}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Where the project's repository is (KO-106). `create`: the owner is the GitHub account of the organization's
 * installation (the organization's address with local git) and the name comes from the project's name. `link`: what the
 * person gave, which the worker reaches and checks; nothing here calls GitHub.
 */
async function targetOf(
  api: ApiDeps,
  organization: { id: string; slug: string },
  name: string,
  choice: RepositoryChoice,
): Promise<RepositoryTarget> {
  if (choice.mode === "link") {
    if (api.gitMode === "github") {
      await installationFor(api, organization.id, choice.installationId);
    }
    if (await isLinked(api, choice.repoOwner, choice.repoName)) {
      throw new Invalid({ key: "kit.error.repositoryAlreadyLinked" });
    }
    return {
      repoOwner: choice.repoOwner,
      repoOwnerKind: choice.repoOwnerKind,
      repoName: choice.repoName,
      branch: choice.branch,
      specPath: choice.specPath,
      installationId:
        api.gitMode === "github"
          ? (await installationFor(api, organization.id, choice.installationId)).installationId
          : null,
    };
  }
  if (api.gitMode === "local") {
    return {
      repoOwner: organization.slug,
      repoOwnerKind: "organization",
      repoName: await freeRepositoryName(api, organization.slug, name),
      branch: "main",
      specPath: null,
      installationId: null,
    };
  }
  const installation = await installationFor(api, organization.id, choice.installationId);
  return {
    repoOwner: installation.accountLogin,
    repoOwnerKind: installation.accountType === "User" ? "user" : "organization",
    repoName: await freeRepositoryName(api, installation.accountLogin, name),
    branch: "main",
    specPath: null,
    installationId: installation.installationId,
  };
}

/** The language a new project's spec is written in: the organization's, else the person's (ADR 0007). */
const contentLocaleOf = (organization: { defaultLocale: string | null }, ctx: OperationContext) =>
  interfaceLanguage(organization.defaultLocale ?? "") ?? interfaceLanguage(ctx.locale) ?? "en";

/**
 * A new project in the person's Product space (KO-106). It answers at once: the project exists, with a creation record
 * and a job for the worker, which creates (or reaches) the repository and lays down the initial spec. No call to GitHub
 * here: an outage never loses what the person typed, it flags the failed step (`projects.creationStatus`).
 */
function projectsCreate(api: ApiDeps, queue: CreationQueue) {
  return defineOperation({
    ...coreOperationSpecs.projectsCreate,
    async run({ input, ctx }) {
      const person = await personOf(api, ctx);
      const [organization] = await api.db
        .select({
          id: organizations.id,
          slug: organizations.slug,
          defaultLocale: organizations.defaultLocale,
        })
        .from(organizations)
        .where(eq(organizations.id, ctx.organizationId));
      if (!organization) throw new NotFound({ message: "Organization not found" });
      const target = await targetOf(api, organization, input.name, input.repository);
      const space = await defaultSpaceOf(api.db, ctx.organizationId, productSpace, person.id);
      const row = await api.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(projects)
          .values({
            name: input.name,
            description: input.description,
            contentLocale: contentLocaleOf(organization, ctx),
            organizationId: ctx.organizationId,
            spaceId: space.id,
            ...target,
          })
          .returning();
        if (!created) throw new Error("Project not created");
        await tx.insert(projectSync).values({ projectId: created.id }).onConflictDoNothing();
        await tx.insert(projectCreations).values({
          projectId: created.id,
          mode: input.repository.mode,
          clientName: input.client?.name ?? null,
          clientEmail: input.client?.email.toLowerCase() ?? null,
          createdBy: person.id,
        });
        return created;
      });
      // After the commit: the worker must find the project when it takes the job.
      await queue.send({ projectId: row.id });
      return projectView(row);
    },
    log: ({ output }) => kitMessage("kit.log.projectCreated", { name: output.name }),
  });
}

/** How far the creation is, for the screen that lists its steps and for an agent that waits for it. */
function projectsCreationStatus(api: ApiDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsCreationStatus,
    async run({ input }) {
      const status = await readCreation(api.db, input.projectId);
      if (!status) throw new NotFound({ message: `Project ${input.projectId} not found` });
      return status;
    },
  });
}

/** The retry button: the worker takes the creation up where it stopped. Only a failed creation is queued again. */
function projectsRetryCreation(api: ApiDeps, queue: CreationQueue) {
  return defineOperation({
    ...coreOperationSpecs.projectsRetryCreation,
    async run({ input }) {
      const status = await readCreation(api.db, input.projectId);
      if (!status) throw new NotFound({ message: `Project ${input.projectId} not found` });
      if (status.state !== "failed") return { queued: false };
      // Back to waiting before the job: the screen shows the step running again at once.
      await api.db
        .update(projectCreations)
        .set({
          repository: sql`case when ${projectCreations.repository} = 'failed' then 'waiting' else ${projectCreations.repository} end`,
          spec: sql`case when ${projectCreations.spec} = 'failed' then 'waiting' else ${projectCreations.spec} end`,
          failure: null,
          updatedAt: new Date(),
        })
        .where(eq(projectCreations.projectId, input.projectId));
      await queue.send({ projectId: input.projectId });
      return { queued: true };
    },
    log: () => kitMessage("kit.log.projectCreationRetried"),
  });
}

/** The language Koklo writes a project's spec in (ADR 0007), changed over MCP or by an agent: never a screen's choice. */
function projectsSetContentLanguage(api: ApiDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsSetContentLanguage,
    async run({ input, ctx }) {
      const [row] = await api.db
        .update(projects)
        .set({ contentLocale: input.locale })
        .where(
          and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
        )
        .returning();
      if (!row) throw new NotFound({ message: `Project ${input.projectId} not found` });
      return projectView(row);
    },
    log: ({ output }) =>
      kitMessage("kit.log.projectContentLanguageChanged", { language: output.contentLocale }),
  });
}

const AGENCY_ROLES: ReadonlySet<string> = new Set(["owner", "admin", "dev", "designer"]);

/**
 * The agency's people who work on the project: those with a role on the organization or on the project's space, and the
 * client side as it stands (the client named at creation, to invite).
 */
function projectsPeople(api: ApiDeps) {
  return defineOperation({
    ...coreOperationSpecs.projectsPeople,
    async run({ input, ctx }) {
      const [project] = await api.db
        .select({ spaceId: projects.spaceId })
        .from(projects)
        .where(
          and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
        );
      if (!project) throw new NotFound({ message: `Project ${input.projectId} not found` });
      const [grants, rows, creation] = await Promise.all([
        api.db
          .select({
            userId: coreRoleGrants.userId,
            scope: coreRoleGrants.scope,
            scopeId: coreRoleGrants.scopeId,
          })
          .from(coreRoleGrants)
          .where(eq(coreRoleGrants.organizationId, ctx.organizationId)),
        api.db
          .select({ id: users.id, name: users.name, role: members.role })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .where(eq(members.organizationId, ctx.organizationId))
          .orderBy(asc(members.createdAt), asc(users.name)),
        api.db
          .select()
          .from(projectCreations)
          .where(eq(projectCreations.projectId, input.projectId)),
      ]);
      const here = new Set(
        grants
          .filter((grant) => grant.scope === "organization" || grant.scopeId === project.spaceId)
          .map((grant) => grant.userId),
      );
      const agency = rows
        .filter((row) => AGENCY_ROLES.has(row.role) && here.has(row.id))
        .map((row) => ({ id: row.id, name: row.name, role: row.role as Role }))
        // The Owner first, then by arrival: the order the rows already have.
        .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"));
      const noted = creation[0];
      return {
        agency,
        clients:
          noted?.clientName && noted.clientEmail
            ? [
                {
                  name: noted.clientName,
                  email: noted.clientEmail,
                  state: "noted" as const,
                  at: null,
                },
              ]
            : [],
      };
    },
  });
}

/** The operations of a project's creation (KO-106) and of what Project info reads about its people. */
export function projectCreationOperations(
  api: ApiDeps,
  queue: CreationQueue,
): readonly AnyOperation[] {
  return [
    projectsCreate(api, queue),
    projectsCreationStatus(api),
    projectsRetryCreation(api, queue),
    projectsSetContentLanguage(api),
    projectsPeople(api),
  ];
}
