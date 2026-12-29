import { createHash } from "node:crypto";
import { compareVersions, formatVersion, nextAbove, resolveVersion } from "@koklo/contract";
import {
  type Executor,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
  versionEntities,
} from "@koklo/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { type CodecRegistry, type EntityData, VERSION_CONTENT_KIND } from "./codecs.ts";
import { markPending } from "./events.ts";
import { stableJson } from "./merge.ts";
import { readVersions } from "./versions.ts";
import { type Author, writeEntity } from "./write.ts";

/**
 * The signature of a version (ADR 0002 and 0003, KO-605): its content copied as it stands (`version_entities`), bound
 * to a fingerprint, `versions/vX.Y.Z/content.yaml` written (KO-606), then the next version's planned evolutions folded
 * into the working copy, in the caller's transaction, every change logged.
 */

const byCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** The fingerprint of one element: SHA-256 of its kind, key and data in canonical JSON. */
export const elementFingerprint = (kind: string, key: string, data: unknown): string =>
  sha256(stableJson({ kind, key, data }));

/**
 * The fingerprint of a version's content: SHA-256 of its elements' `kind/key fingerprint` lines, sorted, so it does not
 * depend on the order they were read in. The signature is bound to it (not to a commit, which comes later).
 */
export function contentFingerprint(
  elements: readonly {
    readonly kind: string;
    readonly key: string;
    readonly fingerprint: string;
  }[],
): string {
  const lines = elements
    .map((element) => `${element.kind}/${element.key} ${element.fingerprint}`)
    .sort();
  return sha256(lines.join("\n"));
}

export type SnapshotItem = {
  readonly kind: string;
  readonly key: string;
  readonly path: string;
  readonly data: EntityData;
  readonly fingerprint: string;
};

/** The content of a signed version as it was copied (of one kind when given), by kind then key; empty for an unsigned. */
export async function readSnapshot(
  db: Executor,
  projectId: string,
  versionId: string,
  kind?: string,
): Promise<SnapshotItem[]> {
  return db
    .select({
      kind: versionEntities.kind,
      key: versionEntities.key,
      path: versionEntities.path,
      data: versionEntities.data,
      fingerprint: versionEntities.fingerprint,
    })
    .from(versionEntities)
    .where(
      and(
        eq(versionEntities.projectId, projectId),
        eq(versionEntities.versionId, versionId),
        ...(kind === undefined ? [] : [eq(versionEntities.kind, kind)]),
      ),
    )
    .orderBy(asc(versionEntities.kind), asc(versionEntities.key));
}

export type Signature = {
  /** The fingerprint of the content signed. */
  readonly fingerprint: string;
  /** How many elements were copied. */
  readonly elements: number;
  /** How many elements of the working copy took the next version's content. */
  readonly folded: number;
  /** The version whose evolutions were folded (`0.2.0`); null when none is above. */
  readonly next: string | null;
  /** The change that writes `content.yaml`: the commit that holds it, and nothing folded after it, gets the tag. */
  readonly tagChangeId: number;
};

/**
 * Copies the content of version `versionId` (`resolveVersion`: its elements and those of lower versions, each with its
 * planned evolutions applied) to `version_entities` with its fingerprint, then folds the evolutions in (ADR 0003): every
 * element of the version takes, in the working copy, its content in the version just above (its evolution there, if
 * any), and the evolutions it took are removed. Each write is logged in `spec_changes`, so the next sync commits the
 * main tree and removes the evolution files. To be called in the transaction that moves the version to `validated`, with
 * the project locked; nothing here checks who signs or whether the version may be signed.
 */
