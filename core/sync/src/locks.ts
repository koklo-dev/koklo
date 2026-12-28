import { formatVersion, isSigned, type VersionState } from "@koklo/contract";
import { type Executor, specEntities, versionDeliverables } from "@koklo/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { VersionRow } from "./versions.ts";

/**
 * The lock the Functional spec's writes and its freeze take (`lockSpec` of the module, under the same name), here for
 * what writes to the spec outside an operation: a git import and a conflict's resolution. Held until the transaction
 * ends.
 */
export async function lockFunctionalSpec(
  tx: Executor,
  organizationId: string,
  projectId: string,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`${organizationId}:functional-spec:${projectId}`}, 0))`,
  );
}

/** The versions whose Functional spec does not change: signed (ADR 0003), or frozen for them (KO-407). */
export async function lockedFunctionalVersions(
  db: Executor,
  versions: readonly VersionRow[],
): Promise<VersionRow[]> {
  if (versions.length === 0) return [];
  const frozen = await db
    .select({ versionId: versionDeliverables.versionId })
    .from(versionDeliverables)
    .where(
      and(
        inArray(
          versionDeliverables.versionId,
          versions.map((version) => version.id),
        ),
        eq(versionDeliverables.deliverable, "functional"),
        eq(versionDeliverables.state, "frozen"),
      ),
    );
  return versions.filter(
    (version) =>
      isSigned(version.state as VersionState) || frozen.some((row) => row.versionId === version.id),
  );
}

/** The first locked version among these ids (null: "Later", never locked). */
export const lockedAmong = (
  locked: readonly VersionRow[],
  ids: readonly (string | null | undefined)[],
): VersionRow | undefined => locked.find((version) => ids.includes(version.id));

/** A group has no version of its own: it is part of every version it holds a feature of. */
export async function groupVersionIds(
  db: Executor,
  projectId: string,
  group: string,
): Promise<(string | null)[]> {
  const rows = await db
    .select({ id: specEntities.plannedVersionId })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        eq(specEntities.kind, "functional.feature"),
        isNull(specEntities.deletedAt),
        sql`${specEntities.data}->>'group' = ${group}`,
      ),
    );
  return rows.map((row) => row.id);
}

export class LockedVersionError extends Error {
  readonly version: string;
  readonly signed: boolean;

  constructor(version: VersionRow) {
    super(`The Functional spec of v${formatVersion(version)} does not change.`);
    this.name = "LockedVersionError";
    this.version = formatVersion(version);
    this.signed = isSigned(version.state as VersionState);
  }
}
