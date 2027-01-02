import type { projects } from "@koklo/db";
import { createFormatter, type Translator } from "@koklo/kit";
import { type CheckRunJob, PermanentGitError } from "@koklo/sync";
import type { GitFactory } from "./git-factory.ts";

type Project = typeof projects.$inferSelect;

export interface CheckRunDeps {
  /** The project the check run is on; undefined once it was erased. */
  readonly projectOf: (projectId: string) => Promise<Project | undefined>;
  readonly gitFor: GitFactory;
  /** Every installed module's catalog, for the check's title and summary. */
  readonly translator: Translator;
}

/** What a try did: published, or nothing to publish (the project is gone, or GitHub refuses for good). */
export type CheckRunOutcome = { readonly kind: "published" } | { readonly kind: "skipped" };

/** A commit GitHub accepts: its full SHA. */
const FULL_SHA = /^[0-9a-f]{40}$/i;

/**
 * A `check-run` job (KO-1011): the check run a module asked for with `ctx.checks.publish`, published on its commit through
 * the project's git port (`gitFor`, as the `version-tag` job). Its title and summary are written in the project's
 * content language, its dates as a day in UTC (GitHub shows the check to anyone, in no one's time zone). A GitHub that
 * does not answer throws, so that pg-boss tries again with backoff (`CHECK_RUN_QUEUE_OPTIONS`); a lasting refusal (no
 * installation, access removed, commit unknown) skips it, since retrying would not help.
 */
export async function runCheckRun(deps: CheckRunDeps, job: CheckRunJob): Promise<CheckRunOutcome> {
  if (!FULL_SHA.test(job.sha)) return { kind: "skipped" };
  const project = await deps.projectOf(job.projectId);
  if (!project) return { kind: "skipped" };
  const locale = project.contentLocale;
  const t = deps.translator.forLocale(locale);
  const format = createFormatter(locale, "UTC");
  const render = (ref: CheckRunJob["title"]) => {
    const params = { ...(ref.params ?? {}) };
    for (const name of job.dates ?? []) {
      const value = params[name];
      if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
        params[name] = format.date(value, { day: "numeric", month: "long" });
      }
    }
    return t(ref.key, params);
  };
  try {
    const git = await deps.gitFor(project);
    await git.publishCheck({
      repository: job.repository,
      sha: job.sha.toLowerCase(),
      name: job.name,
      status: job.state === "in_progress" ? "in_progress" : "completed",
      ...(job.state === "in_progress" ? {} : { conclusion: job.state }),
      title: render(job.title),
      summary: render(job.summary),
    });
  } catch (error) {
    if (error instanceof PermanentGitError) return { kind: "skipped" };
    throw error;
  }
  return { kind: "published" };
}
