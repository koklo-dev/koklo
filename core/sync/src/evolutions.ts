import { evolutionRefusal, formatVersion, isSigned, type VersionState } from "@koklo/contract";
import { type Executor, specChanges, specEntities, specEvolutions } from "@koklo/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { CodecRegistry, EntityData } from "./codecs.ts";
import { EntityNotFoundError, InvalidEntityError, VersionConflictError } from "./errors.ts";
import { markPending, publish, readSyncStatus } from "./events.ts";
import { readVersions, type VersionRow } from "./versions.ts";
import type { Author } from "./write.ts";

/**
 * Planned evolutions (ADR 0003, KO-604): the content of an element as it will be in a later version, kept in
 * `spec_evolutions` beside the element's base, logged in `spec_changes` with the version it targets, and committed to
 * git under `versions/vX.Y.Z/evolutions/<path of the element>`.
 */

export type EvolutionRow = typeof specEvolutions.$inferSelect;

const EVOLUTION_PATH = /^versions\/v(\d+\.\d+\.\d+)\/evolutions\/(.+)$/;

/** `versions/v0.2.0/evolutions/functional/rappels/F-020-….md`: where an element's evolution for a version is committed. */
export const evolutionPathOf = (number: string, path: string): string =>
  `versions/v${number}/evolutions/${path}`;

/** The version number and the element's own path of an evolution's file; undefined for any other file. */
export function parseEvolutionPath(
  path: string,
): { readonly number: string; readonly path: string } | undefined {
  const match = EVOLUTION_PATH.exec(path);
  return match ? { number: match[1] as string, path: match[2] as string } : undefined;
}

/** An evolution as it is read: the element's kind and key, the version's number. */
export type EvolutionItem = {
  readonly entityId: string;
  readonly kind: string;
  readonly key: string;
  readonly versionId: string;
  readonly number: string;
  readonly data: EntityData;
  readonly revision: number;
  readonly baseEntityVersion: number;
  readonly updatedAt: Date;
};

/** The live evolutions of a project's live elements (of one kind when given), by key then version number. */
export async function readEvolutions(
  db: Executor,
  projectId: string,
  kind?: string,
  versions?: readonly VersionRow[],
): Promise<EvolutionItem[]> {
  const known = versions ?? (await readVersions(db, projectId));
  const rows = await db
    .select({
      entityId: specEvolutions.entityId,
      kind: specEntities.kind,
      key: specEntities.key,
      versionId: specEvolutions.versionId,
      data: specEvolutions.data,
      revision: specEvolutions.version,
      baseEntityVersion: specEvolutions.baseEntityVersion,
      updatedAt: specEvolutions.updatedAt,
    })
    .from(specEvolutions)
    .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
    .where(
      and(
        eq(specEvolutions.projectId, projectId),
        isNull(specEvolutions.deletedAt),
        isNull(specEntities.deletedAt),
        ...(kind === undefined ? [] : [eq(specEntities.kind, kind)]),
      ),
    )
    .orderBy(asc(specEntities.key));
  const order = new Map(known.map((version, index) => [version.id, index]));
  return rows
    .flatMap((row) => {
      const version = known.find((item) => item.id === row.versionId);
      return version ? [{ ...row, versionId: version.id, number: formatVersion(version) }] : [];
    })
    .sort(
      (a, b) =>
        a.key.localeCompare(b.key) || (order.get(a.versionId) ?? 0) - (order.get(b.versionId) ?? 0),
    );
}

export type EvolutionWrite = {
  readonly projectId: string;
  readonly kind: string;
  readonly key: string;
  /** The version the evolution is for: above the element's, unsigned. */
  readonly versionId: string;
  readonly author: Author;
  /** The evolution's revision the person saw; 0 when it has none yet. */
  readonly baseVersion: number;
} & ({ readonly op: "upsert"; readonly data: unknown } | { readonly op: "delete" });

export type EvolutionResult = {
  readonly key: string;
  /** The evolution's revision after the write; 0 once removed. */
  readonly version: number;
  readonly changeId: number;
  readonly data: EntityData | null;
};

const REFUSALS = {
  later: "An element planned for no version has no base to change: plan it first.",
  notAbove: "A change for its own version or a lower one is written in place, not as an evolution.",
  signed: "The content of a signed version does not change.",
} as const;

/**
 * Writes or removes an element's evolution for a version (ADR 0003), within the request: version check of the evolution
 * alone, log with the version it targets, notification. The element itself is not touched. No call to GitHub.
 */
