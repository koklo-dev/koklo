import {
  coreOperationSpecs,
  type ProjectClient,
  type RepositoryChoice,
  type Role,
} from "@koklo/contract";
import {
  coreRoleGrants,
  coreShares,
  coreSpaces,
  githubInstallations,
  invitations,
  members,
  organizations,
  projectClientInvitations,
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
import { type ProjectOperationsDeps, personOf, viewOf } from "./projects.ts";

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

/** The project that already has this repository as its spec, if any (of any organization: two never share one). */
async function linkOf(api: ApiDeps, owner: string, name: string) {
  const [row] = await api.db
    .select({ id: projects.id, organizationId: projects.organizationId })
    .from(projects)
    .where(
      and(
        sql`lower(${projects.repoOwner}) = ${owner.toLowerCase()}`,
        sql`lower(${projects.repoName}) = ${name.toLowerCase()}`,
      ),
    )
    .limit(1);
  return row;
}

/** A unique constraint refused the row: another project took the repository between the check and the insert. */
const isUniqueViolation = (error: unknown): boolean => {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return code === "23505" || cause?.code === "23505";
};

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

/**
 * A repository name nobody uses yet under `owner`, from the `first`th candidate on: the project's slug, then `-2`,
 * `-3`... Reads the database only; a concurrent creation may take it before the insert, which the unique index of the
 * repositories refuses and the caller answers with the next candidate.
 */
async function freeRepositoryName(api: ApiDeps, owner: string, projectName: string, first: number) {
  const slug = projectSlugOf(projectName);
  for (let attempt = first; attempt <= NAME_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 1 ? slug : `${slug.slice(0, 90)}-${attempt}`;
    if (!(await linkOf(api, owner, candidate))) return { name: candidate, attempt };
  }
  return {
    name: `${slug.slice(0, 80)}-${crypto.randomUUID().slice(0, 8)}`,
    attempt: NAME_ATTEMPTS,
  };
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
  firstName: number,
): Promise<RepositoryTarget & { readonly attempt: number }> {
  if (choice.mode === "link") {
    if (api.gitMode === "github") {
      await installationFor(api, organization.id, choice.installationId);
    }
    const linked = await linkOf(api, choice.repoOwner, choice.repoName);
    if (linked) {
      // Only a project of her own organization is named: another tenant's link is not hers to learn.
      throw new Invalid({
        key:
          linked.organizationId === organization.id
            ? "kit.error.repositoryAlreadyLinked"
            : "kit.error.repositoryNotUsable",
      });
    }
    return {
      attempt: 1,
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
    const free = await freeRepositoryName(api, organization.slug, name, firstName);
    return {
      attempt: free.attempt,
      repoOwner: organization.slug,
      repoOwnerKind: "organization",
      repoName: free.name,
      branch: "main",
      specPath: null,
      installationId: null,
    };
  }
  const installation = await installationFor(api, organization.id, choice.installationId);
  const free = await freeRepositoryName(api, installation.accountLogin, name, firstName);
  return {
    attempt: free.attempt,
    repoOwner: installation.accountLogin,
    repoOwnerKind: installation.accountType === "User" ? "user" : "organization",
    repoName: free.name,
    branch: "main",
    specPath: null,
    installationId: installation.installationId,
  };
}

/** The language a new project's spec is written in: the organization's, else the person's (ADR 0007). */
const contentLocaleOf = (organization: { defaultLocale: string | null }, ctx: OperationContext) =>
  interfaceLanguage(organization.defaultLocale ?? "") ?? interfaceLanguage(ctx.locale) ?? "en";

/** The project, its sync row and its creation record, in one transaction. */
async function insertProject(
  api: ApiDeps,
  args: {
    input: {
      name: string;
      description: string | null;
      repository: RepositoryChoice;
      client: { name: string; email: string; company?: string | undefined } | null;
    };
    person: { id: string };
    space: { id: string };
    organization: { id: string };
    locale: string;
    target: RepositoryTarget;
  },
) {
  const { input, person, space, organization, locale, target } = args;
  return api.db.transaction(async (tx) => {
    const [created] = await tx
      .insert(projects)
      .values({
        name: input.name,
        description: input.description,
        contentLocale: locale,
        organizationId: organization.id,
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
      clientCompany: input.client?.company ?? null,
      createdBy: person.id,
    });
    return created;
  });
}

/**
 * Sends the invitation of the client named in the new project window (KO-304), as the person would from Project info:
 * through `project-info.inviteClient`, so the same rules, throttles and confirmation gate apply (an agent that creates a
 * project does not send an email nobody confirmed). The project exists whatever happens here: a refusal (the address is
 * already in, a budget is spent, an agent's call) leaves the client "noted" and she is invited from Project info.
 */
async function inviteNamedClient(
  ctx: OperationContext,
  projectId: string,
  client: { name: string; email: string; company?: string | undefined },
): Promise<void> {
  try {
    await ctx.call("project-info.inviteClient", {
      projectId,
      name: client.name,
      email: client.email,
      ...(client.company ? { company: client.company } : {}),
      role: "client",
    });
  } catch (error) {
    ctx.log.warn("The client named at creation was not invited", {
      projectId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/**
 * A new project in the person's Product space (KO-106). It answers at once: the project exists, with a creation record
 * and a job for the worker, which creates (or reaches) the repository and lays down the initial spec. No call to GitHub
 * here: an outage never loses what the person typed, it flags the failed step (`projects.creationStatus`).
 */
function projectsCreate(deps: ProjectOperationsDeps, queue: CreationQueue) {
  const { api } = deps;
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
      const space = await defaultSpaceOf(api.db, ctx.organizationId, productSpace, person.id);
      // Two creations of the same name at once pick the same free name: the unique index refuses the second, which
      // takes the next one (`portail`, `portail-2`, `portail-3`).
      let row: typeof projects.$inferSelect | undefined;
      for (let first = 1; !row; ) {
        const { attempt, ...target } = await targetOf(
          api,
          organization,
          input.name,
          input.repository,
          first,
        );
        try {
          row = await insertProject(api, {
            input,
            person,
            space,
            organization,
            locale: contentLocaleOf(organization, ctx),
            target,
          });
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
          // A repository she linked is held by a project that appeared meanwhile; a free name is only tried again.
          if (input.repository.mode === "link") {
            throw new Invalid({ key: "kit.error.repositoryNotUsable" });
          }
          if (attempt >= NAME_ATTEMPTS) throw error;
          first = attempt + 1;
        }
      }
      // After the commit: the worker must find the project when it takes the job.
      await queue.send({ projectId: row.id });
      if (input.client) await inviteNamedClient(ctx, row.id, input.client);
      return viewOf(deps, ctx, row);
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

/**
 * The retry button: the worker takes the creation up where it stopped. A failed creation is queued again, and so is one
 * stuck (`stalled`: waiting or running with no sign of life, a job lost); one that moves is left alone.
 */
function projectsRetryCreation(api: ApiDeps, queue: CreationQueue) {
  return defineOperation({
    ...coreOperationSpecs.projectsRetryCreation,
    async run({ input }) {
      const status = await readCreation(api.db, input.projectId);
      if (!status) throw new NotFound({ message: `Project ${input.projectId} not found` });
      if (status.state !== "failed" && !status.stalled) return { queued: false };
      // Back to waiting before the job: the screen shows the step running again at once.
      await api.db
        .update(projectCreations)
        .set({
          // A step that was running when the worker stopped starts again from the beginning.
          repository: sql`case when ${projectCreations.repository} in ('failed', 'running') then 'waiting' else ${projectCreations.repository} end`,
          spec: sql`case when ${projectCreations.spec} in ('failed', 'running') then 'waiting' else ${projectCreations.spec} end`,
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
function projectsSetContentLanguage(deps: ProjectOperationsDeps) {
  const { api } = deps;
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
      return viewOf(deps, ctx, row);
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
      const [grants, rows, creation, shares, invited] = await Promise.all([
        api.db
          .select({
            userId: coreRoleGrants.userId,
            scope: coreRoleGrants.scope,
            scopeId: coreRoleGrants.scopeId,
            role: coreRoleGrants.role,
            createdAt: coreRoleGrants.createdAt,
          })
          .from(coreRoleGrants)
          .where(eq(coreRoleGrants.organizationId, ctx.organizationId)),
        api.db
          .select({ id: users.id, name: users.name, email: users.email, role: members.role })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .where(eq(members.organizationId, ctx.organizationId))
          .orderBy(asc(members.createdAt), asc(users.name)),
        api.db
          .select()
          .from(projectCreations)
          .where(eq(projectCreations.projectId, input.projectId)),
        api.db
          .select({ toSpaceId: coreShares.toSpaceId, spaceName: coreSpaces.name })
          .from(coreShares)
          .innerJoin(coreSpaces, eq(coreSpaces.id, coreShares.toSpaceId))
          .where(
            and(
              eq(coreShares.organizationId, ctx.organizationId),
              eq(coreShares.resourceKind, "project"),
              eq(coreShares.resourceId, input.projectId),
            ),
          ),
        api.db
          .select({
            id: invitations.id,
            email: invitations.email,
            role: invitations.role,
            name: projectClientInvitations.name,
            company: projectClientInvitations.company,
          })
          .from(projectClientInvitations)
          .innerJoin(invitations, eq(invitations.id, projectClientInvitations.invitationId))
          .where(
            and(
              eq(projectClientInvitations.projectId, input.projectId),
              eq(invitations.status, "pending"),
            ),
          )
          .orderBy(asc(invitations.createdAt)),
      ]);
      const here = new Set(
        grants
          .filter((grant) => grant.scope === "organization" || grant.scopeId === project.spaceId)
          .map((grant) => grant.userId),
      );
      const agency = rows
        .filter((row) => AGENCY_ROLES.has(row.role) && here.has(row.id))
        // A person who signed up with her e-mail address has no name yet: the part before the @ stands for it.
        .map((row) => ({
          id: row.id,
          name: row.name.trim() || row.email.split("@")[0] || row.email,
          role: row.role as Role,
        }))
        // The Owner first, then by arrival: the order the rows already have.
        .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"));
      const clients = clientSideOf({ grants, rows, shares, invited, noted: creation[0] });
      return { agency, clients };
    },
  });
}

const CLIENT_ROLES: Readonly<Record<string, "client" | "business">> = {
  client: "client",
  viewer: "business",
};

/**
 * The client side as it stands: the people of the Client spaces the project is shared with have arrived, those with an
 * invitation waiting have a code on its way, and the client named at creation stays "to invite" until she is one of them.
 */
function clientSideOf(facts: {
  grants: readonly {
    userId: string;
    scope: string;
    scopeId: string;
    role: string;
    createdAt: Date;
  }[];
  rows: readonly { id: string; name: string; email: string }[];
  shares: readonly { toSpaceId: string; spaceName: string | null }[];
  invited: readonly {
    id: string;
    email: string;
    role: string | null;
    name: string;
    company: string | null;
  }[];
  noted:
    | { clientName: string | null; clientEmail: string | null; clientCompany: string | null }
    | undefined;
}): ProjectClient[] {
  const spaces = new Map(facts.shares.map((share) => [share.toSpaceId, share.spaceName] as const));
  const arrived = new Map(
    facts.grants
      .filter(
        (grant) => grant.scope === "space" && spaces.has(grant.scopeId) && CLIENT_ROLES[grant.role],
      )
      .map((grant) => [grant.userId, grant] as const),
  );
  const joined = facts.rows
    .filter((row) => arrived.has(row.id))
    .map((row): ProjectClient => {
      const grant = arrived.get(row.id);
      const space = grant ? spaces.get(grant.scopeId) : null;
      return {
        name: row.name.trim() || row.email.split("@")[0] || row.email,
        email: row.email,
        state: "joined",
        at: grant?.createdAt.toISOString() ?? null,
        // A space made for a person with no company is named by her address: it is not a company.
        company: space && space.toLowerCase() !== row.email.toLowerCase() ? space : null,
        role: grant ? (CLIENT_ROLES[grant.role] ?? null) : null,
        invitationId: null,
      };
    });
  const known = new Set(joined.map((person) => person.email.toLowerCase()));
  const waiting = facts.invited
    .filter((row) => !known.has(row.email.toLowerCase()))
    .map(
      (row): ProjectClient => ({
        name: row.name,
        email: row.email,
        state: "invited",
        at: null,
        company: row.company,
        role: row.role === "business" ? "business" : "client",
        invitationId: row.id,
      }),
    );
  for (const person of waiting) known.add(person.email.toLowerCase());
  const { noted } = facts;
  const named: ProjectClient[] =
    noted?.clientName && noted.clientEmail && !known.has(noted.clientEmail.toLowerCase())
      ? [
          {
            name: noted.clientName,
            email: noted.clientEmail,
            state: "noted",
            at: null,
            company: noted.clientCompany,
            role: null,
            invitationId: null,
          },
        ]
      : [];
  return [...joined, ...waiting, ...named];
}

/** The operations of a project's creation (KO-106) and of what Project info reads about its people. */
export function projectCreationOperations(
  deps: ProjectOperationsDeps,
  queue: CreationQueue,
): readonly AnyOperation[] {
  const { api } = deps;
  return [
    projectsCreate(deps, queue),
    projectsCreationStatus(api),
    projectsRetryCreation(api, queue),
    projectsSetContentLanguage(deps),
    projectsPeople(api),
  ];
}
