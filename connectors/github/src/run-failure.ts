import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/core";

/**
 * What a failed workflow run's log says (Delivery, KO-1106): its first failed job and step, and that job's log as text;
 * or why it could not be read (`access`: the app may not read Actions; `expired`: GitHub no longer keeps the log;
 * `other`: GitHub did not answer). The log is only handed on: Delivery keeps its last lines, secrets masked.
 */
export type RunFailure =
  | { readonly job: string | null; readonly step: string | null; readonly log: string }
  | { readonly unread: "access" | "expired" | "other" };

/** The most of a job's log read: 2 MB, of which Delivery keeps the last lines. */
const MAX_LOG = 2 * 1024 * 1024;

interface Job {
  readonly id: number;
  readonly name: string;
  readonly conclusion: string | null;
  readonly steps?: readonly { readonly name: string; readonly conclusion: string | null }[];
}

const unreadOf = (error: unknown): RunFailure => {
  const status = (error as { status?: number } | null)?.status;
  if (status === 403 || status === 401) return { unread: "access" };
  if (status === 404 || status === 410) return { unread: "expired" };
  return { unread: "other" };
};

/** The failed job of run `runId` of `repository` (`owner/name`) and its log, with an installation token. */
export async function readRunFailure(
  app: { readonly appId: string; readonly privateKey: string },
  installationId: number,
  repository: string,
  runId: number,
): Promise<RunFailure> {
  const [owner, repo] = repository.split("/");
  if (!owner || !repo) return { unread: "other" };
  const octokit = new Octokit({
    authStrategy: createAppAuth,
    auth: { appId: app.appId, privateKey: app.privateKey, installationId },
  });
  try {
    const { data } = await octokit.request("GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs", {
      owner,
      repo,
      run_id: runId,
      filter: "latest",
      per_page: 100,
    });
    const jobs = (data as { jobs: Job[] }).jobs;
    const job =
      jobs.find((item) => item.conclusion === "failure") ??
      jobs.find((item) => item.conclusion !== "success");
    if (!job) return { job: null, step: null, log: "" };
    const step = job.steps?.find((item) => item.conclusion === "failure")?.name ?? null;
    const logs = await octokit.request("GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs", {
      owner,
      repo,
      job_id: job.id,
    });
    const body = logs.data as unknown;
    const text =
      typeof body === "string"
        ? body
        : body instanceof ArrayBuffer
          ? new TextDecoder().decode(body)
          : "";
    return { job: job.name, step, log: text.length > MAX_LOG ? text.slice(-MAX_LOG) : text };
  } catch (error) {
    return unreadOf(error);
  }
}
