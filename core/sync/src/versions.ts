import {
  compareVersions,
  currentVersionOf,
  formatVersion,
  isSigned,
  resolveVersion,
  type VersionState,
} from "@koklo/contract";
import {
  type Executor,
  projectVersions,
  specEntities,
  specEvolutions,
  versionEntities,
  versionFollows,
} from "@koklo/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { type CodecRegistry, type EntityData, VERSIONS_KEY, VERSIONS_KIND } from "./codecs.ts";
import { InvalidEntityError } from "./errors.ts";
import { type Author, writeEntity } from "./write.ts";

export type VersionRow = typeof projectVersions.$inferSelect;

/** A project's versions, by number. */
export async function readVersions(db: Executor, projectId: string): Promise<VersionRow[]> {
  const rows = await db
    .select()
    .from(projectVersions)
    .where(eq(projectVersions.projectId, projectId));
  return rows.sort(compareVersions);
}

/**
 * The version a person's desktop follows in a project (KO-603): the one picked in the badge's menu, else the current one
 * (the lowest unsigned). Undefined for a project with no version.
 */
export async function followedVersionOf(
  db: Executor,
  userId: string | null,
  projectId: string,
  versions: readonly VersionRow[],
): Promise<VersionRow | undefined> {
  const [row] =
    userId === null
      ? []
      : await db
          .select({ versionId: versionFollows.versionId })
          .from(versionFollows)
          .where(and(eq(versionFollows.userId, userId), eq(versionFollows.projectId, projectId)));
  return (
    versions.find((version) => version.id === row?.versionId) ??
    currentVersionOf(versions as VersionRow[])
  );
}

/**
 * Where a new element goes when nothing says (ADR 0003): the version the author's desktop follows, unless the client
 * signed it; else the current one.
 */
export async function defaultPlanOf(
  db: Executor,
  userId: string | null,
  projectId: string,
  versions: readonly VersionRow[],
): Promise<string | null> {
  const followed = await followedVersionOf(db, userId, projectId, versions);
  if (followed && !isSigned(followed.state as VersionState)) return followed.id;
  return currentVersionOf(versions as VersionRow[])?.id ?? null;
}

/** The number of the project's first version, which a file without `planned_for` is planned for. */
export const firstVersionOf = (versions: readonly VersionRow[]): string | null =>
  versions[0] ? formatVersion(versions[0]) : null;

/** `planned_for` of an element: its version's number, or null for "Later". */
export function plannedForOf(versions: readonly VersionRow[], id: string | null): string | null {
  const version = versions.find((row) => row.id === id);
  return version ? formatVersion(version) : null;
}

/** The version of a number; null for "Later", undefined when the project has no such version. */
export function idOfPlanned(
  versions: readonly VersionRow[],
  number: string | null,
): string | null | undefined {
  if (number === null) return null;
  return versions.find((row) => formatVersion(row) === number)?.id;
}

/** How `planned_for` is kept beside the data: the number, `later`, or null for a file that says nothing. */
export const plannedText = (plannedFor: string | null | undefined): string | null =>
  plannedFor === undefined ? null : (plannedFor ?? "later");

type Planning = {
  readonly plannedVersionId?: string | null;
  readonly retiredInVersionId?: string | null;
};

/**
 * Tells the insert trigger of `spec_entities` that this transaction says itself where its elements are planned, so
 * that a null `planned_version_id` stays "Later". Without it (code from before versions, running during a rolling
 * deploy or after a rollback) the database plans a plannable element for the lowest unsigned version.
 */
export async function planExplicitly(db: Executor): Promise<void> {
  await db.execute(sql`select set_config('koklo.planning', 'explicit', true)`);
}

/**
 * What a write does to where an element is planned: a new one takes the version its author's desktop follows (else the
 * current one) unless told otherwise, an existing one only moves when asked, never out of or into a version the client
 * signed (ADR 0003). `before` and `after` are what the change log adds to the element's fields.
 */