export async function writeEvolution(
  db: Executor,
  codecs: CodecRegistry,
  input: EvolutionWrite,
): Promise<EvolutionResult> {
  const codec = codecs.get(input.kind);
  if (codec.plannable !== true) {
    throw new InvalidEntityError("This kind of element is not planned for a version.");
  }
  let data: EntityData | null = null;
  if (input.op === "upsert") {
    const valid = codec.validate(input.data);
    if (!valid.ok) throw new InvalidEntityError(valid.message);
    data = valid.data;
    try {
      codec.emit(data);
    } catch (error) {
      throw new InvalidEntityError(error instanceof Error ? error.message : String(error));
    }
    if (codec.keyOf(data) !== input.key) {
      throw new InvalidEntityError("An element's identifier does not change.");
    }
  }

  return db.transaction(async (tx) => {
    const [entity] = await tx
      .select()
      .from(specEntities)
      .where(
        and(
          eq(specEntities.projectId, input.projectId),
          eq(specEntities.kind, input.kind),
          eq(specEntities.key, input.key),
        ),
      )
      .for("update");
    if (!entity || entity.deletedAt !== null) throw new EntityNotFoundError();
    const versions = await readVersions(tx, input.projectId);
    const target = versions.find((row) => row.id === input.versionId);
    if (!target) throw new InvalidEntityError("This version is not one of the project's.");
    const base = versions.find((row) => row.id === entity.plannedVersionId);
    const refusal = evolutionRefusal(base && { ...base, state: base.state as VersionState }, {
      ...target,
      state: target.state as VersionState,
    });
    if (refusal) throw new InvalidEntityError(REFUSALS[refusal]);

    const [existing] = await tx
      .select()
      .from(specEvolutions)
      .where(
        and(eq(specEvolutions.entityId, entity.id), eq(specEvolutions.versionId, input.versionId)),
      )
      .for("update");
    const alive = existing !== undefined && existing.deletedAt === null;
    if (input.op === "delete" && !alive) throw new EntityNotFoundError();
    const seen = alive ? existing.version : 0;
    if (seen !== input.baseVersion) {
      throw new VersionConflictError({ version: seen, data: alive ? existing.data : null });
    }

    const now = new Date();
    const revision = (existing?.version ?? 0) + 1;
    if (existing === undefined) {
      await tx.insert(specEvolutions).values({
        projectId: input.projectId,
        entityId: entity.id,
        versionId: input.versionId,
        data: data as EntityData,
        baseEntityVersion: entity.version,
        updatedBy: input.author.id,
      });
    } else {
      await tx
        .update(specEvolutions)
        .set({
          data: data ?? existing.data,
          version: revision,
          baseEntityVersion: entity.version,
          deletedAt: input.op === "delete" ? now : null,
          updatedAt: now,
          updatedBy: input.author.id,
        })
        .where(eq(specEvolutions.id, existing.id));
    }

    const [change] = await tx
      .insert(specChanges)
      .values({
        projectId: input.projectId,
        entityId: entity.id,
        targetVersionId: input.versionId,
        kind: input.kind,
        key: input.key,
        op: input.op === "delete" ? "delete" : "upsert",
        // A new evolution starts from the element as it is: the log says what it changes.
        before: alive ? existing.data : entity.data,
        after: data,
        version: revision,
        authorId: input.author.id,
        authorName: input.author.name,
        authorEmail: input.author.email,
      })
      .returning({ id: specChanges.id });
    if (!change) throw new Error("log without a row");
    await markPending(tx, input.projectId, now);
    await publish(tx, {
      type: "entity.changed",
      projectId: input.projectId,
      changeId: change.id,
      kind: input.kind,
      key: input.key,
      version: revision,
      deleted: input.op === "delete",
      origin: "koklo",
      targetVersionId: input.versionId,
    });
    await publish(tx, await readSyncStatus(tx, input.projectId));
    return {
      key: input.key,
      version: input.op === "delete" ? 0 : revision,
      changeId: change.id,
      data,
    };
  });
}

/**
 * The evolutions an element's new plan would leave at or below its base (ADR 0003): an element is planned no further
 * than below its first evolution, and an element with evolutions is not sent to "Later".
 */
