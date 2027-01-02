import { type Database, projects } from "@koklo/db";
import { type CodecRegistry, PermanentGitError, type SyncOutcome, syncProject } from "@koklo/sync";
import { eq } from "drizzle-orm";
import type { GitFactory } from "./git-factory.ts";

/** A synchronization job: builds the project's git port, then synchronizes. */
export async function runSync(
  deps: {
    db: Database;
    codecs: CodecRegistry;
    gitFor: GitFactory;
    versioned?: boolean;
    /**
     * The modules on for this instance (KO-1301): a module's spec files (`functional/`, `design/`, `data/`…) are
     * synchronized only while it is listed, and move the repository to their format (the Design 4, the mockups 5, the
     * deliverables 6).
     */
    modules?: readonly string[];
  },
  projectId: string,
): Promise<SyncOutcome> {
  const [project] = await deps.db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return { kind: "idle" };
  let git: Awaited<ReturnType<GitFactory>>;
  try {
    git = await deps.gitFor(project);
  } catch (error) {
    const failing = {
      head: () =>
        Promise.reject(
          error instanceof PermanentGitError ? error : new PermanentGitError(String(error)),
        ),
      listFiles: () => Promise.reject(error),
      readFile: () => Promise.reject(error),
      commit: () => Promise.reject(error),
      tags: () => Promise.reject(error),
      createTag: () => Promise.reject(error),
      createRelease: () => Promise.reject(error),
      publishCheck: () => Promise.reject(error),
    };
    return syncProject({ db: deps.db, codecs: deps.codecs, git: failing }, projectId);
  }
  return syncProject(
    {
      db: deps.db,
      codecs: deps.codecs,
      git,
      versioned: deps.versioned === true,
      modules: deps.modules ?? [],
    },
    projectId,
  );
}
