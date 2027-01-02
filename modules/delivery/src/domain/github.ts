/**
 * What Delivery reads of GitHub (sprint 11 decisions): a deployment workflow's runs, the release pull request and its
 * `koklo/version` check, the merges towards a followed branch. Pure rules; the operations record what they say.
 */

/** The Acceptance's check on the release pull request (KO-1011): Delivery reads its conclusion, never computes it. */
export const VERSION_CHECK = "koklo/version";

/** A workflow deploys when its file or its name says so: `deploy.yml`, "Deploy", "Release", "Déploiement". */
export function isDeploymentWorkflow(name: string, path: string): boolean {
  const file = path.split("/").at(-1) ?? "";
  return /deploy|release|d[ée]ploi/i.test(`${file} ${name}`);
}

/**
 * The version a pull request towards the default branch releases: its title (`chore(main): release 0.1.0`, `Release
 * v0.2.0`) or its branch (`release-please--branches--main--components--koklo` says none, `release/v0.1.0` does). Null
 * for any other pull request.
 */
export function releaseVersionOf(title: string, headBranch: string): string | null {
  const inTitle = /\brelease\b[^\d]{0,20}v?(\d{1,4}\.\d{1,4}\.\d{1,4})\b/i.exec(title)?.[1];
  if (inTitle) return inTitle;
  const inBranch = /^release[/-]v?(\d{1,4}\.\d{1,4}\.\d{1,4})$/i.exec(headBranch)?.[1];
  return inBranch ?? null;
}

/** The states of a recorded deployment. */
export const DEPLOYMENT_STATES = ["queued", "running", "succeeded", "failed"] as const;
export type DeploymentState = (typeof DEPLOYMENT_STATES)[number];

/**
 * A workflow run's state as GitHub says it (`status` queued, in_progress, completed; `conclusion` success, failure,
 * cancelled, timed_out…): a completed run that did not succeed failed, a skipped or neutral one is left out (null).
 */
export function deploymentStateOf(
  status: string,
  conclusion: string | null,
): DeploymentState | null {
  if (status === "completed") {
    if (conclusion === "success") return "succeeded";
    if (conclusion === "skipped" || conclusion === "neutral") return null;
    return "failed";
  }
  if (status === "in_progress") return "running";
  return "queued";
}

/** The first line of a commit message, at most 120 characters: what the history says went live. */
export function headlineOf(message: string): string {
  const first = (message.split("\n")[0] ?? "").trim();
  return first.length > 120 ? `${first.slice(0, 119)}…` : first;
}

/** A pull request's or a commit's ticket (`TK-116`), when its title names one; null otherwise. */
export function ticketOf(text: string): string | null {
  return /\bTK-\d{1,6}\b/i.exec(text)?.[0]?.toUpperCase() ?? null;
}
