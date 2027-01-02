import { type Database, projects } from "@koklo/db";
import type { KitChecks } from "@koklo/kit";
import type { CheckRunJob } from "@koklo/sync";
import { eq } from "drizzle-orm";

/** Where `ctx.checks.publish` sends check runs for the worker's `check-run` job (KO-1011): pg-boss, a list in tests. */
export interface CheckQueue {
  send(job: CheckRunJob): Promise<void>;
}

/**
 * `ctx.checks` for a call about `projectId` (KO-1011): `publish` hands the run to `defer`, which queues it once the
 * write committed (a rolled-back operation publishes nothing); `available` says whether the project's repository is
 * linked to the GitHub App. None without a project: a check run is always on a project's commit.
 */
export function kitChecksOf(
  db: Database,
  queue: CheckQueue,
  projectId: string | null,
  defer: (work: () => Promise<unknown>) => void,
): KitChecks | undefined {
  if (!projectId) return undefined;
  return {
    publish: async (run) => {
      defer(() => queue.send({ ...run, projectId }));
    },
    available: async () => {
      const [project] = await db
        .select({ installationId: projects.installationId })
        .from(projects)
        .where(eq(projects.id, projectId));
      return project?.installationId !== null && project?.installationId !== undefined;
    },
  };
}
