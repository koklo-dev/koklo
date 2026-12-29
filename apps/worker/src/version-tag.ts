import { type Database, projects } from "@koklo/db";
import {
  type CodecRegistry,
  PermanentGitError,
  recordTagFailure,
  type TagOutcome,
  tagVersion,
  VERSION_TAG_QUEUE_OPTIONS,
  type VersionTagJob,
} from "@koklo/sync";
import { eq } from "drizzle-orm";
import type { GitFactory } from "./git-factory.ts";

export type VersionTagDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly gitFor: GitFactory;
  /** Asks the sync to run now: it commits the signature the tag waits for, then `versions.yaml` with the tag. */
  readonly requestSync: (projectId: string) => Promise<unknown>;
};

/** Why a try did not set the tag, as the version keeps it: a code, never GitHub's own words. */
export type TagFailure = "sync" | "unreachable" | "blocked";

/** The try did not set the tag and pg-boss tries again later (backoff of `VERSION_TAG_QUEUE_OPTIONS`). */
export class TagNotSetError extends Error {
  readonly reason: TagFailure;
  constructor(reason: TagFailure, options?: { cause?: unknown }) {
    super(`The tag is not set yet (${reason}).`, options);
    this.name = "TagNotSetError";
    this.reason = reason;
  }
}

/**
 * A `version-tag` job (KO-606): builds the project's git port, then sets the tag. Waiting for the sync or a GitHub that
 * does not answer throws, so that pg-boss tries again with backoff; the reason stays on the version, which becomes
 * `failed` with the last try. A lasting refusal (access removed, repository gone) fails it at once: retrying would not
 * help, and the next commit of the sync queues it again once GitHub accepts Koklo's writes. `retryCount` is the job's.
 */
export async function runVersionTag(
  deps: VersionTagDeps,
  job: VersionTagJob,
  retryCount = 0,
): Promise<TagOutcome> {
  const final = retryCount >= VERSION_TAG_QUEUE_OPTIONS.retryLimit;
  const [project] = await deps.db.select().from(projects).where(eq(projects.id, job.projectId));
  if (!project) return { kind: "skipped" };
  let outcome: TagOutcome;
  try {
    const git = await deps.gitFor(project);
    outcome = await tagVersion({ db: deps.db, codecs: deps.codecs, git }, job);
  } catch (error) {
    if (error instanceof PermanentGitError) {
      await recordTagFailure(deps.db, job.versionId, { error: "blocked", final: true });
      return { kind: "skipped" };
    }
    await recordTagFailure(deps.db, job.versionId, { error: "unreachable", final });
    throw new TagNotSetError("unreachable", { cause: error });
  }
  if (outcome.kind === "waiting") {
    await deps.requestSync(job.projectId);
    await recordTagFailure(deps.db, job.versionId, { error: "sync", final });
    throw new TagNotSetError("sync");
  }
  // `versions.yaml` says the tag at the next commit.
  if (outcome.kind === "set") await deps.requestSync(job.projectId);
  return outcome;
}
