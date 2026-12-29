import { type Executor, specChanges, specEntities } from "@koklo/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { CodecRegistry, EntityData } from "./codecs.ts";
import {
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  VersionConflictError,
} from "./errors.ts";
import { markPending, publish, readSyncStatus } from "./events.ts";
import { dropEvolutionsOf, refuseReplanOverEvolutions } from "./evolutions.ts";
import { defaultPlanOf, planExplicitly, planningChange, readVersions } from "./versions.ts";

export type Author = { readonly id: string; readonly name: string; readonly email: string };

export type WriteInput = {
  readonly projectId: string;
  readonly kind: string;
  readonly author: Author;
} & (
  | {
      readonly op: "create";
      readonly data: unknown;
      /**
       * The version it is planned for, null for "Later"; left out: the one its author's desktop follows (KO-603), else
       * the project's current version.
       */
      readonly plannedVersionId?: string | null;
    }
  | {
      readonly op: "update";
      readonly key: string;
      readonly baseVersion: number;
      readonly data: unknown;
      /** Moves the element ("Planned for"); left out: unchanged. */
      readonly plannedVersionId?: string | null;
      /** The version it no longer exists from; left out: unchanged. */
      readonly retiredInVersionId?: string | null;
    }
  | { readonly op: "delete"; readonly key: string; readonly baseVersion: number }
);

export type WriteResult = {
  readonly key: string;
  readonly version: number;
  readonly changeId: number;
  readonly data: EntityData | null;
};

/** A spec element as it is read back: the key, its version and the data its codec validated. */
export type EntityRow = {
  readonly key: string;
  readonly version: number;
  readonly data: EntityData;
  readonly plannedVersionId: string | null;
};

/** The live elements of one kind in a project, in key order. The read side of `writeEntity`: deleted ones are left out. */
export async function readEntities(
  db: Executor,
  projectId: string,
  kind: string,
): Promise<EntityRow[]> {
  const rows = await db
    .select()
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        eq(specEntities.kind, kind),
        isNull(specEntities.deletedAt),
      ),
    )
    .orderBy(asc(specEntities.key));
  return rows.map((row) => ({
    key: row.key,
    version: row.version,
    data: row.data,
    plannedVersionId: row.plannedVersionId,
  }));
}

/** Every key of one kind a project has used, deleted elements included. */
export async function readEntityKeys(
  db: Executor,
  projectId: string,
  kind: string,
): Promise<string[]> {
  const rows = await db
    .select({ key: specEntities.key })
    .from(specEntities)
    .where(and(eq(specEntities.projectId, projectId), eq(specEntities.kind, kind)));
  return rows.map((row) => row.key);
}

/**
 * Writes a change to the database, within the request: version check of the item alone (two different
 * items never block each other), log, notification. No call to GitHub: the worker will synchronize.
 */
export async function writeEntity(
  db: Executor,
  codecs: CodecRegistry,
  input: WriteInput,
): Promise<WriteResult> {
  const codec = codecs.get(input.kind);
  let data: EntityData | null = null;
  if (input.op !== "delete") {
    const valid = codec.validate(input.data);
    if (!valid.ok) throw new InvalidEntityError(valid.message);
    data = valid.data;
    try {
      codec.emit(data);
    } catch (error) {
      throw new InvalidEntityError(error instanceof Error ? error.message : String(error));
    }
  }
  const key = input.op === "create" ? codec.keyOf(data as EntityData) : input.key;
  if (input.op === "update" && codec.keyOf(data as EntityData) !== key) {
    throw new InvalidEntityError("L'identifiant d'un élément ne change pas.");
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(specEntities)
      .where(
        and(
          eq(specEntities.projectId, input.projectId),
          eq(specEntities.kind, input.kind),
          eq(specEntities.key, key),
        ),
      )
      .for("update");

    const alive = existing !== undefined && existing.deletedAt === null;
    if (input.op === "create" && alive) throw new EntityExistsError();
    if (input.op !== "create") {
      if (!alive) throw new EntityNotFoundError();
      if (existing.version !== input.baseVersion) {
        throw new VersionConflictError({ version: existing.version, data: existing.data });
      }
    }

    // Where the element is planned, checked and told in the log when it changes (ADR 0003). A new one that does not
    // say goes to the version its author's desktop follows (KO-603).
    const versions = await readVersions(tx, input.projectId);
    const fallback =
      input.op === "create" && input.plannedVersionId === undefined && codec.plannable === true
        ? await defaultPlanOf(tx, input.author.id, input.projectId, versions)
        : undefined;
    const planning = planningChange(versions, existing, codec.plannable === true, input, fallback);
    // An element moves no further than below its first planned change (ADR 0003, KO-604).
    if (existing !== undefined && planning.set.plannedVersionId !== undefined) {
      await refuseReplanOverEvolutions(tx, existing.id, versions, planning.set.plannedVersionId);
    }

    const now = new Date();
    let entityId: string;
    let version: number;
    if (existing === undefined) {
      await planExplicitly(tx);
      const [row] = await tx
        .insert(specEntities)
        .values({
          projectId: input.projectId,
          kind: input.kind,
          key,
          path: codec.pathOf(key, data as EntityData),
          data: data as EntityData,
          ...planning.set,
          updatedBy: input.author.id,
        })
        .returning({ id: specEntities.id, version: specEntities.version });
      if (!row) throw new Error("insertion sans retour");
      entityId = row.id;
      version = row.version;
    } else {
      version = existing.version + 1;
      entityId = existing.id;
      // A deleted element takes its planned changes with it: the next commit removes their files.
      if (input.op === "delete") await dropEvolutionsOf(tx, existing.id, now);
      await tx
        .update(specEntities)
        .set({
          data: data ?? existing.data,
          ...planning.set,
          version,
          deletedAt: input.op === "delete" ? now : null,
          updatedAt: now,
          updatedBy: input.author.id,
        })
        .where(eq(specEntities.id, existing.id));
    }

    const [change] = await tx
      .insert(specChanges)
      .values({
        projectId: input.projectId,
        entityId,
        kind: input.kind,
        key,
        op: input.op === "delete" ? "delete" : "upsert",
        before: alive ? { ...existing.data, ...planning.before } : null,
        after: data === null ? null : { ...data, ...planning.after },
        version,
        authorId: input.author.id,
        authorName: input.author.name,
        authorEmail: input.author.email,
      })
      .returning({ id: specChanges.id });
    if (!change) throw new Error("journal sans retour");

    await markPending(tx, input.projectId, now);

    await publish(tx, {
      type: "entity.changed",
      projectId: input.projectId,
      changeId: change.id,
      kind: input.kind,
      key,
      version,
      deleted: input.op === "delete",
      origin: "koklo",
    });
    await publish(tx, await readSyncStatus(tx, input.projectId));
    return { key, version, changeId: change.id, data };
  });
}
