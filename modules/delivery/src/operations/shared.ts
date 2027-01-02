import { type OperationContext, z } from "@koklo/kit";
import { type Environment, type EnvironmentFact, environmentsOf } from "../domain/environments.ts";

/** A version of the project (`0.2.0`, or `v0.2.0`). */
export const VersionNumber = z
  .string()
  .regex(/^v?\d+\.\d+\.\d+$/)
  .transform((value) => value.replace(/^v/, ""));

/** The states of a version the client signed: the only ones Delivery follows. */
export const SIGNED_STATES = ["validated", "construction", "acceptance", "delivered"] as const;
export type SignedState = (typeof SIGNED_STATES)[number];
const SIGNED = new Set<string>(SIGNED_STATES);

export interface VersionFact {
  readonly number: string;
  readonly state: string;
  /** The client accepted its acceptance report. */
  readonly accepted?: boolean;
  /** When it went live (Delivery, KO-1105). */
  readonly deliveredAt?: string | null;
}

const parts = (number: string) => number.split(".").map((part) => Number.parseInt(part, 10) || 0);
export function compareNumbers(a: string, b: string): number {
  const [x, y] = [parts(a), parts(b)];
  for (let index = 0; index < 3; index += 1) {
    const diff = (x[index] ?? 0) - (y[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * The signed versions Delivery lists ("Vers la production"), lowest first: every one not delivered yet, and the last
 * delivered one.
 */
export function listedVersions<Version extends VersionFact>(
  versions: readonly Version[],
): Version[] {
  const signed = versions
    .filter((version) => SIGNED.has(version.state))
    .sort((a, b) => compareNumbers(a.number, b.number));
  const waiting = signed.filter((version) => version.state !== "delivered");
  const lastDelivered = signed.filter((version) => version.state === "delivered").at(-1);
  return [...(lastDelivered ? [lastDelivered] : []), ...waiting];
}

/**
 * The version Delivery follows: the one asked when it is listed, else the lowest signed one not delivered yet, else the
 * last delivered one; null before any signature.
 */
export function followedVersion<Version extends VersionFact>(
  versions: readonly Version[],
  asked?: string,
): Version | null {
  const listed = listedVersions(versions);
  const named = asked ? listed.find((version) => version.number === asked) : undefined;
  return named ?? listed.find((version) => version.state !== "delivered") ?? listed.at(-1) ?? null;
}

/** The project's versions, as Versions gives them. */
export async function versionsOf(ctx: OperationContext, projectId: string): Promise<VersionFact[]> {
  return (await versionsListOf(ctx, projectId)).versions;
}

/** The project's versions and the first name of its client who validates, as Versions gives them. */
export async function versionsListOf(
  ctx: OperationContext,
  projectId: string,
): Promise<{ versions: VersionFact[]; client: string | null }> {
  const read = await ctx.call<{ versions: VersionFact[]; client?: string | null }>(
    "versions.list",
    {
      projectId,
    },
  );
  return { versions: read.versions, client: read.client ?? null };
}

interface EnvironmentItem {
  readonly id: string;
  readonly title: string;
  readonly summary: string | null;
  readonly cells?: readonly string[];
}

/**
 * The environments of the Technical deliverable for a version (`technical.items`, section `environments`: its address
 * and deployment line are the window's two cells), in its order; Koklo's defaults when it has none, or when the
 * Technical module is not there.
 */
export async function environmentsFor(
  ctx: OperationContext,
  projectId: string,
  version: string | null,
): Promise<{ environments: readonly Environment[]; source: "technical" | "default" }> {
  const facts: EnvironmentFact[] = [];
  try {
    for (let page = 1; page <= 5; page += 1) {
      const read = await ctx.call<{ items: EnvironmentItem[]; total: number; pageSize: number }>(
        "technical.items",
        { projectId, section: "environments", ...(version ? { version } : {}), page },
      );
      for (const item of read.items) {
        facts.push({
          id: item.id,
          title: item.title,
          address: item.cells?.[0] ?? item.summary,
          deployment: item.cells?.[1] ?? "",
        });
      }
      if (page * (read.pageSize || 10) >= read.total) break;
    }
  } catch {
    // No Technical deliverable to read: Koklo's defaults.
    return environmentsOf([]);
  }
  return environmentsOf(facts);
}

/** `owner/name`, in lowercase, to compare a webhook's repository with the project's. */
export const repositoryKey = (fullName: string): string => fullName.trim().toLowerCase();

/**
 * The repository Delivery follows: the code repository the Acceptance tried its latest campaign on, else the project's
 * own; null when neither is known.
 */
export async function codeRepositoryOf(
  ctx: OperationContext,
  projectId: string,
): Promise<string | null> {
  const tried = await ctx
    .call<{ campaign: { repository: string } | null }>("acceptance.overview", { projectId })
    .then((read) => read.campaign?.repository ?? null)
    .catch(() => null);
  if (tried?.includes("/")) return tried;
  const project = await ctx
    .call<{ repoOwner?: string | null; repoName?: string | null }>("projects.get", { projectId })
    .catch(() => null);
  return project?.repoOwner && project.repoName ? `${project.repoOwner}/${project.repoName}` : null;
}

/** The person who acts, or null for the system. */
export const actorId = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "system" ? null : ctx.actor.userId;
