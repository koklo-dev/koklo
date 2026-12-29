import { formatVersion, isSigned, type VersionState } from "@koklo/contract";
import {
  type Database,
  type Executor,
  projects,
  projectVersions,
  specChanges,
  specEntities,
} from "@koklo/db";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { type CodecRegistry, VERSION_CONTENT_KIND } from "./codecs.ts";
import { publish } from "./events.ts";
import { type SpecGit, TagExistsError } from "./git-port.ts";
import { readVersions, tagNameOf, type VersionRow, writeVersionsFile } from "./versions.ts";
import type { Author } from "./write.ts";

/**
 * The tag of a signed version on the spec repository (ADR 0002, KO-606): once the sync has committed the signature's
 * `content.yaml` (and so everything before it: the sync commits in order and cuts its commit there), the annotated tag
 * `spec-vX.Y.Z` goes on that commit and a GitHub release tells what the client signed. `versions.yaml` then says the
 * tag. Every step can run again: a tag already on that commit is Koklo's, a release already there is left alone.
 */

export type TagDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly git: SpecGit;
  readonly now?: () => Date;
};

export type TagOutcome =
  /** Nothing to tag: the version is gone, or not signed. */
  | { readonly kind: "skipped" }
  /** The sync has not committed the signature yet: try again later. */
  | { readonly kind: "waiting" }
  /** The tag is on the commit that holds the signature (`already`: it was before this run). */
  | { readonly kind: "set"; readonly tag: string; readonly sha: string; readonly already: boolean }
  /** A tag of that name was set by hand on another commit: Koklo never moves it, the page reports it. */
  | { readonly kind: "taken"; readonly tag: string; readonly sha: string };

/** Who writes `versions.yaml` when the tag is set. */
const KOKLO: Author = { id: "koklo", name: "Koklo", email: "noreply@koklo.invalid" };

const TAG_PREFIX = "spec-v";

/** Sets the tag of version `versionId` of project `projectId`; git failures are thrown for the caller to retry. */
export async function tagVersion(
  deps: TagDeps,
  job: { readonly projectId: string; readonly versionId: string },
): Promise<TagOutcome> {
  const { db } = deps;
  const versions = await readVersions(db, job.projectId);
  const version = versions.find((row) => row.id === job.versionId);
  if (!version || !isSigned(version.state as VersionState) || version.tagChangeId === null) {
    return { kind: "skipped" };
  }
  const tag = tagNameOf(version);
  if (version.tagState === "set" && version.tagSha !== null) {
    return { kind: "set", tag, sha: version.tagSha, already: true };
  }
  const [change] = await db
    .select({ sync: specChanges.sync, commitSha: specChanges.commitSha })
    .from(specChanges)
    .where(eq(specChanges.id, version.tagChangeId));
  if (change?.sync !== "committed" || change.commitSha === null) return { kind: "waiting" };
  const sha = change.commitSha;

  const existing = await deps.git.tags(TAG_PREFIX);
  const held = existing.find((item) => item.name === tag);
  if (held && held.sha !== sha) {
    await reportHandTags(db, versions, existing, { versionId: version.id, error: "taken" });
    return { kind: "taken", tag, sha: held.sha };
  }
  if (!held) {
    try {
      await deps.git.createTag({ name: tag, sha, message: await tagMessage(db, version) });
    } catch (error) {
      // Set meanwhile: the next run reads where it points.
      if (error instanceof TagExistsError) return { kind: "waiting" };
      throw error;
    }
  }
  await deps.git.createRelease({
    tag,
    name: version.title
      ? `v${formatVersion(version)} · ${version.title}`
      : `v${formatVersion(version)}`,
    body: await releaseBody(db, version),
  });

  const at = deps.now?.() ?? new Date();
  await db.transaction(async (tx) => {
    await tx.select().from(projects).where(eq(projects.id, job.projectId)).for("update");
    await tx
      .update(projectVersions)
      .set({ tagState: "set", tagSha: sha, taggedAt: at, tagError: null, updatedAt: at })
      .where(eq(projectVersions.id, version.id));
    await writeVersionsFile(tx, deps.codecs, job.projectId, KOKLO);
    await reportHandTags(tx, await readVersions(tx, job.projectId), existing);
    await publish(tx, { type: "framing.changed", projectId: job.projectId });
  });
  return { kind: "set", tag, sha, already: held !== undefined };
}

/**
 * A try that did not set the tag (GitHub unreachable, the sync not done, the name taken): the reason stays on the
 * version, which becomes `failed` once the job has no try left. A tag already set stays set.
 */