export async function signVersion(
  db: Executor,
  codecs: CodecRegistry,
  input: {
    readonly organizationId: string;
    readonly projectId: string;
    readonly versionId: string;
    /** The client who signs: `content.yaml` names her. */
    readonly author: Author;
    /** When she signs. */
    readonly at: Date;
    /**
     * Called once the content is copied and before anything is folded: the caller moves the version to `validated` and
     * writes `versions.yaml` there, so that the tagged commit says the version is signed.
     */
    readonly sealed?: (seal: {
      readonly fingerprint: string;
      readonly elements: number;
    }) => Promise<void>;
  },
): Promise<Signature> {
  const { projectId } = input;
  const versions = await readVersions(db, projectId);
  const version = versions.find((row) => row.id === input.versionId);
  if (!version) throw new Error(`No version ${input.versionId} in project ${projectId}`);
  const [entities, evolutions] = await Promise.all([
    db
      .select()
      .from(specEntities)
      .where(and(eq(specEntities.projectId, projectId), isNull(specEntities.deletedAt)))
      .orderBy(asc(specEntities.kind), asc(specEntities.key)),
    db
      .select()
      .from(specEvolutions)
      .where(and(eq(specEvolutions.projectId, projectId), isNull(specEvolutions.deletedAt))),
  ]);
  const planned = evolutions.flatMap((row) =>
    row.versionId === null ? [] : [{ ...row, versionId: row.versionId }],
  );
  const content = resolveVersion(entities, versions, version.id, planned);
  const copied = content.map((element) => ({
    versionId: version.id,
    organizationId: input.organizationId,
    projectId,
    entityId: element.id,
    kind: element.kind,
    key: element.key,
    path: element.path,
    data: element.data,
    fingerprint: elementFingerprint(element.kind, element.key, element.data),
  }));
  if (copied.length > 0) await db.insert(versionEntities).values(copied);
  const fingerprint = contentFingerprint(copied);
  await input.sealed?.({ fingerprint, elements: copied.length });

  // `content.yaml`, the last change before the fold (KO-606): the sync cuts its commit there, and the tag goes on it.
  const written = await writeEntity(db, codecs, {
    op: "create",
    projectId,
    kind: VERSION_CONTENT_KIND,
    author: input.author,
    data: {
      version: formatVersion(version),
      fingerprint,
      signedBy: input.author.name,
      signedAt: input.at.toISOString(),
      elements: [...copied]
        .sort((a, b) => byCodeUnits(a.kind, b.kind) || byCodeUnits(a.key, b.key))
        .map((element) => ({
          kind: element.kind,
          id: element.key,
          fingerprint: element.fingerprint,
        })),
    },
  });
  await db
    .update(projectVersions)
    .set({ tagChangeId: written.changeId, tagState: "pending" })
    .where(eq(projectVersions.id, version.id));

  // The fold: the working copy of each element of the version moves on to the version just above.
  const next = nextAbove(version, versions);
  const above = next
    ? new Map(resolveVersion(entities, versions, next.id, planned).map((row) => [row.id, row]))
    : new Map<string, (typeof content)[number]>();
  const reach = next ?? version;
  const byId = new Map(versions.map((row) => [row.id, row]));
  const now = new Date();
  let folded = 0;
  const taken: (typeof evolutions)[number][] = [];
  for (const element of content) {
    const data = above.get(element.id)?.data ?? element.data;
    if (stableJson(data) !== stableJson(entities.find((row) => row.id === element.id)?.data)) {
      const current = entities.find((row) => row.id === element.id);
      if (!current) continue;
      await writeEntity(db, codecs, {
        op: "update",
        projectId,
        kind: element.kind,
        key: element.key,
        baseVersion: current.version,
        data,
        author: input.author,
      });
      folded += 1;
    }
    // Its evolutions up to the version just above are now in the snapshot or in the working copy.
    taken.push(
      ...evolutions.filter((row) => {
        const at = row.versionId === null ? undefined : byId.get(row.versionId);
        return row.entityId === element.id && at !== undefined && compareVersions(at, reach) <= 0;
      }),
    );
  }
  for (const evolution of taken) {
    const [entity] = await db
      .select({ kind: specEntities.kind, key: specEntities.key })
      .from(specEntities)
      .where(eq(specEntities.id, evolution.entityId));
    await db
      .update(specEvolutions)
      .set({
        deletedAt: now,
        version: evolution.version + 1,
        updatedAt: now,
        updatedBy: input.author.id,
      })
      .where(eq(specEvolutions.id, evolution.id));
    await db.insert(specChanges).values({
      projectId,
      entityId: evolution.entityId,
      targetVersionId: evolution.versionId,
      kind: entity?.kind ?? "",
      key: entity?.key ?? "",
      op: "delete",
      before: evolution.data,
      after: null,
      version: evolution.version + 1,
      authorId: input.author.id,
      authorName: input.author.name,
      authorEmail: input.author.email,
    });
  }
  if (taken.length > 0) await markPending(db, projectId, now);
  return {
    fingerprint,
    elements: copied.length,
    folded,
    next: next ? formatVersion(next) : null,
    tagChangeId: written.changeId,
  };
}