export function planningChange(
  versions: readonly VersionRow[],
  existing: typeof specEntities.$inferSelect | undefined,
  plannable: boolean,
  input: { readonly op: "create" | "update" | "delete" } & Planning,
  /** Where a new element goes when the input does not say: the author's followed version (KO-603); the current one. */
  fallback?: string | null,
): { set: Planning; before: Record<string, unknown>; after: Record<string, unknown> } {
  const set: { plannedVersionId?: string | null; retiredInVersionId?: string | null } = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  if (!plannable) {
    if (input.plannedVersionId || input.retiredInVersionId) {
      throw new InvalidEntityError("This kind of element is not planned for a version.");
    }
    return { set, before, after };
  }
  if (input.op === "delete") return { set, before, after };

  const check = (id: string | null) => {
    if (id === null) return;
    const version = versions.find((row) => row.id === id);
    if (!version) throw new InvalidEntityError("This version is not one of the project's.");
    if (isSigned(version.state as VersionState)) {
      throw new InvalidEntityError("The content of a signed version does not change.");
    }
  };
  const words = [
    ["plannedVersionId", "planned_for"],
    ["retiredInVersionId", "retired_in"],
  ] as const;

  if (input.op === "create") {
    const asked = input.plannedVersionId;
    if (asked !== undefined) check(asked);
    set.plannedVersionId =
      asked !== undefined
        ? asked
        : fallback !== undefined
          ? fallback
          : (currentVersionOf(versions as VersionRow[])?.id ?? null);
    set.retiredInVersionId = null;
    return { set, before, after };
  }
  for (const [column, word] of words) {
    const next = input[column];
    const previous = existing?.[column] ?? null;
    if (next === undefined || next === previous) continue;
    check(previous);
    check(next);
    set[column] = next;
    before[word] = plannedText(plannedForOf(versions, previous));
    after[word] = plannedText(plannedForOf(versions, next));
  }
  return { set, before, after };
}

/** What `versions.yaml` says of these versions. */
export const versionsData = (versions: readonly VersionRow[]): EntityData => ({
  versions: versions.map((version) => ({
    number: formatVersion(version),
    title: version.title,
    goal: version.goal,
    state: version.state,
    ...(version.validatedAt ? { signedAt: version.validatedAt.toISOString() } : {}),
    ...(version.tagState === "set" ? { tag: tagNameOf(version) } : {}),
  })),
});

/** The tag Koklo sets on the spec repository when the client signs a version (ADR 0002): `spec-v0.1.0`. */
export const tagNameOf = (version: { major: number; minor: number; patch: number }): string =>
  `spec-v${formatVersion(version)}`;

/**
 * Writes `versions.yaml` from the project's versions, as a spec change like any other: the next sync commits it. To be
 * called inside the transaction that changed the versions, with the project locked.
 */
export async function writeVersionsFile(
  db: Executor,
  codecs: CodecRegistry,
  projectId: string,
  author: Author,
): Promise<void> {
  const data = versionsData(await readVersions(db, projectId));
  const [existing] = await db
    .select({ version: specEntities.version, deletedAt: specEntities.deletedAt })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        eq(specEntities.kind, VERSIONS_KIND),
        eq(specEntities.key, VERSIONS_KEY),
      ),
    );
  const common = { projectId, kind: VERSIONS_KIND, author, data };
  await writeEntity(
    db,
    codecs,
    existing && existing.deletedAt === null
      ? { ...common, op: "update", key: VERSIONS_KEY, baseVersion: existing.version }
      : { ...common, op: "create" },
  );
}

/**
 * The content of one of a project's versions (`resolveVersion` of ADR 0003), read from the database: each element in its
 * state at that version, its planned evolutions applied (KO-604). A version the client signed reads from its snapshot
 * (KO-605): the working copy has moved on to the next version since.
 */
export async function resolveProjectVersion(db: Executor, projectId: string, versionId: string) {
  const [versions, elements, evolutions] = await Promise.all([
    readVersions(db, projectId),
    db
      .select()
      .from(specEntities)
      .where(eq(specEntities.projectId, projectId))
      .orderBy(asc(specEntities.kind), asc(specEntities.key)),
    db
      .select({
        entityId: specEvolutions.entityId,
        versionId: specEvolutions.versionId,
        data: specEvolutions.data,
      })
      .from(specEvolutions)
      .where(and(eq(specEvolutions.projectId, projectId), isNull(specEvolutions.deletedAt))),
  ]);
  const version = versions.find((row) => row.id === versionId);
  if (version && isSigned(version.state as VersionState) && version.fingerprint !== null) {
    const copied = await db
      .select({
        entityId: versionEntities.entityId,
        kind: versionEntities.kind,
        key: versionEntities.key,
        data: versionEntities.data,
      })
      .from(versionEntities)
      .where(eq(versionEntities.versionId, versionId))
      .orderBy(asc(versionEntities.kind), asc(versionEntities.key));
    return copied.flatMap((item) => {
      const element = elements.find((row) => row.kind === item.kind && row.key === item.key);
      return element ? [{ ...element, data: item.data }] : [];
    });
  }
  return resolveVersion(
    elements.filter((row) => row.deletedAt === null),
    versions,
    versionId,
    evolutions.flatMap((row) =>
      row.versionId === null ? [] : [{ ...row, versionId: row.versionId }],
    ),
  );
}