export async function refuseReplanOverEvolutions(
  db: Executor,
  entityId: string,
  versions: readonly VersionRow[],
  plannedVersionId: string | null,
): Promise<void> {
  const rows = await db
    .select({ versionId: specEvolutions.versionId })
    .from(specEvolutions)
    .where(and(eq(specEvolutions.entityId, entityId), isNull(specEvolutions.deletedAt)));
  if (rows.length === 0) return;
  const planned = versions.findIndex((row) => row.id === plannedVersionId);
  const first = Math.min(
    ...rows.map((row) => versions.findIndex((version) => version.id === row.versionId)),
  );
  if (planned === -1 || planned >= first) {
    const number = versions[first] ? formatVersion(versions[first]) : "";
    throw new InvalidEntityError(
      `Its change planned for v${number} comes after it: plan it below v${number}, or remove that change first.`,
    );
  }
}

/** Sets aside the live evolutions of an element being deleted: the next commit removes their files. */
export async function dropEvolutionsOf(db: Executor, entityId: string, now: Date): Promise<void> {
  const rows = await db
    .select({ id: specEvolutions.id, version: specEvolutions.version })
    .from(specEvolutions)
    .where(and(eq(specEvolutions.entityId, entityId), isNull(specEvolutions.deletedAt)));
  for (const row of rows) {
    await db
      .update(specEvolutions)
      .set({ deletedAt: now, version: row.version + 1, updatedAt: now })
      .where(eq(specEvolutions.id, row.id));
  }
}

/**
 * Moves the live evolutions of a version that is deleted (KO-602) to `moveTo`, where the element may evolve there and
 * has none yet; the others are set aside. Each is logged, so the next commit moves or removes its file. To be called in
 * the transaction that deletes the version, before it does.
 */
export async function moveEvolutionsOf(
  db: Executor,
  projectId: string,
  versionId: string,
  moveTo: string | null,
  author: Author,
): Promise<void> {
  const versions = await readVersions(db, projectId);
  const target = versions.find((row) => row.id === moveTo);
  const rows = await db
    .select({ evolution: specEvolutions, entity: specEntities })
    .from(specEvolutions)
    .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
    .where(and(eq(specEvolutions.versionId, versionId), isNull(specEvolutions.deletedAt)));
  const now = new Date();
  for (const { evolution, entity } of rows) {
    const base = versions.find((row) => row.id === entity.plannedVersionId);
    const [taken] = target
      ? await db
          .select({ id: specEvolutions.id, deletedAt: specEvolutions.deletedAt })
          .from(specEvolutions)
          .where(
            and(eq(specEvolutions.entityId, entity.id), eq(specEvolutions.versionId, target.id)),
          )
      : [];
    const movable =
      target !== undefined &&
      !isSigned(target.state as VersionState) &&
      evolutionRefusal(base && { ...base, state: base.state as VersionState }, {
        ...target,
        state: target.state as VersionState,
      }) === undefined &&
      (taken === undefined || taken.deletedAt !== null);
    if (movable && taken) await db.delete(specEvolutions).where(eq(specEvolutions.id, taken.id));
    await db
      .update(specEvolutions)
      .set({
        // Set aside, it keeps no version: the row stays until the sync has removed its file.
        versionId: movable ? (target?.id ?? null) : null,
        deletedAt: movable ? null : now,
        version: evolution.version + 1,
        updatedAt: now,
        updatedBy: author.id,
      })
      .where(eq(specEvolutions.id, evolution.id));
    await db.insert(specChanges).values({
      projectId,
      entityId: entity.id,
      targetVersionId: movable ? (target?.id ?? null) : null,
      kind: entity.kind,
      key: entity.key,
      op: movable ? "upsert" : "delete",
      before: evolution.data,
      after: movable ? evolution.data : null,
      version: evolution.version + 1,
      authorId: author.id,
      authorName: author.name,
      authorEmail: author.email,
    });
  }
  if (rows.length > 0) await markPending(db, projectId, now);
}

/**
 * Logs each live evolution of a version again, so that the next commit moves its file under the version's new number
 * (KO-602 renumbering). Nothing else changes.
 */
export async function relogEvolutionsOf(
  db: Executor,
  projectId: string,
  versionId: string,
  author: Author,
): Promise<void> {
  const rows = await db
    .select({ evolution: specEvolutions, entity: specEntities })
    .from(specEvolutions)
    .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
    .where(and(eq(specEvolutions.versionId, versionId), isNull(specEvolutions.deletedAt)));
  for (const { evolution, entity } of rows) {
    await db.insert(specChanges).values({
      projectId,
      entityId: entity.id,
      targetVersionId: versionId,
      kind: entity.kind,
      key: entity.key,
      op: "upsert",
      before: evolution.data,
      after: evolution.data,
      version: evolution.version,
      authorId: author.id,
      authorName: author.name,
      authorEmail: author.email,
    });
  }
  if (rows.length > 0) await markPending(db, projectId, new Date());
}