export async function recordTagFailure(
  db: Database,
  versionId: string,
  input: { readonly error: string; readonly final: boolean },
): Promise<void> {
  await db
    .update(projectVersions)
    .set({ tagError: input.error.slice(0, 500), ...(input.final ? { tagState: "failed" } : {}) })
    .where(
      and(
        eq(projectVersions.id, versionId),
        or(
          isNull(projectVersions.tagState),
          inArray(projectVersions.tagState, ["pending", "failed"]),
        ),
      ),
    );
  await publishFor(db, versionId);
}

/**
 * The signed versions of a project whose tag is still to set and whose signature the sync has committed: the worker
 * queues their job again after a commit, so a tag that failed after its retries is set once GitHub answers again.
 */
export async function tagsToSet(db: Database, projectId: string): Promise<string[]> {
  const rows = await db
    .select({ id: projectVersions.id })
    .from(projectVersions)
    .innerJoin(specChanges, eq(specChanges.id, projectVersions.tagChangeId))
    .where(
      and(
        eq(projectVersions.projectId, projectId),
        isNotNull(projectVersions.tagChangeId),
        inArray(projectVersions.tagState, ["pending", "failed"]),
        eq(specChanges.sync, "committed"),
      ),
    );
  return rows.map((row) => row.id);
}

/**
 * The `spec-v*` tags Koklo did not set, each written on the version of its number (ADR 0002: reported, never
 * imported); a version with no such tag has none. `taken`: the version being tagged found its own name set by hand.
 */
async function reportHandTags(
  db: Executor,
  versions: readonly VersionRow[],
  tags: readonly { readonly name: string; readonly sha: string }[],
  taken?: { readonly versionId: string; readonly error: string },
): Promise<void> {
  for (const version of versions) {
    const found = tags.find((item) => item.name === tagNameOf(version));
    const mine = version.tagState === "set" && found?.sha === version.tagSha;
    const hand = found && !mine ? found.sha : null;
    const failed = taken?.versionId === version.id;
    if (hand === version.handTagSha && !failed) continue;
    await db
      .update(projectVersions)
      .set({
        handTagSha: hand,
        ...(failed ? { tagState: "failed" as const, tagError: taken.error } : {}),
      })
      .where(eq(projectVersions.id, version.id));
  }
}

async function publishFor(db: Database, versionId: string): Promise<void> {
  const [row] = await db
    .select({ projectId: projectVersions.projectId })
    .from(projectVersions)
    .where(eq(projectVersions.id, versionId));
  if (row) await publish(db, { type: "framing.changed", projectId: row.projectId });
}

/** What the signature's `content.yaml` says: who signed, how many elements, the fingerprint. */
async function signedContent(db: Database, version: VersionRow) {
  const [row] = await db
    .select({ data: specEntities.data })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, version.projectId),
        eq(specEntities.kind, VERSION_CONTENT_KIND),
        eq(specEntities.key, formatVersion(version)),
      ),
    );
  const data = (row?.data ?? {}) as {
    signedBy?: string;
    signedAt?: string;
    elements?: readonly { kind: string }[];
  };
  return {
    by: data.signedBy ?? "",
    at: (data.signedAt ?? version.validatedAt?.toISOString() ?? "").slice(0, 10),
    elements: data.elements ?? [],
  };
}

async function tagMessage(db: Database, version: VersionRow): Promise<string> {
  const signed = await signedContent(db, version);
  const by = signed.by ? ` by ${signed.by}` : "";
  return `Spec v${formatVersion(version)} signed${by} on ${signed.at}\n\nFingerprint: ${version.fingerprint ?? ""}\n`;
}

/**
 * The release's text, the client's summary of the version: its title and goal, who signed and when, what it holds by
 * kind of element, and where the full list is.
 */
async function releaseBody(db: Database, version: VersionRow): Promise<string> {
  const signed = await signedContent(db, version);
  const number = formatVersion(version);
  const kinds = new Map<string, number>();
  for (const element of signed.elements)
    kinds.set(element.kind, (kinds.get(element.kind) ?? 0) + 1);
  const [project] = await db
    .select({ specPath: projects.specPath })
    .from(projects)
    .where(eq(projects.id, version.projectId));
  const root = project?.specPath ? `${project.specPath}/` : "";
  return [
    ...(version.goal ? [version.goal, ""] : []),
    `Signed${signed.by ? ` by ${signed.by}` : ""} on ${signed.at}.`,
    "",
    `Content: ${signed.elements.length} element${signed.elements.length === 1 ? "" : "s"}`,
    ...[...kinds]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([kind, count]) => `- ${kind}: ${count}`),
    "",
    `Fingerprint: \`${version.fingerprint ?? ""}\``,
    `The full list is in \`${root}versions/v${number}/content.yaml\`.`,
    "",
  ].join("\n");
}
