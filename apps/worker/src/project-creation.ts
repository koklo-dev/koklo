import { type Database, organizations, projectCreations, projects, users } from "@koklo/db";
import { buildInitialSpecFiles, projectSlugOf } from "@koklo/github";
import {
  type CreationFailure,
  ideaFiles,
  readVersions,
  versionsCodec,
  versionsData,
} from "@koklo/sync";
import { eq } from "drizzle-orm";
import {
  CreationFailureError,
  type CreationProject,
  type RepositoryHost,
  type SpecFile,
} from "./repository-host.ts";

export interface CreationDeps {
  readonly db: Database;
  readonly host: RepositoryHost;
  /** Asks for the project's first synchronization, once its spec is in the repository. */
  readonly requestSync: (projectId: string) => Promise<void>;
  readonly log?: (entry: { projectId: string; step: string; failure?: CreationFailure }) => void;
  readonly now?: () => Date;
  /** Framing is previewed: the new spec is in format 3, with `versions.yaml`. */
  readonly versioned?: boolean;
}

type Step = "repository" | "spec";

/** Marks a step with its state, in the database before the next call is made: the screen follows what is written. */
async function mark(
  db: Database,
  projectId: string,
  step: Step,
  state: "running" | "done" | "failed",
  extra: Partial<typeof projectCreations.$inferInsert> = {},
) {
  await db
    .update(projectCreations)
    .set({ [step]: state, updatedAt: new Date(), ...extra })
    .where(eq(projectCreations.projectId, projectId));
}

/** The files a new project's repository starts with: the spec's structure, and the idea's first page. */
async function initialFiles(
  deps: CreationDeps,
  project: typeof projects.$inferSelect,
  creation: typeof projectCreations.$inferSelect,
): Promise<SpecFile[]> {
  const [organization] = await deps.db
    .select({ slug: organizations.slug })
    .from(organizations)
    .where(eq(organizations.id, project.organizationId));
  const [author] = creation.createdBy
    ? await deps.db.select({ name: users.name }).from(users).where(eq(users.id, creation.createdBy))
    : [];
  const versions = deps.versioned
    ? [
        {
          path: "versions.yaml",
          content: versionsCodec.emit(versionsData(await readVersions(deps.db, project.id))),
        },
      ]
    : [];
  return [
    ...versions,
    ...buildInitialSpecFiles({
      projectName: project.name,
      organizationSlug: organization?.slug ?? project.organizationId,
      projectSlug: projectSlugOf(project.name),
      versioned: deps.versioned === true,
      // The spec is written in the project's content language (ADR 0007), whoever's interface language it was made in.
      contentLocale: project.contentLocale.toLowerCase().startsWith("fr") ? "fr" : "en",
    }),
    ...ideaFiles({
      sentence: project.description,
      // A person who signed up with an e-mail address may have no name: "Koklo" is the contributor then.
      author: author?.name.trim() || "Koklo",
      at: (deps.now ?? (() => new Date()))(),
    }),
  ];
}

/** Another project holds the repository name (the unique index of the projects). */
const isUniqueViolation = (error: unknown): boolean => {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return code === "23505" || cause?.code === "23505";
};

const codeOf = (error: unknown): CreationFailure =>
  error instanceof CreationFailureError ? error.code : "unexpected";

/**
 * One step: running, then done, or failed with the reason. A failure is recorded and never thrown: the job ends
 * normally, the person sees the step flagged with the retry button and nothing she typed is lost (KO-106).
 */
async function runStep(
  deps: CreationDeps,
  projectId: string,
  step: Step,
  work: () => Promise<Partial<typeof projectCreations.$inferInsert> | undefined>,
): Promise<boolean> {
  await mark(deps.db, projectId, step, "running", { failure: null });
  try {
    const extra = await work();
    await mark(deps.db, projectId, step, "done", extra ?? {});
    deps.log?.({ projectId, step });
    return true;
  } catch (error) {
    const failure = codeOf(error);
    await mark(deps.db, projectId, step, "failed", { failure });
    deps.log?.({ projectId, step, failure });
    return false;
  }
}

/**
 * The job `project-info.create-repository` (KO-106): reaches or creates the project's repository, then lays down the
 * initial spec. Each step is skipped when it is done already, so a retry takes up where the failure left it; the job
 * is safe to run twice. No request waits for it: GitHub being down only flags a step.
 */
export async function createProjectRepository(
  deps: CreationDeps,
  projectId: string,
): Promise<"done" | "failed" | "nothing"> {
  const [row] = await deps.db
    .select({ project: projects, creation: projectCreations })
    .from(projects)
    .innerJoin(projectCreations, eq(projectCreations.projectId, projects.id))
    .where(eq(projects.id, projectId));
  if (!row) return "nothing";
  const { creation } = row;
  const target = (): CreationProject => row.project;
  await deps.db
    .update(projectCreations)
    .set({ attempts: creation.attempts + 1 })
    .where(eq(projectCreations.projectId, projectId));

  if (creation.repository !== "done") {
    const ok = await runStep(deps, projectId, "repository", async () => {
      if (creation.mode === "link") {
        await deps.host.check(target());
        return undefined;
      }
      const made = await deps.host.create(target(), {
        alreadyMade: creation.repositoryCreated,
        // An earlier run started: it may have crashed right after the repository was made.
        retried: creation.attempts > 0,
        record: async (name) => {
          try {
            await deps.db
              .update(projects)
              .set({ repoName: name })
              .where(eq(projects.id, projectId));
          } catch (error) {
            if (isUniqueViolation(error)) return false;
            throw error;
          }
          row.project = { ...row.project, repoName: name };
          return true;
        },
      });
      // The repository may carry another name than the one asked (GitHub already held it): the project follows it.
      await deps.db
        .update(projects)
        .set({ repoName: made.name, branch: made.branch })
        .where(eq(projects.id, projectId));
      row.project = { ...row.project, repoName: made.name, branch: made.branch };
      return { repositoryCreated: true };
    });
    if (!ok) return "failed";
  }

  if (creation.spec !== "done") {
    const files = await initialFiles(deps, row.project, creation);
    const ok = await runStep(deps, projectId, "spec", async () => {
      await deps.host.layDownSpec(target(), files);
      return undefined;
    });
    if (!ok) return "failed";
  }
  await deps.requestSync(projectId);
  return "done";
}
